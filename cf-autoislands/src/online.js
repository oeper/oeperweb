// Keeps the bot connected to Discord, so that it shows as online and hears when someone joins the server.
// This never sleeps: about 10,800 of the 13,000 GB-s a day that a free Cloudflare account has for all its Durable
// Objects (epic AI's ledger included, which only counts while it works). ONLINE = "off" in wrangler.toml ends it.
import { DurableObject } from 'cloudflare:workers';
import { discord } from './api.js';
import { ROLES_MADE, give, sweep } from './roles.js';

const MEMBERS = 1 << 1, GUILDS = 1 << 0, CHECK = 60e3;
const SWEEP = 'sweep ' + ROLES_MADE;       // new roles: look at everyone again, also when old code did so just before a deploy
const PRESENCE = { status: 'online', since: null, afk: false, activities: [{ name: 'Custom Status', type: 4, state: '⛏️ Farming · /controls' }] };

export class Online extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.kv = ctx.storage.kv; }

  /** Starts it, or does nothing when it is already connected. */
  async wake() {
    if (this.env.ONLINE === 'off' || !this.env.DISCORD_BOT_TOKEN) { this.end(); await this.ctx.storage.deleteAlarm(); return { bot: 'off' }; }
    await this.ctx.storage.setAlarm(Date.now() + CHECK);
    if (this.socket && Date.now() - this.heard > 120e3) this.end();       // it went quiet
    if (!this.socket && !this.opening && Date.now() >= (this.kv.get('not before') || 0)) {
      this.opening = this.open().catch(e => { console.error('connecting to Discord:', e.message); this.later(60e3); }).finally(() => { this.opening = null; });
      await this.opening;
    }
    if (this.live && Date.now() > (this.kv.get(SWEEP) || 0)) await this.everyone();
    return this.state();
  }
  state() { return { bot: this.live ? 'online' : this.socket ? 'connecting' : this.kv.get('why') || 'waiting', hearsJoins: !this.kv.get('no members') }; }
  /** The roles or what the bot may hear changed. */
  again() { this.kv.delete('no members'); this.forget(); this.kv.delete(SWEEP); this.end(); return this.wake(); }
  alarm() { return this.wake(); }
  later(ms) { this.kv.put('not before', Date.now() + ms); }

  end() {
    clearInterval(this.beat); clearTimeout(this.first);
    const s = this.socket; this.socket = null; this.live = false;
    try { if (s) s.close(4000, 'opening again'); } catch { /* already closed */ }
  }
  send(op, d) { try { this.socket.send(JSON.stringify({ op, d })); } catch { this.end(); } }

  async open() {
    const old = this.kv.get('session'), base = (old && old.url) || this.env.DISCORD_GATEWAY || 'https://gateway.discord.gg';
    const r = await fetch(base.replace(/^ws/, 'http') + '/?v=10&encoding=json', { headers: { Upgrade: 'websocket' } });
    if (!r.webSocket) { this.forget(); throw new Error('Discord said ' + r.status); }
    const s = r.webSocket;
    s.accept();
    this.socket = s; this.heard = Date.now(); this.seq = old ? old.seq : null; this.acked = true;
    s.addEventListener('message', m => { if (s === this.socket) this.hear(JSON.parse(m.data)); });
    s.addEventListener('close', e => { if (s === this.socket) this.closed(e.code); });
    s.addEventListener('error', () => { if (s === this.socket) this.end(); });
  }

  closed(code) {
    this.keep();
    this.end();
    if ([4004, 4010, 4011, 4012, 4013].includes(code)) { this.kv.put('why', 'Discord refused the bot (' + code + ')'); this.later(3600e3); }
    else if (code === 4014) { this.kv.put('no members', true); this.forget(); }    // online without hearing who joins
    else if (code === 4007 || code === 4009) this.forget();
    this.ctx.waitUntil(new Promise(d => setTimeout(d, 5000)).then(() => this.wake()));
  }

  hear({ op, d, s, t }) {
    this.heard = Date.now();
    if (s) this.seq = s;
    if (op === 10) {
      const beat = () => { if (!this.acked) return this.closed(0); this.acked = false; this.keep(); this.send(1, this.seq); };
      this.first = setTimeout(() => { beat(); this.beat = setInterval(beat, d.heartbeat_interval); }, d.heartbeat_interval * Math.random());
      const old = this.kv.get('session');
      if (old) this.send(6, { token: this.env.DISCORD_BOT_TOKEN, session_id: old.id, seq: old.seq });
      else this.send(2, { token: this.env.DISCORD_BOT_TOKEN, intents: this.kv.get('no members') ? GUILDS : GUILDS | MEMBERS, presence: PRESENCE,
        properties: { os: 'linux', browser: 'autoislands', device: 'autoislands' } });
    } else if (op === 11) this.acked = true;
    else if (op === 1) this.send(1, this.seq);
    else if (op === 7) this.closed(0);
    else if (op === 9) { if (!d) this.forget(); this.closed(0); }
    else if (t === 'READY') { this.live = true; this.session = { id: d.session_id, url: d.resume_gateway_url }; this.keep(); this.kv.delete('why'); this.ctx.waitUntil(this.everyone()); }
    else if (t === 'RESUMED') { this.live = true; const o = this.kv.get('session'); this.session = { id: o.id, url: o.url }; this.send(3, PRESENCE); }
    else if (t === 'GUILD_MEMBER_ADD') this.ctx.waitUntil(this.welcome(d));
  }
  forget() { this.session = null; this.kv.delete('session'); }
  keep() { if (this.session) this.kv.put('session', { ...this.session, seq: this.seq }); }

  async welcome(d) {
    if (!d.user) return;
    const { home, member, bot } = await this.home(), role = d.user.bot ? bot : member;
    if (role && d.guild_id === home) await give(discord(this.env), home, d.user.id, role).catch(e => { console.error('member role:', e.message); this.kv.delete(SWEEP); });
  }
  async home() { const H = this.env.HUB.get(this.env.HUB.idFromName('main')); const { member, bot } = JSON.parse(await H.get('roles') || '{}'); return { home: await H.get('server'), member, bot }; }

  /** For people who joined while it wasn't connected, or before there were roles. Every 6 hours, and after connecting. */
  async everyone() {
    if (this.kv.get('no members')) return;
    this.kv.put(SWEEP, Date.now() + 10 * 60e3);            // when it fails, not again right away
    const { home, member, bot } = await this.home();
    if (!home || !member) return;
    try { this.kv.put(SWEEP, Date.now() + (await sweep(discord(this.env), home, member, bot) ? CHECK / 2 : 6 * 3600e3)); }
    catch (e) { console.error('member roles:', e.message, e.code || ''); }
  }
}
