// Remembers which PC belongs to which Discord account, and holds the open connection to every running macro.
import { PINGS } from './panel.js';
import { DurableObject } from 'cloudflare:workers';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', HOUR = 3600e3, MAX_PCS = 5;
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const hash = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));

/** What a macro says about itself: only these, and only plain values. */
function clean(s) {
  if (!s || typeof s !== 'object') return undefined;
  const out = {};
  for (const k of ['running', 'reports', 'crystal', 'problem']) if (typeof s[k] === 'boolean') out[k] = s[k];
  if (s.pings && typeof s.pings === 'object') out.pings = Object.fromEntries(Object.keys(PINGS).map(k => [k, Number.isInteger(s.pings[k]) && s.pings[k] > 0 ? s.pings[k] : 0]));
  if (Number.isInteger(s.every)) out.every = s.every;
  if (Array.isArray(s.presets)) out.presets = s.presets.filter(p => typeof p === 'string' && p).map(p => p.slice(0, 30)).slice(0, 20);
  if (Array.isArray(s.spots)) out.spots = s.spots.filter(p => typeof p === 'string' && p).map(p => p.slice(0, 30)).slice(0, 6);
  const whole = n => Number.isInteger(n) && n >= 0 ? n : null;
  if (Array.isArray(s.baker)) out.baker = s.baker.filter(b => Array.isArray(b) && typeof b[0] === 'string' && b[0]).slice(0, 25)
    .map(([name, last, price, today, tell, sell]) => ({ name: name.replace(/:/g, ' ').slice(0, 40), last: whole(last), price: whole(price), today: today === true, tell: tell === true, sell: ['ask', 'auto'].includes(sell) ? sell : '' }));
  if (s.perms && typeof s.perms === 'object') out.perms = { on: s.perms.on === true, all: s.perms.all === true, who: (Array.isArray(s.perms.who) ? s.perms.who : []).filter(n => typeof n === 'string' && /^\w{3,20}$/.test(n)).slice(0, 20) };
  if (whole(s.screens)) out.screens = Math.min(s.screens, 6);
  if (whole(s.baker_until)) out.until = s.baker_until;
  if (typeof s.preset === 'string') out.preset = s.preset.slice(0, 30);
  return out;
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pc (id TEXT PRIMARY KEY, secret TEXT NOT NULL, user TEXT, who TEXT, place TEXT DEFAULT 'dm', name TEXT DEFAULT '', created INTEGER);
      CREATE TABLE IF NOT EXISTS code (code TEXT PRIMARY KEY, pc TEXT NOT NULL, ends INTEGER);
      CREATE TABLE IF NOT EXISTS used (what TEXT PRIMARY KEY, n INTEGER, ends INTEGER);
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);`);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));   // answered without waking this up
    this.waiting = new Map();
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  get(k) { const r = this.all('SELECT v FROM kv WHERE k = ?', k)[0]; return r ? r.v : null; }
  put(k, v) { this.sql.exec('INSERT INTO kv VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v); }

  /** Whether [what] happened fewer than [most] times in this stretch; counts it. */
  allow(what, most, stretch) {
    const now = Date.now(), r = this.all('SELECT n, ends FROM used WHERE what = ?', what)[0];
    if (Math.random() < .02) this.sql.exec('DELETE FROM used WHERE ends < ?', now);
    if (!r || r.ends < now) { this.sql.exec('INSERT OR REPLACE INTO used VALUES (?, 1, ?)', what, now + stretch); return true; }
    if (r.n >= most) return false;
    this.sql.exec('UPDATE used SET n = n + 1 WHERE what = ?', what);
    return true;
  }

  async known(key) {                       // key = "<id>.<secret>", which only that PC has
    const [id, secret] = String(key || '').split('.');
    if (!/^[0-9a-f]{16}$/.test(id || '') || !/^[0-9a-f]{64}$/.test(secret || '')) return null;
    const pc = this.all('SELECT * FROM pc WHERE id = ?', id)[0];
    return pc && pc.secret === await hash(secret) ? pc : null;
  }

  /** A PC asks for a code to link itself with. */
  async pair(key, ip) {
    if (!this.allow('pair:' + await hash(ip), 15, HOUR)) return { error: 'Too many tries, wait an hour' };
    const now = Date.now();
    this.sql.exec('DELETE FROM code WHERE ends < ?', now);
    this.sql.exec('DELETE FROM pc WHERE user IS NULL AND created < ? AND id NOT IN (SELECT pc FROM code)', now - 24 * HOUR);
    let pc = await this.known(key);
    if (!pc) {
      const id = random(8), secret = random(32);
      this.sql.exec('INSERT INTO pc (id, secret, created) VALUES (?, ?, ?)', id, await hash(secret), now);
      pc = { id }; key = `${id}.${secret}`;
    }
    this.sql.exec('DELETE FROM code WHERE pc = ?', pc.id);
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => LETTERS[b % LETTERS.length]).join('');
    this.sql.exec('INSERT INTO code VALUES (?, ?, ?)', code, pc.id, now + 10 * 60e3);
    return { key, code: code.slice(0, 4) + '-' + code.slice(4), minutes: 10, invite: this.get('invite') };
  }

  /** Another Roblox account on a PC that is linked already: linked to the same person, with a key of its own. */
  async join(key, name) {
    const by = await this.known(key);
    if (!by || !by.user) return { error: 'not linked', status: 409 };
    if (!this.allow('join:' + by.user, 10, HOUR)) return { error: 'too many', status: 429 };
    if (this.pcs(by.user).length >= MAX_PCS) return { error: 'full', status: 409 };
    const id = random(8), secret = random(32);
    this.sql.exec("INSERT INTO pc (id, secret, user, who, place, name, created) VALUES (?, ?, ?, ?, 'dm', ?, ?)", id, await hash(secret), by.user, by.who, String(name || '').slice(0, 30), Date.now());
    return { key: `${id}.${secret}`, linked: by.who };
  }

  link(user, who, text) {
    if (!this.allow('link:' + user, 10, HOUR)) return { error: 'Too many wrong codes. Try again in an hour.' };
    const code = String(text).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const found = this.all('SELECT pc FROM code WHERE code = ? AND ends > ?', code, Date.now())[0];
    if (!found) return { error: "That code isn't right, or it's older than 10 minutes. Press Link Discord in AutoIslands for a new one." };
    if (this.all('SELECT id FROM pc WHERE user = ? AND id != ?', user, found.pc).length >= MAX_PCS) return { error: `You already linked ${MAX_PCS} PCs. Unlink one first.` };
    this.sql.exec("UPDATE pc SET user = ?, who = ?, place = 'dm' WHERE id = ?", user, who, found.pc);
    this.sql.exec('DELETE FROM code WHERE pc = ?', found.pc);
    this.tellState(found.pc);
    return { pc: found.pc };
  }

  unlink(user, only) {
    const gone = this.pcs(user).filter(p => !only || p.id === only);
    for (const p of gone) { this.sql.exec('UPDATE pc SET user = NULL, who = NULL, created = ? WHERE id = ?', Date.now(), p.id); this.tellState(p.id); }
    return gone.length;
  }
  async unlinkPc(key) { const pc = await this.known(key); if (!pc) return false; this.sql.exec('UPDATE pc SET user = NULL, who = NULL, created = ? WHERE id = ?', Date.now(), pc.id); this.tellState(pc.id); return true; }

  pcs(user, name) {
    const mine = this.all('SELECT id, name, place FROM pc WHERE user = ? ORDER BY created', user);
    return name ? mine.filter(p => p.id === name || p.name.toLowerCase() === String(name).toLowerCase()) : mine;
  }
  users() { return this.all('SELECT DISTINCT user FROM pc WHERE user IS NOT NULL').map(r => r.user); }
  setPlace(user, name, place) { const pcs = this.pcs(user, name); for (const p of pcs) { this.sql.exec('UPDATE pc SET place = ? WHERE id = ?', place, p.id); this.tellState(p.id); } return pcs.length; }

  /** Where a report from this PC goes, or why it goes nowhere. */
  async route(key) {
    const pc = await this.known(key);
    if (!pc) return { error: 'unknown', status: 401 };
    if (!pc.user) return { error: 'not linked', status: 409 };
    if (!this.allow('report:' + pc.id, 240, HOUR)) return { error: 'too many', status: 429 };
    return { pc: pc.id, user: pc.user, place: pc.place, dm: this.get('dm:' + pc.user) };
  }

  // ---- the live screen (live.js)
  liveOf(pc) { return JSON.parse(this.get('live:' + pc) || 'null'); }
  setLive(pc, live) { if (live) this.put('live:' + pc, JSON.stringify(live)); else this.sql.exec('DELETE FROM kv WHERE k = ?', 'live:' + pc); }
  /** What is live for the PC with this key, if its owner still is who asked for it. */
  async liveFor(key) {
    const pc = await this.known(key), live = pc && this.liveOf(pc.id);
    return live && live.user === pc.user && this.allow('screen:' + pc.id, 1200, HOUR) ? live : null;
  }

  // ---- the open connections
  async fetch(request) {
    const pc = await this.known((request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
    if (!pc) return new Response('Unknown PC', { status: 401 });
    for (const old of this.ctx.getWebSockets(pc.id)) old.close(4000, 'opened again');
    const [theirs, ours] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ours, [pc.id]);
    ours.serializeAttachment(pc.id);
    this.tellState(pc.id);
    return new Response(null, { status: 101, webSocket: theirs });
  }
  tellState(id) {
    const pc = this.all('SELECT user, who, place FROM pc WHERE id = ?', id)[0];
    for (const s of this.ctx.getWebSockets(id)) try { s.send(JSON.stringify({ linked: pc && pc.user ? pc.who : null, place: pc && pc.place })); } catch { /* it's closing */ }
  }
  webSocketMessage(socket, text) {
    let got; try { got = JSON.parse(text); } catch { return; }
    const id = socket.deserializeAttachment();
    if (typeof got.name === 'string') this.sql.exec('UPDATE pc SET name = ? WHERE id = ?', got.name.slice(0, 30), id);
    const wait = this.waiting.get(got.answer);
    if (wait && wait.pc === id) { this.waiting.delete(got.answer); wait.done(String(got.text || 'Done.').slice(0, 1500), got.state); }
  }
  webSocketClose(socket, code) { try { socket.close(code === 1006 || code === 1005 ? 1000 : code); } catch { /* already closed */ } }

  /** Sends a command to this person's macros and waits for what they say. */
  async ask(user, name, order) {
    const pcs = this.pcs(user, name);
    if (!pcs.length) return null;
    return Promise.all(pcs.map(async p => {
      const socket = this.ctx.getWebSockets(p.id).filter(s => s.readyState === WebSocket.OPEN).pop();
      if (!socket) return { ...p, text: null };
      const id = random(6);
      const heard = await new Promise(end => {
        const done = (text, state) => end({ text, state: clean(state) });
        this.waiting.set(id, { pc: p.id, done });
        setTimeout(() => { if (this.waiting.delete(id)) done('No answer. Is AutoIslands frozen?'); }, 12000);
        try { socket.send(JSON.stringify({ ask: id, ...order })); } catch { this.waiting.delete(id); done(null); }
      });
      return { ...p, ...heard };
    }));
  }
}
