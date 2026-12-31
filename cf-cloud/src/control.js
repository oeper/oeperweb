// The control plane: one SQLite Durable Object holding hosts, instances, who may use them, usage and API keys,
// and the WebSocket of every host that is online. Hosts do the work; this only tells them what to do.
import { DurableObject } from 'cloudflare:workers';
import { OWNER_EMAILS } from '../../cf-ai-worker/src/auth.js';
import { hex, secret, sha256, clip, Fail } from './util.js';

export const KINDS = ['desktop', 'phone'];
export const SIZES = { small: { width: 1280, height: 720, ramMb: 768, cpus: 1 }, medium: { width: 1600, height: 900, ramMb: 1536, cpus: 2 }, large: { width: 1920, height: 1080, ramMb: 3072, cpus: 4 } };
const MAX_HOSTS = 20, MAX_INSTANCES = 50, TICKET_MS = 60_000, ONLINE_MS = 90_000, BUSY_MS = 180_000, IDLE_CHECK_MS = 5 * 60_000;
const isOwner = email => OWNER_EMAILS.includes(email);
const monthStart = now => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };

const TABLES = [
  'CREATE TABLE IF NOT EXISTS hosts (id TEXT PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, shared INTEGER DEFAULT 0, info TEXT, created INTEGER, seen INTEGER)',
  'CREATE TABLE IF NOT EXISTS instances (id TEXT PRIMARY KEY, owner TEXT NOT NULL, host TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, config TEXT NOT NULL, status TEXT NOT NULL, note TEXT, changed INTEGER, created INTEGER, used INTEGER)',
  'CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY AUTOINCREMENT, instance TEXT NOT NULL, owner TEXT NOT NULL, start INTEGER NOT NULL, stop INTEGER)',
  'CREATE TABLE IF NOT EXISTS access (email TEXT PRIMARY KEY, instances INTEGER NOT NULL, hours INTEGER NOT NULL, added INTEGER)',
  'CREATE TABLE IF NOT EXISTS keys (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, owner TEXT NOT NULL, label TEXT, created INTEGER, used INTEGER)',
  'CREATE TABLE IF NOT EXISTS tickets (hash TEXT PRIMARY KEY, session TEXT NOT NULL, side TEXT NOT NULL, exp INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, instance TEXT NOT NULL, live INTEGER DEFAULT 0, opened INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL)',
];

