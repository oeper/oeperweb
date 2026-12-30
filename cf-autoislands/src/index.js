// The AutoIslands Discord bot: slash commands come in from Discord (signed), go to the macro over its open connection,
// and the macro's reports go out as DMs or into a channel. See README.md.
import { Hub } from './hub.js';
import { build, PERMISSIONS } from './server.js';
export { Hub };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
const hub = env => env.HUB.get(env.HUB.idFromName('main'));
const api = env => env.DISCORD_API || 'https://discord.com/api/v10';

function discord(env) {
  return async (method, path, body, picture) => {
    const headers = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://oeper.dev/autoislands, 1.0)' };
    let data;
    if (picture) { data = new FormData(); data.append('payload_json', JSON.stringify(body)); data.append('files[0]', new Blob([picture], { type: 'image/png' }), 'items.png'); }
    else if (body) { data = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    for (let go = 0; ; go++) {
      const r = await fetch(api(env) + path, { method, headers, body: data });
      if (r.status === 429 && go < 3) { const w = Number((await r.json().catch(() => ({}))).retry_after) || 1; if (w < 8) { await new Promise(d => setTimeout(d, w * 1000 + 100)); continue; } }
      if (!r.ok) { const e = new Error(`Discord said ${r.status}`); e.status = r.status; e.code = (await r.json().catch(() => ({}))).code; throw e; }
      return r.status === 204 ? null : r.json();
    }
  };
}

// ---- slash commands ---------------------------------------------------------------
const WHERE = { contexts: [0, 1], integration_types: [0] };        // in servers and in DMs with the bot
const account = { type: 3, name: 'account', description: 'Only this one, if you linked more PCs (the account name in its settings)', max_length: 30 };
const pick = (...names) => names.map(([name, value]) => ({ name, value }));
export const COMMANDS = [
  { name: 'link', description: 'Link AutoIslands on your PC to your Discord account', ...WHERE, options: [{ type: 3, name: 'code', description: 'The code AutoIslands shows after you press Link Discord', required: true, min_length: 8, max_length: 12 }] },
  { name: 'start', description: 'Start AutoIslands on your PC', ...WHERE, options: [{ type: 3, name: 'what', description: 'What it should do', required: true, choices: pick(['Trees', 'trees'], ['Ores', 'ores'], ['Empty the chests', 'collect'], ['My sequence', 'sequence']) }, account] },
  { name: 'stop', description: 'Stop AutoIslands on your PC', ...WHERE, options: [account] },
  { name: 'status', description: 'What AutoIslands is doing right now', ...WHERE, options: [account] },
  { name: 'rejoin', description: 'Join your private server again (its link has to be in the settings)', ...WHERE, options: [account] },
  { name: 'updates', description: 'Where the reports go', ...WHERE, options: [{ type: 3, name: 'where', description: 'Your DMs, this channel, or nowhere', required: true, choices: pick(['My DMs', 'dm'], ['This channel', 'here'], ['Nowhere', 'off']) }, { type: 4, name: 'every', description: 'Minutes between them', min_value: 5, max_value: 60 }, account] },
  { name: 'unlink', description: 'Forget your PC', ...WHERE, options: [account] },
  { name: 'setup', description: "Build this server's channels (only for the bot's owner)", contexts: [0], integration_types: [0], default_member_permissions: '8' },
];

const bytes = text => Uint8Array.from(text.match(/../g) || [], h => parseInt(h, 16));
export async function signed(env, request, body) {
  const sig = request.headers.get('X-Signature-Ed25519') || '', at = request.headers.get('X-Signature-Timestamp') || '';
  if (!/^[0-9a-f]{128}$/i.test(sig) || Math.abs(Date.now() / 1000 - Number(at)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', bytes(env.PUBLIC_KEY), { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify('Ed25519', key, bytes(sig), new TextEncoder().encode(at + body));
}

const NONE = 'No PC is linked to you yet. Press **Link Discord** in AutoIslands (F2, Discord settings), then send `/link` with the code.';
const lines = got => !got ? NONE : !got.length ? NONE : got.map(p => (got.length > 1 ? `**${p.name || 'Unnamed PC'}:** ` : '') + (p.text || "AutoIslands isn't running on that PC, or it has no internet.")).join('\n');

async function owner(env) { const app = await discord(env)('GET', '/applications/@me'); return app.team ? app.team.owner_user_id : app.owner && app.owner.id; }

async function setup(env, guild) {
  const r = await build(discord(env), guild, env.APP_ID);
  await hub(env).put('server', guild); await hub(env).put('invite', r.invite);
  return r;
}

export async function run(env, it) {
  const user = (it.member && it.member.user) || it.user, name = it.data.name, H = hub(env), D = discord(env);
  const opt = Object.fromEntries((it.data.options || []).map(o => [o.name, o.value]));
  if (name === 'link') {
    const r = await H.link(user.id, user.global_name || user.username, opt.code);
    if (r.error) return r.error;
    try {
      await say(env, user.id, 'dm', null, { embeds: [{ title: 'AutoIslands is linked', description: 'Reports show up here. `/start`, `/stop` and `/status` work here too.', color: 0x3fb950 }] });
      return 'Linked! I sent you a DM, and reports will show up there. Use `/updates` to change that.';
    } catch { return "Linked, but I can't send you DMs. Allow DMs from this server in its privacy settings, or use `/updates` in a channel."; }
  }
  if (name === 'unlink') {
    const which = await H.pcs(user.id, opt.account);
    if (!which.length) return NONE;
    for (const p of which) await H.unlink(user.id, p.id);
    return which.length > 1 ? `Unlinked ${which.length} PCs.` : 'Unlinked.';
  }
  if (name === 'updates') {
    let place = opt.where;
    if (place === 'here') {
      if (!it.guild_id) place = 'dm';
      else {
        const can = BigInt(it.member.permissions || 0), mine = BigInt(it.app_permissions || 0), need = (1n << 10n) | (1n << 11n) | (1n << 14n);
        if (!(can & ((1n << 3n) | (1n << 4n) | (1n << 5n)))) return 'Only someone who can manage channels here can do that. Your own server or your DMs always work.';
        if (!(mine & 8n) && (mine & need) !== need) return "I can't write in this channel. Let me see it, send messages and embed links, then try again.";
        place = it.channel_id;
      }
    }
    if (!await H.setPlace(user.id, opt.account, place)) return NONE;
    if (opt.every) await H.ask(user.id, opt.account, { do: 'every', minutes: opt.every });
    return (place === 'off' ? 'No more reports.' : place === 'dm' ? 'Reports go to your DMs.' : 'Reports go to this channel.') + (opt.every && place !== 'off' ? ` One every ${opt.every} minutes.` : '');
  }
  if (name === 'setup') {
    if (user.id !== await owner(env)) return "Only the bot's owner can do that.";
    const r = await setup(env, it.guild_id);
    return (r.made.length ? `Made ${r.made.length} channels.` : 'Every channel was already there.') + `\nInvite that never runs out: ${r.invite}\nServer ID: ${it.guild_id}`;
  }
  return lines(await H.ask(user.id, opt.account, { do: name, what: opt.what }));
}

async function command(env, it) {
  let text;
  try { text = await run(env, it); } catch (e) { console.error(it.data.name, e.message, e.code || ''); text = e.code === 50013 ? "I'm missing a permission for that. Add me again with the link from the owner's setup steps." : "That didn't work. Try again in a moment."; }
  await fetch(`${api(env)}/webhooks/${env.APP_ID}/${it.token}/messages/@original`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }) });
}

// ---- reports ----------------------------------------------------------------------
async function say(env, user, place, dm, message, picture) {
  const D = discord(env);
  if (place === 'dm') {
    if (!dm) { dm = (await D('POST', '/users/@me/channels', { recipient_id: user })).id; await hub(env).put('dm:' + user, dm); }
    place = dm;
  }
  return D('POST', `/channels/${place}/messages`, message, picture);
}

const cut = (v, n) => String(v ?? '').slice(0, n);
/** Only these parts of what a PC sends are used, so a changed macro can't post just anything. */
export function shape(got, user, place) {
  const e = { title: cut(got.title, 256) || 'AutoIslands', color: Number.isInteger(got.colour) ? got.colour & 0xffffff : 0x8a9099, footer: { text: 'AutoIslands' }, timestamp: new Date().toISOString() };
  if (got.text) e.description = cut(got.text, 2000);
  if (got.name) e.author = { name: cut(got.name, 30) };
  if (Array.isArray(got.fields) && got.fields.length) e.fields = got.fields.slice(0, 12).filter(Array.isArray).map(([n, v]) => ({ name: cut(n, 100) || '-', value: cut(v, 1000) || '-', inline: true }));
  const m = { embeds: [e], allowed_mentions: { parse: [] } };
  if (!got.ping) m.flags = 4096;                                   // arrives without a sound
  else if (place !== 'dm') { m.content = `<@${user}>`; m.allowed_mentions.users = [user]; }
  return m;
}