export class Control extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    for (const t of TABLES) this.sql.exec(t);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.waiting = new Map(); // command id -> what to do with the host's answer
  }

  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.all(q, ...a)[0] || null; }
  log(who, what) {
    this.sql.exec('INSERT INTO audit (ts, who, what) VALUES (?, ?, ?)', Date.now(), who, clip(what, 200));
    this.sql.exec('DELETE FROM audit WHERE id <= (SELECT max(id) FROM audit) - 2000');
  }

  // ── hosts' connections ────────────────────────────────────────────────
  socketOf(hostId) {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || a.host !== hostId || ws.readyState !== 1) continue;
      const ping = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      if (Math.max(a.at, ping ? ping.getTime() : 0) > Date.now() - ONLINE_MS) return ws;
    }
    return null;
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ host: null, at: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    let m;
    if (typeof raw !== 'string' || raw.length > 64_000) return ws.close(1009, 'too big');
    try { m = JSON.parse(raw); } catch { return ws.close(1003, 'not JSON'); }
    const att = ws.deserializeAttachment();
    if (!att.host) {
      const host = m && m.type === 'hello' && typeof m.token === 'string' ? this.one('SELECT id, name FROM hosts WHERE token = ?', await sha256(m.token)) : null;
      if (!host) return ws.close(4001, 'unknown host token');
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.host === host.id) try { other.close(4000, 'replaced by a newer connection'); } catch { /* gone */ }
      }
      ws.serializeAttachment({ host: host.id, at: Date.now() });
      this.sql.exec('UPDATE hosts SET info = ?, seen = ? WHERE id = ?', JSON.stringify(cleanInfo(m.info)), Date.now(), host.id);
      this.reconcile(host.id, Array.isArray(m.running) ? m.running : []);
      ws.send(JSON.stringify({ type: 'welcome', host: host.id, name: host.name }));
      return;
    }
    if (m.type === 'result') return this.waiting.get(m.id)?.(m);
    if (m.type === 'info') return void this.sql.exec('UPDATE hosts SET info = ?, seen = ? WHERE id = ?', JSON.stringify(cleanInfo(m.info)), Date.now(), att.host);
    if (m.type === 'stopped') { // a desktop ended on its own (logged out, crashed)
      const i = this.one('SELECT id, owner, name FROM instances WHERE id = ? AND host = ?', clip(m.instance, 20), att.host);
      if (!i) return;
      this.setStatus(i.id, 'stopped', clip(m.reason, 200));
      this.endRun(i.id);
      this.log(i.owner, `${i.name} stopped by itself`);
    }
  }

  async webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a?.host) this.sql.exec('UPDATE hosts SET seen = ? WHERE id = ?', Date.now(), a.host);
  }

  /** A host came back and says what is actually running. */
  reconcile(hostId, running) {
    const live = new Set(running.filter(x => typeof x === 'string'));
    for (const i of this.all('SELECT id, owner, status FROM instances WHERE host = ?', hostId)) {
      if (live.has(i.id)) {
        if (i.status !== 'running') this.setStatus(i.id, 'running');
        if (!this.one('SELECT id FROM runs WHERE instance = ? AND stop IS NULL', i.id)) this.sql.exec('INSERT INTO runs (instance, owner, start) VALUES (?, ?, ?)', i.id, i.owner, Date.now());
      } else {
        if (i.status !== 'stopped') this.setStatus(i.id, 'stopped');
        this.endRun(i.id);
      }
    }
  }

  command(hostId, message, ms = 90_000) {
    const ws = this.socketOf(hostId);
    if (!ws) return Promise.reject(new Fail(409, 'That host is offline.'));
    const id = hex(8);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting.delete(id); reject(new Fail(504, "The host didn't answer in time.")); }, ms);
      this.waiting.set(id, r => {
        clearTimeout(timer);
        this.waiting.delete(id);
        if (r.ok) resolve(r); else reject(new Fail(502, clip(r.error, 300) || "The host couldn't do that."));
      });
      ws.send(JSON.stringify({ ...message, type: 'cmd', id }));
    });
  }

  setStatus(id, status, note = null) { this.sql.exec('UPDATE instances SET status = ?, note = ?, changed = ? WHERE id = ?', status, note, Date.now(), id); }
  endRun(id) { this.sql.exec('UPDATE runs SET stop = ? WHERE instance = ? AND stop IS NULL', Date.now(), id); }

  // ── what the relay asks ───────────────────────────────────────────────
  async redeem(session, side, ticket) {
    const hash = await sha256(String(ticket));
    const row = this.one('SELECT hash FROM tickets WHERE hash = ? AND session = ? AND side = ? AND exp > ?', hash, session, side, Date.now());
    if (row) this.sql.exec('DELETE FROM tickets WHERE hash = ?', hash);
    return !!row;
  }
  async sessionLive(session) {
    this.sql.exec('UPDATE sessions SET live = 1 WHERE id = ?', session);
    this.sql.exec('UPDATE instances SET used = ? WHERE id = (SELECT instance FROM sessions WHERE id = ?)', Date.now(), session);
  }
  async sessionDone(session) {
    this.sql.exec('UPDATE instances SET used = ? WHERE id = (SELECT instance FROM sessions WHERE id = ?)', Date.now(), session);
    this.sql.exec('DELETE FROM sessions WHERE id = ?', session);
  }

  async keyUser(hash) {
    const k = this.one('SELECT id, owner FROM keys WHERE hash = ?', hash);
    if (!k) return null;
    this.sql.exec('UPDATE keys SET used = ? WHERE id = ?', Date.now(), k.id);
    return { email: k.owner };
  }

  // ── idle instances are stopped, like any cloud would ──────────────────
  async watchIdle() {
    if (this.one("SELECT id FROM instances WHERE status = 'running' LIMIT 1") && !await this.ctx.storage.getAlarm()) {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_CHECK_MS);
    }
  }
  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM sessions WHERE opened < ?', now - 12 * 3600_000);
    this.sql.exec('DELETE FROM sessions WHERE live = 0 AND opened < ?', now - TICKET_MS * 2);
    this.sql.exec('DELETE FROM tickets WHERE exp < ?', now);
    for (const i of this.all("SELECT * FROM instances WHERE status = 'running'")) {
      const minutes = JSON.parse(i.config).idleMinutes;
      const over = !isOwner(i.owner) && this.hoursUsed(i.owner) >= this.limits(i.owner).hours;
      const idle = minutes > 0 && (i.used || i.changed) < now - minutes * 60_000 && !this.one('SELECT id FROM sessions WHERE instance = ? AND live = 1', i.id);
      if ((over || idle) && this.socketOf(i.host)) {
        try { await this.stop(i, 'oeper cloud', over ? 'the monthly hours ran out' : `idle for ${minutes} minutes`); } catch { /* next time */ }
      }
    }
    await this.watchIdle();
  }

  // ── accounts and limits ───────────────────────────────────────────────
  limits(email) {
    if (isOwner(email)) return { owner: true, allowed: true, instances: MAX_INSTANCES, hours: null };
    const a = this.one('SELECT instances, hours FROM access WHERE email = ?', email);
    return { owner: false, allowed: !!a, instances: a?.instances || 0, hours: a?.hours || 0 };
  }
  hoursUsed(email) {
    const now = Date.now(), from = monthStart(now);
    let ms = 0;
    for (const r of this.all('SELECT start, stop FROM runs WHERE owner = ? AND (stop IS NULL OR stop > ?)', email, from)) ms += (r.stop || now) - Math.max(r.start, from);
    return Math.round(ms / 36_000) / 100;
  }

  // ── the API ───────────────────────────────────────────────────────────
  async api(email, method, parts, body, query) {
    try {
      return { status: 200, data: await this.route(email, method, parts, body || {}, query || {}) };
    } catch (e) {
      if (e instanceof Fail) return { status: e.status, data: { error: e.message } };
      console.log('control error', e && e.stack || String(e));
      return { status: 500, data: { error: 'Something went wrong.' } };
    }
  }

  async route(email, method, [area, id, action, ...more], body, query) {
    if (more.length) throw new Fail(404, 'No such address.');
    const lim = this.limits(email);
    if (area === 'me' && method === 'GET') return { email, ...lim, used: this.hoursUsed(email), mine: this.one('SELECT count(*) AS n FROM instances WHERE owner = ?', email).n };
    if (!lim.allowed) throw new Fail(403, 'oeper cloud is private for now.');
    if (area === 'hosts') return this.hostsRoute(email, lim, method, id, body, query);
    if (area === 'instances') return this.instancesRoute(email, lim, method, id, action, body, query);
    if (area === 'keys') return this.keysRoute(email, method, id, body);
    if (area === 'activity' && method === 'GET') {
      return { activity: lim.owner ? this.all('SELECT ts, who, what FROM audit ORDER BY id DESC LIMIT 100') : this.all('SELECT ts, who, what FROM audit WHERE who = ? ORDER BY id DESC LIMIT 100', email) };
    }
    if (area === 'access' && lim.owner) return this.accessRoute(email, method, id, body);
    throw new Fail(404, 'No such address.');
  }

  hostView(h, owner) {
    const info = JSON.parse(h.info || '{}');
    const running = this.one("SELECT count(*) AS n FROM instances WHERE host = ? AND status = 'running'", h.id).n;
    const view = { id: h.id, name: h.name, online: !!this.socketOf(h.id), desktop: info.desktop || null, shared: !!h.shared, running };
    return owner ? { ...view, info, created: h.created, seen: h.seen } : view;
  }
  usableHosts(lim) {
    const rows = this.all('SELECT * FROM hosts ORDER BY created');
    // other people only ever get hosts that put each desktop in its own container
    return lim.owner ? rows : rows.filter(h => h.shared && JSON.parse(h.info || '{}').desktop === 'container');
  }

  async hostsRoute(email, lim, method, id, body, query) {
    if (method === 'GET' && !id) return { hosts: this.usableHosts(lim).map(h => this.hostView(h, lim.owner)) };
    if (!lim.owner) throw new Fail(403, 'Only the owners manage hosts.');
    if (method === 'POST' && !id) {
      const name = clip(body.name, 40);
      if (!name) throw new Fail(400, 'Give the host a name.');
      if (this.one('SELECT count(*) AS n FROM hosts').n >= MAX_HOSTS) throw new Fail(400, `That is the limit of ${MAX_HOSTS} hosts.`);
      const hostId = hex(6), token = secret('och_');
      this.sql.exec('INSERT INTO hosts (id, name, token, created) VALUES (?, ?, ?, ?)', hostId, name, await sha256(token), Date.now());
      this.log(email, `added host ${name}`);
      return { host: this.hostView(this.one('SELECT * FROM hosts WHERE id = ?', hostId), true), token };
    }
    const h = this.one('SELECT * FROM hosts WHERE id = ?', id || '');
    if (!h) throw new Fail(404, 'No such host.');
    if (method === 'PATCH') {
      const name = body.name === undefined ? h.name : clip(body.name, 40);
      if (!name) throw new Fail(400, 'Give the host a name.');
      const shared = body.shared === undefined ? !!h.shared : body.shared === true;
      if (shared && JSON.parse(h.info || '{}').desktop !== 'container') throw new Fail(400, 'Only a host that runs desktops in containers can be shared with other people.');
      this.sql.exec('UPDATE hosts SET name = ?, shared = ? WHERE id = ?', name, shared ? 1 : 0, h.id);
      if (shared !== !!h.shared) this.log(email, `${shared ? 'shared' : 'stopped sharing'} host ${name}`);
      return { host: this.hostView(this.one('SELECT * FROM hosts WHERE id = ?', h.id), true) };
    }
    if (method === 'DELETE') {
      const n = this.one('SELECT count(*) AS n FROM instances WHERE host = ?', h.id).n;
      if (n && query.force !== '1') throw new Fail(409, `${n} instance${n === 1 ? ' is' : 's are'} still on this host.`);
      for (const i of this.all('SELECT id FROM instances WHERE host = ?', h.id)) { this.endRun(i.id); this.sql.exec('DELETE FROM instances WHERE id = ?', i.id); }
      this.sql.exec('DELETE FROM hosts WHERE id = ?', h.id);
      for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.host === h.id) try { ws.close(4001, 'host removed'); } catch { /* gone */ }
      this.log(email, `removed host ${h.name}`);
      return { ok: true };
    }
    throw new Fail(404, 'No such address.');
  }

  view(i) {
    const h = this.one('SELECT name FROM hosts WHERE id = ?', i.host);
    const online = !!this.socketOf(i.host);
    let status = i.status;
    if ((status === 'starting' || status === 'stopping') && i.changed < Date.now() - BUSY_MS) status = 'stopped';
    if (!online) status = 'offline';
    return { id: i.id, name: i.name, kind: i.kind, owner: i.owner, host: i.host, hostName: h?.name || '?', config: JSON.parse(i.config), status, note: i.note, created: i.created, used: i.used };
  }

  async instancesRoute(email, lim, method, id, action, body, query) {
    if (method === 'GET' && !id) {
      const rows = lim.owner ? this.all('SELECT * FROM instances ORDER BY created DESC') : this.all('SELECT * FROM instances WHERE owner = ? ORDER BY created DESC', email);
      return { instances: rows.map(i => this.view(i)) };
    }
    if (method === 'POST' && !id) return this.create(email, lim, body);
    const i = this.one('SELECT * FROM instances WHERE id = ?', id || '');
    // someone else's instance looks exactly like one that doesn't exist
    if (!i || (!lim.owner && i.owner !== email)) throw new Fail(404, 'No such instance.');
    if (method === 'GET' && !action) return { instance: this.view(i) };
    if (method === 'DELETE' && !action) {
      if (this.socketOf(i.host)) await this.command(i.host, { action: 'delete', instance: this.wire(i) });
      else if (query.force !== '1') throw new Fail(409, 'The host is offline, so its files cannot be removed now.');
      this.endRun(i.id);
      this.sql.exec('DELETE FROM instances WHERE id = ?', i.id);
      this.log(email, `deleted ${i.kind} ${i.name}`);
      return { ok: true };
    }
    if (method !== 'POST') throw new Fail(404, 'No such address.');
    if (action === 'start') return this.start(i, email, lim);
    if (action === 'stop') return this.stop(i, email);
    if (action === 'connect') return this.connect(i, lim);
    throw new Fail(404, 'No such address.');
  }

  wire(i) { return { id: i.id, kind: i.kind, config: JSON.parse(i.config) }; }

  create(email, lim, body) {
    const name = clip(body.name, 40);
    if (!name) throw new Fail(400, 'Give it a name.');
    const kind = body.kind;
    if (!KINDS.includes(kind)) throw new Fail(400, 'Choose a desktop or a phone.');
    // a phone can't be wiped between people, so phones stay with the owners
    if (kind === 'phone' && !lim.owner) throw new Fail(403, 'Phones are only for the owners.');
    if (this.one('SELECT count(*) AS n FROM instances WHERE owner = ?', email).n >= lim.instances) throw new Fail(400, `You can have ${lim.instances} instance${lim.instances === 1 ? '' : 's'}.`);
    const size = Object.hasOwn(SIZES, body.size) ? body.size : 'small';
    const idleMinutes = [0, 15, 30, 60, 240].includes(body.idleMinutes) && (lim.owner || body.idleMinutes) ? body.idleMinutes : 30;
    const config = { size, ...SIZES[size], idleMinutes };
    // the desktop's clock shows the maker's time, not the host's
    if (/^[A-Za-z][A-Za-z0-9_+\-/]{0,40}$/.test(body.tz || '')) config.tz = body.tz;
    const usable = this.usableHosts(lim).filter(h => {
      if (body.host && body.host !== 'auto' && h.id !== body.host) return false;
      const info = JSON.parse(h.info || '{}');
      return kind === 'desktop' ? !!info.desktop : (info.phones || []).some(p => !body.serial || p.serial === body.serial);
    });
    const online = usable.filter(h => this.socketOf(h.id));
    const load = h => this.one("SELECT count(*) AS n FROM instances WHERE host = ? AND status = 'running'", h.id).n;
    const host = online.sort((a, b) => load(a) - load(b))[0];
    if (!host) throw new Fail(409, kind === 'desktop' ? 'No host that can run a desktop is online.' : 'No host with that phone is online.');
    if (kind === 'phone') {
      config.serial = body.serial || JSON.parse(host.info).phones[0].serial;
      if (this.one("SELECT id FROM instances WHERE host = ? AND kind = 'phone' AND json_extract(config, '$.serial') = ?", host.id, config.serial)) throw new Fail(409, 'That phone is already in use as an instance.');
    }
    const instanceId = hex(6);
    this.sql.exec("INSERT INTO instances (id, owner, host, kind, name, config, status, changed, created) VALUES (?, ?, ?, ?, ?, ?, 'stopped', ?, ?)", instanceId, email, host.id, kind, name, JSON.stringify(config), Date.now(), Date.now());
    this.log(email, `created ${kind} ${name} on ${host.name}`);
    return { instance: this.view(this.one('SELECT * FROM instances WHERE id = ?', instanceId)) };
  }

  async start(i, email, lim) {
    const status = this.view(i).status;
    if (status === 'running') return { instance: this.view(i) };
    if (status === 'starting' || status === 'stopping') throw new Fail(409, 'It is already busy.');
    if (!lim.owner) {
      if (this.hoursUsed(email) >= lim.hours) throw new Fail(403, "This month's hours are used up.");
      if (!this.usableHosts(lim).some(h => h.id === i.host)) throw new Fail(403, 'That host is not shared any more.');
    }
    this.setStatus(i.id, 'starting');
    try {
      await this.command(i.host, { action: 'start', instance: this.wire(i) });
    } catch (e) {
      this.setStatus(i.id, 'stopped', e.message);
      throw e;
    }
    this.setStatus(i.id, 'running');
    this.sql.exec('UPDATE instances SET used = ? WHERE id = ?', Date.now(), i.id);
    this.endRun(i.id);
    this.sql.exec('INSERT INTO runs (instance, owner, start) VALUES (?, ?, ?)', i.id, i.owner, Date.now());
    this.log(email, `started ${i.name}`);
    await this.watchIdle();
    return { instance: this.view(this.one('SELECT * FROM instances WHERE id = ?', i.id)) };
  }

  async stop(i, who, why) {
    if (this.view(i).status === 'offline') throw new Fail(409, 'That host is offline.');
    this.setStatus(i.id, 'stopping');
    try {
      await this.command(i.host, { action: 'stop', instance: this.wire(i) });
    } catch (e) {
      this.setStatus(i.id, 'running', e.message);
      throw e;
    }
    this.setStatus(i.id, 'stopped', why || null);
    this.endRun(i.id);
    this.sql.exec('DELETE FROM sessions WHERE instance = ?', i.id);
    this.log(who === 'oeper cloud' ? i.owner : who, why ? `${i.name} stopped: ${why}` : `stopped ${i.name}`);
    return { instance: this.view(this.one('SELECT * FROM instances WHERE id = ?', i.id)) };
  }

  async connect(i, lim) {
    if (this.view(i).status !== 'running') throw new Fail(409, 'Start it first.');
    if (!lim.owner && !this.usableHosts(lim).some(h => h.id === i.host)) throw new Fail(403, 'That host is not shared any more.');
    if (this.one('SELECT count(*) AS n FROM sessions WHERE instance = ?', i.id).n >= 5) this.sql.exec('DELETE FROM sessions WHERE instance = ? AND live = 0', i.id);
    if (this.one('SELECT count(*) AS n FROM sessions WHERE instance = ?', i.id).n >= 5) throw new Fail(429, 'Too many open windows on this instance.');
    const session = hex(16), tickets = { client: secret(''), host: secret('') };
    for (const side of ['client', 'host']) {
      this.sql.exec('INSERT INTO tickets (hash, session, side, exp) VALUES (?, ?, ?, ?)', await sha256(tickets[side]), session, side, Date.now() + TICKET_MS);
    }
    this.sql.exec('INSERT INTO sessions (id, instance, opened) VALUES (?, ?, ?)', session, i.id, Date.now());
    try {
      await this.command(i.host, { action: 'open', instance: this.wire(i), session, ticket: tickets.host }, 30_000);
    } catch (e) {
      this.sql.exec('DELETE FROM sessions WHERE id = ?', session);
      throw e;
    }
    return { session, ticket: tickets.client, kind: i.kind };
  }

  async keysRoute(email, method, id, body) {
    if (method === 'GET') return { keys: this.all('SELECT id, label, created, used FROM keys WHERE owner = ? ORDER BY created DESC', email) };
    if (method === 'POST' && !id) {
      if (this.one('SELECT count(*) AS n FROM keys WHERE owner = ?', email).n >= 5) throw new Fail(400, 'Five keys is the limit.');
      const key = secret('ock_'), label = clip(body.label, 40) || 'key';
      this.sql.exec('INSERT INTO keys (id, hash, owner, label, created) VALUES (?, ?, ?, ?, ?)', hex(6), await sha256(key), email, label, Date.now());
      this.log(email, `made the API key ${label}`);
      return { key };
    }
    if (method === 'DELETE' && id) {
      this.sql.exec('DELETE FROM keys WHERE id = ? AND owner = ?', id, email);
      this.log(email, 'removed an API key');
      return { ok: true };
    }
    throw new Fail(404, 'No such address.');
  }

  accessRoute(email, method, who, body) {
    if (method === 'GET') return { people: this.all('SELECT email, instances, hours, added FROM access ORDER BY added DESC').map(p => ({ ...p, used: this.hoursUsed(p.email) })) };
    const person = clip(who, 120).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(person) || isOwner(person)) throw new Fail(400, "That isn't an email address you can add.");
    if (method === 'PUT') {
      const instances = Math.max(1, Math.min(5, Math.floor(Number(body.instances)) || 1));
      const hours = Math.max(1, Math.min(744, Math.floor(Number(body.hours)) || 10));
      this.sql.exec('INSERT INTO access (email, instances, hours, added) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET instances = excluded.instances, hours = excluded.hours', person, instances, hours, Date.now());
      this.log(email, `gave ${person} access`);
      return { ok: true };
    }
    if (method === 'DELETE') {
      this.sql.exec('DELETE FROM access WHERE email = ?', person);
      this.sql.exec('DELETE FROM keys WHERE owner = ?', person);
      this.log(email, `removed ${person}'s access`);
      return { ok: true };
    }
    throw new Fail(404, 'No such address.');
  }
}

/** What a host says about itself, kept to the fields and sizes we expect. */
export function cleanInfo(info) {
  const i = info && typeof info === 'object' ? info : {};
  const num = v => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  return {
    os: clip(i.os, 60), arch: clip(i.arch, 16), agent: clip(i.agent, 16),
    ramMb: num(i.ramMb), cpus: num(i.cpus),
    desktop: i.desktop === 'process' || i.desktop === 'container' ? i.desktop : null,
    phones: (Array.isArray(i.phones) ? i.phones : []).slice(0, 20)
      .map(p => ({ serial: clip(p?.serial, 80), model: clip(p?.model, 60), android: clip(p?.android, 10) }))
      .filter(p => p.serial),
  };
}