async function report(env, key, request) {
  if (Number(request.headers.get('content-length')) > 1.5e6) return json({ error: 'too big' }, 413);
  const to = await hub(env).route(key);
  if (to.error) return json({ error: to.error }, to.status);
  if (to.place === 'off') return json({ ok: true });
  let got; try { got = await request.json(); } catch { return json({ error: 'unreadable' }, 400); }
  const m = shape(got, to.user, to.place);
  let picture = null;
  if (typeof got.picture === 'string' && got.picture.length < 1.2e6) try {
    picture = Uint8Array.from(atob(got.picture), c => c.charCodeAt(0));
    if (picture[0] !== 0x89 || picture[1] !== 0x50) picture = null; else m.embeds[0].image = { url: 'attachment://items.png' };
  } catch { picture = null; }
  try { await say(env, to.user, to.place, to.dm, m, picture); return json({ ok: true }); }
  catch (e) { return json({ error: e.code === 50007 ? "The bot can't send you DMs" : e.status === 403 || e.status === 404 ? "The bot can't write in that channel" : 'Discord is not answering' }, 502); }
}

/** Tells Discord which commands there are and where to send them. Does nothing when that is already so. */
async function ready(env, origin) {
  if (!env.DISCORD_BOT_TOKEN) return { ready: false, why: 'The bot token is not set yet' };
  const H = hub(env), D = discord(env), want = JSON.stringify([COMMANDS, origin, PERMISSIONS]);
  if (await H.get('commands') !== want) {
    if (!await H.allow('ready', 6, 600e3)) return { ready: false, why: 'Tried too often, wait 10 minutes' };
    try {
      const app = await D('GET', '/applications/@me');
      if (app.id !== env.APP_ID) return { ready: false, why: 'That token belongs to another app' };
      await D('PUT', `/applications/${env.APP_ID}/commands`, COMMANDS);
      await D('PATCH', '/applications/@me', { interactions_endpoint_url: origin + '/discord', description: 'Controls the AutoIslands macro on your PC and tells you how it is doing. oeper.dev/autoislands',
        integration_types_config: { 0: { oauth2_install_params: { scopes: ['bot', 'applications.commands'], permissions: PERMISSIONS } } } });
    } catch (e) { return { ready: false, why: e.status === 401 ? 'Discord says the token is wrong' : e.message + (e.code ? ` (${e.code})` : '') }; }
    await H.put('commands', want);
  }
  // what Discord has right now, not what was sent once
  let seen;
  try {
    const [commands, guilds] = [await D('GET', `/applications/${env.APP_ID}/commands`), await D('GET', '/users/@me/guilds')];
    seen = { commands: commands.map(c => c.name), servers: guilds.length };
    if (!await H.get('server') && guilds.length) {
      // the owner's own server gets its channels without having to send /setup
      const boss = await owner(env);
      for (const g of guilds.slice(0, 20)) {
        const guild = await D('GET', `/guilds/${g.id}`);
        if (guild.owner_id !== boss) continue;
        if (!await H.allow('build', 3, 600e3)) break;
        await setup(env, g.id); break;
      }
    }
  } catch (e) { return { ready: false, why: e.status === 401 ? 'Discord says the token is wrong' : `${e.message}${e.code ? ` (${e.code})` : ''}`, ...seen }; }
  const home = await H.get('server');
  if (home) {
    seen.commandsAllowedThere = await D('GET', `/applications/${env.APP_ID}/guilds/${home}/commands`).then(() => true, e => e.code || e.status);
    seen.channels = await D('GET', `/guilds/${home}/channels`).then(l => l.filter(c => c.type === 0).map(c => c.name), e => e.code || e.status);
  }
  return { ready: true, ...seen, server: await H.get('server'), invite: await H.get('invite'), add: `https://discord.com/oauth2/authorize?client_id=${env.APP_ID}&scope=bot+applications.commands&permissions=${PERMISSIONS}` };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), at = request.method + ' ' + url.pathname;
    const key = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (at === 'POST /discord') {
      const body = await request.text();
      if (!await signed(env, request, body).catch(() => false)) return new Response('Bad signature', { status: 401 });
      const it = JSON.parse(body);
      if (it.type === 1) return json({ type: 1 });
      if (it.type !== 2) return json({ error: 'unknown' }, 400);
      ctx.waitUntil(command(env, it));
      return json({ type: 5, data: { flags: 64 } });               // "thinking", and only that person sees the answer
    }
    if (at === 'GET /socket') return request.headers.get('Upgrade') === 'websocket' ? hub(env).fetch(request) : new Response('WebSocket only', { status: 426 });
    if (at === 'POST /pair') { const r = await hub(env).pair(key, request.headers.get('cf-connecting-ip') || 'x'); return json(r, r.error ? 429 : 200); }
    if (at === 'POST /report') return report(env, key, request);
    if (at === 'POST /unlink') return json({ ok: await hub(env).unlinkPc(key) });
    if (at === 'GET /ready') return json(await ready(env, url.origin));
    return new Response('AutoIslands bot. See https://oeper.dev/autoislands', { status: url.pathname === '/' ? 200 : 404 });
  },
};
