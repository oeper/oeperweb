// The ledger: promo codes, product keys, who has oeper+, and how many epic AI messages each person has used today.
// One Durable Object (a single instance, "main") holds all of it, so counting and "this key was already used" are exact, never racy.
//
// Two kinds of code, kept apart on purpose:
//   product key  OPD-XXXX-XXXX-XXXX   a random key with a product prefix, made in bulk, normally one use. Unlocks a product (oeper+).
//   promo code   WELCOME50            a word the owner picks, can be used many times (cap, expiry, once per person). Gives a bonus.
// Where a code may be redeemed (scope): "epicai" works on oeper.dev/redeem AND inside the epic AI app, "site" only on oeper.dev.
// What a code gives (grant): plusDays (-1 = for life) of oeper+ and/or bonusNeurons (extra neurons, used after the daily allowance runs out)
//
// oeper+ is what people see as the name of the paid plan (in this file it is still called 'plus'): more neurons, more pictures a day, a bigger share of the pool.
// It is given by a code or product key for now (there is no payment processor yet); index.js publishes who has it as users/{email}.plusUntil for the + badge.
//
// Limits are in NEURONS (since 2026-12-17), because that is what Cloudflare bills. Cloudflare's free plan allows 10,000 neurons a day for the whole
// account; on the Gemma 4 model that is 9,091 neurons per million input tokens and 27,273 per million output tokens, so reading costs a third of writing
// and a bigger model costs more per token. Counting tokens made a long chat (the whole chat is read again on every message) look far more expensive than it
// is. The ledger also keeps a shared daily neuron pool for epic AI, and stops everyone when it is empty, so epic AI can never eat the rest of the allowance.
// A model paid for in dollars (Claude Haiku) costs 0 neurons here: it has its own dollar allowance.

import { DurableObject } from 'cloudflare:workers';
import { JB_TABLES, runJb } from './jeebot.js';

const DAY_MS = 86400_000;
const KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L, they get misread
const MAX_FAILS_PER_DAY = 8; // wrong codes per signed-in person per day
const MAX_FAILS_PER_IP = 40; // per network address (many people can share one)

export const DEFAULT_CONFIG = {
  // Neurons per person per day (guests are counted by network address). A typical epic AI turn on Gemma (3,000 tokens read, 500 written) costs about 41
  // neurons, so 1,100 is roughly 27 turns. These replaced 10k / 75k / 480k tokens (about 14.5 neurons per 1,000 tokens at a 70% read / 30% written mix).
  limits: { guest: { neurons: 150, messages: 5 }, free: { neurons: 1100 }, plus: { neurons: 6000 } },
  // Everyone together: how many neurons epic AI may spend per day (Cloudflare's free plan is 10,000 for the whole account, shared with the
  // One suite, study tools and moderation). The last reservePct of the pool is kept for Plus people.
  pool: { neurons: 7000, reservePct: 20 },
  // Pictures. Standard pictures come from FLUX.2 klein 4B on Workers AI, which costs neurons (about 104 for a 1024x1024 one), so they have their own small
  // daily neuron budget (also counted in the shared pool above; the last reservePct of it is kept for oeper+). "Best" pictures come from Google's
  // Nano Banana 2.1 through Cloudflare's billing: they cost real money instead of neurons, so only oeper+ gets them, a few a day, and everyone together
  // is capped (premiumGlobal; 0 turns them off). free / plus = pictures per person per day (the best ones are part of those, not extra).
  images: { free: 4, plus: 15, plusPremium: 3, budget: 2000, premiumGlobal: 20 },
  // Models that cost real money (Claude Haiku 5.5), in US dollars per `days`. Members: only time bought with a product key counts (promo codes and owner
  // grants give no allowance), and only while `members` is on. memberUsd must stay well under what a month of oeper+ earns: RM189 a year is about
  // US$3.80 a month, and $10 of credits costs $10.50. owners = one allowance shared by all site owners.
  hydro: { members: false, memberUsd: 2, ownerUsd: 5, days: 30 },
  // What oeper+ costs, in Malaysian ringgit, for plus.html to show (nothing can be bought yet: it is given out with codes and keys).
  shop: { month: { days: 30, priceMYR: 20.99 }, year: { days: 365, priceMYR: 189 } },
  // What the model costs, in neurons per million tokens (Cloudflare's price list for @cf/google/gemma-4-26b-a4b-it).
  rates: { inPerM: 9091, outPerM: 27273 },
  // Product keys: each product has a prefix. A promo code can never look like "<prefix>-xxxx-xxxx-xxxx".
  // (oeper.dev product codes all start with OPD-. Keys made earlier with the old EAI- prefix still redeem: redeeming looks the code up, it never checks the prefix.)
  products: { opd: { name: 'oeper.dev product code', prefix: 'OPD' } },
};

const dayOf = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const nextMidnight = (t = Date.now()) => Math.floor(t / DAY_MS) * DAY_MS + DAY_MS;
export const normalizeCode = s => String(s || '').trim().toUpperCase().replace(/\s+/g, '');
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

function cleanGrant(g) {
  g = g || {};
  const plusDays = g.plusDays === -1 ? -1 : clampInt(g.plusDays, 0, 3650);
  const bonusNeurons = clampInt(g.bonusNeurons, 0, 1_000_000_000);
  // boost: this many percent more daily neurons for boostDays days ("10% more usage for a month")
  const boostPercent = clampInt(g.boostPercent, 0, 1000);
  const boostDays = boostPercent > 0 ? clampInt(g.boostDays || 30, 1, 3650) : 0;
  return { plusDays, bonusNeurons, boostPercent, boostDays };
}
const grantEmpty = g => g.plusDays === 0 && g.bonusNeurons === 0 && !g.boostPercent;
export function describeGrant(g) {
  const parts = [];
  if (g.plusDays === -1) parts.push('oeper+ for life');
  else if (g.plusDays > 0) parts.push(`${g.plusDays} day${g.plusDays === 1 ? '' : 's'} of oeper+`);
  if (g.bonusNeurons > 0) parts.push(`${g.bonusNeurons.toLocaleString('en-US')} extra neurons`);
  if (g.boostPercent > 0) parts.push(`${g.boostPercent}% more usage for ${g.boostDays % 30 === 0 ? (g.boostDays / 30) + ' month' + (g.boostDays === 30 ? '' : 's') : g.boostDays + ' days'}`);
  return parts.join(' + ') || 'nothing';
}

function randomKey(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map(b => KEY_ALPHABET[b % KEY_ALPHABET.length]);
  return `${prefix}-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}
const looksLikeKey = (code, config) => Object.values(config.products).some(p => code.startsWith(p.prefix + '-') && /^[A-Z0-9]{2,6}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code));

// Promo codes that stay available for a limited time without anyone creating them in promo-admin: made on first use.
const SEED_PROMOS = {
  EAIRELEASE: { grant: { boostPercent: 10, boostDays: 30 }, expiresAt: Date.UTC(2026, 9, 31, 23, 59, 59, 999), note: 'epic AI release: 10% more usage for a month, until the end of October 2026' },
};
/** A person's daily neuron limit: the plan's, plus any active boost from a code. */
function limitFor(cfg, plan, user, now) {
  const base = (cfg.limits[plan] && cfg.limits[plan].neurons) || 0;
  return user && user.boostUntil > now && user.boostPct > 0 ? Math.round(base * (1 + user.boostPct / 100)) : base;
}
function planOf(user, now = Date.now()) {
  return user && (user.plusUntil === -1 || user.plusUntil > now) ? 'plus' : 'free';
}
function userView(user, now = Date.now()) {
  const u = user || { plusUntil: 0, bonus: 0 };
  return { plan: planOf(u, now), plusUntil: u.plusUntil === -1 ? -1 : (u.plusUntil > now ? u.plusUntil : 0), bonus: u.bonus || 0, marker: u.marker || 0 };
}

export class Ledger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // shared conversations (public read-only links). SQL rather than key/value because a conversation with pictures is bigger than a key/value entry may be
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT, body TEXT NOT NULL, created INTEGER, updated INTEGER, views INTEGER DEFAULT 0)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS shares_owner ON shares(owner)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS forms (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT, def TEXT NOT NULL, open INTEGER DEFAULT 1, created INTEGER, updated INTEGER, count INTEGER DEFAULT 0, bytes INTEGER DEFAULT 0)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS forms_owner ON forms(owner)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS formres (id TEXT PRIMARY KEY, form TEXT NOT NULL, who TEXT, email TEXT, body TEXT NOT NULL, score INTEGER, max INTEGER, at INTEGER)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS formres_form ON formres(form, at)');
    // added when drafts moved to the account (2026-12-27): forms that already existed were all published ones
    for (const col of ['draft TEXT', 'published INTEGER DEFAULT 1', 'questions INTEGER DEFAULT 0']) {
      try { ctx.storage.sql.exec('ALTER TABLE forms ADD COLUMN ' + col); } catch { /* already there */ }
    }
    // quick sign-in: a six-digit code made on a signed-in device (2 minutes, one use) and the wrong guesses made against it
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS quickcodes (code TEXT PRIMARY KEY, uid TEXT NOT NULL, email TEXT NOT NULL, exp INTEGER NOT NULL)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS quickfails (ip TEXT NOT NULL, t INTEGER NOT NULL)');
    // approve-on-your-phone sign-in: a new device asks for an account by email and shows a number; a signed-in device picks that number out of three
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS approvals (id TEXT PRIMARY KEY, secret TEXT NOT NULL, email TEXT NOT NULL, num INTEGER NOT NULL, choices TEXT NOT NULL, label TEXT, place TEXT, ip TEXT, created INTEGER NOT NULL, exp INTEGER NOT NULL, status TEXT NOT NULL, uid TEXT)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS approvals_email ON approvals(email, status)');
    // Scheduled tasks (a daily brief, "watch this page"), their results (the inbox the apps show), and epic AI developer API keys (only a hash is kept)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, email TEXT NOT NULL, kind TEXT NOT NULL, title TEXT, instruction TEXT NOT NULL, every_h INTEGER NOT NULL, at_hour INTEGER, next_run INTEGER NOT NULL, last_run INTEGER, last_hash TEXT, runs INTEGER DEFAULT 0, created INTEGER, active INTEGER DEFAULT 1)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS tasks_due ON tasks(active, next_run)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS inbox (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, ts INTEGER NOT NULL, task_id TEXT, title TEXT, body TEXT NOT NULL, read INTEGER DEFAULT 0)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS inbox_email ON inbox(email, id)');
    // epic AI's knowledge base: notes kept for one person (see kb.js)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kb (id TEXT PRIMARY KEY, email TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT, source TEXT, created INTEGER, updated INTEGER, uses INTEGER DEFAULT 0)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS kb_email ON kb(email, updated)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS devkeys (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, label TEXT, created INTEGER, used INTEGER, day TEXT, tokens INTEGER DEFAULT 0)');
    // Epicenter (the app store): one row per app id. data = the approved entry (what everyone sees), pending = a submitted change waiting for an owner
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS epicenter (id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT, pending TEXT, status TEXT NOT NULL, note TEXT, created INTEGER, updated INTEGER)');
    // Epicenter publish keys: only a hash is kept; a key lets a script add/update the apps its owner already owns (see handleEpicenter)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS epickeys (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, label TEXT, created INTEGER, used INTEGER)');
    // Epicenter download counts (one per person-or-network per app per day) and star ratings / reviews (one per person per app)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS epicdl (id TEXT NOT NULL, who TEXT NOT NULL, day INTEGER NOT NULL, PRIMARY KEY (id, who, day))');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS epicdlcount (id TEXT PRIMARY KEY, n INTEGER NOT NULL)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS epicrate (id TEXT NOT NULL, email TEXT NOT NULL, stars INTEGER NOT NULL, review TEXT, name TEXT, created INTEGER, updated INTEGER, PRIMARY KEY (id, email))');
    // each person's sealed Google connection (see google.js); the worker encrypts it, this only stores the text
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS google (email TEXT PRIMARY KEY, data TEXT NOT NULL)');
    // jeebot hub (jeebot.js): the owner's jb conversations, drafts and settings, shared by the WhatsApp bot and the epic AI app
    for (const q of JB_TABLES) ctx.storage.sql.exec(q);
    // allowances moved from tokens to neurons: convert the stored numbers before the first request, so nothing new is written in the old unit
    ctx.blockConcurrencyWhile(async () => { await this.#toNeurons((await ctx.storage.get('config')) || {}); });
  }
  /** jeebot hub operations (jeebot.js); one Durable Object call each so the outbox and approvals never race. */
  jb(op, a) { return runJb(this.ctx.storage.sql, op, a); }
  /** [auto]: a site owner's own submission goes live straight away. */
  epicSubmit(email, app, auto, ownerAny) {
    const sql = this.ctx.storage.sql, now = Date.now();
    const row = sql.exec('SELECT owner, data FROM epicenter WHERE id = ?', app.id).toArray()[0];
    if (row && row.owner !== email && !ownerAny) return { ok: false, error: 'That app id already belongs to someone else.' };
    if (!ownerAny) {
      const mine = sql.exec('SELECT count(*) AS n FROM epicenter WHERE owner = ?', email).toArray()[0].n;
      if (!row && mine >= 30) return { ok: false, error: 'You already have 30 apps in Epicenter.' };
      const recent = sql.exec('SELECT count(*) AS n FROM epicenter WHERE owner = ? AND updated > ?', email, now - 86400_000).toArray()[0].n;
      if (recent >= 8) return { ok: false, error: 'Too many submissions today. Try again tomorrow.' };
    }
    const json = JSON.stringify(app);
    if (!row) sql.exec('INSERT INTO epicenter (id, owner, data, pending, status, note, created, updated) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)', app.id, email, auto ? json : null, auto ? null : json, auto ? 'approved' : 'pending', now, now);
    else sql.exec('UPDATE epicenter SET data = ?, pending = ?, status = ?, note = NULL, updated = ? WHERE id = ?', auto ? json : row.data, auto ? null : json, auto ? 'approved' : 'pending', now, app.id);
    return { ok: true, status: auto ? 'approved' : 'pending' };
  }
  epicCatalog() {
    return this.ctx.storage.sql.exec('SELECT id, data, updated FROM epicenter WHERE data IS NOT NULL ORDER BY updated DESC').toArray()
      .map(r => { try { return { ...JSON.parse(r.data), updated: r.updated }; } catch { return null; } }).filter(Boolean)
      // Epicenter lists installable apps only: drop web / pwa / link entries an earlier version accepted
      .map(app => ({ ...app, assets: (app.assets || []).filter(x => x.platform !== 'web' && !['pwa', 'link', 'store'].includes(x.format)) })).filter(app => app.assets.length);
  }
  /** Counts a download once per [who] per app per day. Returns the new total. */
  epicDownload(id, who) {
    const sql = this.ctx.storage.sql, day = Math.floor(Date.now() / 86400_000);
    const fresh = sql.exec('INSERT OR IGNORE INTO epicdl (id, who, day) VALUES (?, ?, ?)', id, who, day).rowsWritten > 0;
    if (fresh) sql.exec('INSERT INTO epicdlcount (id, n) VALUES (?, 1) ON CONFLICT(id) DO UPDATE SET n = n + 1', id);
    if (fresh && Math.random() < 0.02) sql.exec('DELETE FROM epicdl WHERE day < ?', day - 2);
    return (sql.exec('SELECT n FROM epicdlcount WHERE id = ?', id).toArray()[0] || { n: 0 }).n;
  }
  /** { [id]: { downloads, rating, ratings } } for every app that has any. */
  epicStats() {
    const sql = this.ctx.storage.sql, out = {};
    for (const r of sql.exec('SELECT id, n FROM epicdlcount').toArray()) out[r.id] = { downloads: r.n, rating: 0, ratings: 0 };
    for (const r of sql.exec('SELECT id, count(*) AS c, avg(stars) AS a FROM epicrate GROUP BY id').toArray()) (out[r.id] = out[r.id] || { downloads: 0 }), Object.assign(out[r.id], { rating: Math.round(r.a * 10) / 10, ratings: r.c });
    return out;
  }
  epicReviews(id, email) {
    const sql = this.ctx.storage.sql;
    const rows = sql.exec("SELECT email, stars, review, name, updated FROM epicrate WHERE id = ? ORDER BY length(coalesce(review, '')) > 0 DESC, updated DESC LIMIT 40", id).toArray();
    const mineRow = rows.find(r => r.email === email);
    return { reviews: rows.map(r => ({ stars: r.stars, review: r.review || '', name: r.name || 'Someone', updated: r.updated, mine: !!email && r.email === email })), mine: mineRow ? { stars: mineRow.stars, review: mineRow.review || '' } : null };
  }
  epicRate(id, email, stars, review, name) {
    const sql = this.ctx.storage.sql, now = Date.now();
    if (!stars) { sql.exec('DELETE FROM epicrate WHERE id = ? AND email = ?', id, email); return true; }
    sql.exec('INSERT INTO epicrate (id, email, stars, review, name, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id, email) DO UPDATE SET stars = excluded.stars, review = excluded.review, name = excluded.name, updated = excluded.updated', id, email, stars, review, name, now, now);
    return true;
  }
  /** Owners: remove somebody's review by the position shown in the list (matched on id + name + time). */
  epicReviewRemove(id, name, updated) { this.ctx.storage.sql.exec('DELETE FROM epicrate WHERE id = ? AND name = ? AND updated = ?', id, name, updated); return true; }
  epicMine(email) {
    return this.ctx.storage.sql.exec('SELECT id, data, pending, status, note, updated FROM epicenter WHERE owner = ? ORDER BY updated DESC', email).toArray()
      .map(r => ({ id: r.id, status: r.status, note: r.note, updated: r.updated, live: !!r.data, app: JSON.parse(r.pending || r.data) }));
  }
  epicPending() {
    return this.ctx.storage.sql.exec("SELECT id, owner, data, pending, updated FROM epicenter WHERE pending IS NOT NULL ORDER BY updated ASC").toArray()
      .map(r => ({ id: r.id, owner: r.owner, updated: r.updated, isUpdate: !!r.data, app: JSON.parse(r.pending) }));
  }
  epicReview(id, action, note) {
    const sql = this.ctx.storage.sql, row = sql.exec('SELECT data, pending FROM epicenter WHERE id = ?', id).toArray()[0];
    if (!row) return false;
    if (action === 'approve' && row.pending) sql.exec("UPDATE epicenter SET data = pending, pending = NULL, status = 'approved', note = NULL, updated = ? WHERE id = ?", Date.now(), id);
    else if (action === 'reject') sql.exec('UPDATE epicenter SET pending = NULL, status = ?, note = ?, updated = ? WHERE id = ?', row.data ? 'approved' : 'rejected', String(note || '').slice(0, 300), Date.now(), id);
    else return false;
    return true;
  }
  epicRemove(email, id, any) {
    const sql = this.ctx.storage.sql, row = sql.exec('SELECT owner FROM epicenter WHERE id = ?', id).toArray()[0];
    if (!row || (row.owner !== email && !any)) return false;
    sql.exec('DELETE FROM epicenter WHERE id = ?', id);
    return true;
  }
  /** Approved apps that have a file with an update manifest (so the worker can follow new releases by itself). [email]: only that person's. */
  epicTrackable(email) {
    const q = email ? this.ctx.storage.sql.exec('SELECT id, data FROM epicenter WHERE data IS NOT NULL AND owner = ?', email) : this.ctx.storage.sql.exec('SELECT id, data FROM epicenter WHERE data IS NOT NULL');
    const out = [];
    for (const r of q.toArray()) {
      try { const a = JSON.parse(r.data); const m = a.assets.map((x, i) => (x.manifest ? { i, url: x.manifest } : null)).filter(Boolean); if (m.length) out.push({ id: r.id, manifests: m }); } catch { /* skip a broken row */ }
    }
    return out;
  }
  /** Applies freshly fetched manifests to the stored entry (see applyManifests); the entry's "updated" time moves only when something really changed. */
  epicApplyManifests(id, results, apply) {
    const sql = this.ctx.storage.sql, row = sql.exec('SELECT data FROM epicenter WHERE id = ?', id).toArray()[0];
    if (!row || !row.data) return false;
    const { app, changed } = apply(JSON.parse(row.data), results);
    if (changed) sql.exec('UPDATE epicenter SET data = ?, updated = ? WHERE id = ?', JSON.stringify(app), Date.now(), id);
    return changed;
  }
  epicKeyAdd(email, hash, label) {
    const sql = this.ctx.storage.sql;
    if (sql.exec('SELECT count(*) AS n FROM epickeys WHERE owner = ?', email).toArray()[0].n >= 5) return false;
    sql.exec('INSERT INTO epickeys (hash, owner, label, created, used) VALUES (?, ?, ?, ?, NULL)', hash, email, String(label || '').slice(0, 40), Date.now());
    return true;
  }
  epicKeyList(email) {
    return this.ctx.storage.sql.exec('SELECT hash, label, created, used FROM epickeys WHERE owner = ? ORDER BY created DESC', email).toArray().map(r => ({ id: r.hash.slice(0, 10), label: r.label, created: r.created, used: r.used }));
  }
  epicKeyRevoke(email, id) {
    const sql = this.ctx.storage.sql, row = sql.exec('SELECT hash FROM epickeys WHERE owner = ? AND substr(hash, 1, 10) = ?', email, String(id || '').slice(0, 10)).toArray()[0];
    if (!row) return false;
    sql.exec('DELETE FROM epickeys WHERE hash = ?', row.hash); return true;
  }
  /** The email a key belongs to (and remembers it was just used), or null. */
  epicKeyOwner(hash) {
    const sql = this.ctx.storage.sql, row = sql.exec('SELECT owner FROM epickeys WHERE hash = ?', hash).toArray()[0];
    if (!row) return null;
    sql.exec('UPDATE epickeys SET used = ? WHERE hash = ?', Date.now(), hash);
    return row.owner;
  }
  /** One of [email]'s apps as it currently stands (a waiting change counts), or null. */
  epicOwnerOf(id) {
    const row = this.ctx.storage.sql.exec('SELECT owner FROM epicenter WHERE id = ?', id).toArray()[0];
    return row ? row.owner : null;
  }
  epicGetMine(email, id) {
    const row = this.ctx.storage.sql.exec('SELECT data, pending FROM epicenter WHERE id = ? AND owner = ?', id, email).toArray()[0];
    try { return row ? JSON.parse(row.pending || row.data) : null; } catch { return null; }
  }
  googleGet(email) { const r = this.ctx.storage.sql.exec('SELECT data FROM google WHERE email = ?', email).toArray()[0]; return r ? r.data : null; }
  googleSet(email, data) { this.ctx.storage.sql.exec('INSERT INTO google (email, data) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET data = excluded.data', email, data); return true; }
  googleDel(email) { this.ctx.storage.sql.exec('DELETE FROM google WHERE email = ?', email); return true; }

  // ── shared conversations ──
  /** Saves a snapshot. With an id the person already owns it is updated in place (same link); otherwise a new link is made. At most 100 links per person. */
  shareSave(email, id, title, body) {
    const sql = this.ctx.storage.sql, now = Date.now();
    if (id) {
      const row = sql.exec('SELECT owner FROM shares WHERE id = ?', id).toArray()[0];
      if (row && row.owner === email) { sql.exec('UPDATE shares SET title = ?, body = ?, updated = ? WHERE id = ?', title, body, now, id); return { ok: true, id, updated: true }; }
    }
    const n = sql.exec('SELECT COUNT(*) AS n FROM shares WHERE owner = ?', email).toArray()[0].n;
    if (n >= 100) return { ok: false, reason: 'limit' };
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    const nid = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    sql.exec('INSERT INTO shares (id, owner, title, body, created, updated, views) VALUES (?, ?, ?, ?, ?, ?, 0)', nid, email, title, body, now, now);
    return { ok: true, id: nid };
  }
  shareGet(id) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec('SELECT id, title, body, created, updated FROM shares WHERE id = ?', id).toArray()[0];
    if (!row) return null;
    sql.exec('UPDATE shares SET views = views + 1 WHERE id = ?', id);
    return row;
  }
  shareDelete(email, id, any) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec('SELECT owner FROM shares WHERE id = ?', id).toArray()[0];
    if (!row || (row.owner !== email && !any)) return false;
    sql.exec('DELETE FROM shares WHERE id = ?', id);
    return true;
  }
  // ── oneForm: published forms and their responses (forms.js) ──
  #newId(n = 9) { return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  #ownForm(email, id) { const r = this.ctx.storage.sql.exec('SELECT owner FROM forms WHERE id = ?', id).toArray()[0]; return !!r && r.owner === email; }
  /** The editor's draft. Creates the form on first save; the published copy follows once there is one. */
  formDraftSave(email, id, f, most) {
    const sql = this.ctx.storage.sql, now = Date.now();
    const row = sql.exec('SELECT owner, def, open, published, updated, count FROM forms WHERE id = ?', id).toArray()[0];
    if (!row) {
      if (f.base) return { ok: false, reason: 'gone' };
      if (sql.exec('SELECT COUNT(*) AS n FROM forms WHERE owner = ?', email).toArray()[0].n >= most) return { ok: false, reason: 'limit' };
      sql.exec('INSERT INTO forms (id, owner, title, def, draft, open, published, questions, created, updated, count, bytes) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 0, 0)',
        id, email, f.title, f.publish ? f.def : '', f.draft, f.publish ? 1 : 0, f.questions, now, now);
      return { ok: true, updated: now, published: f.publish, open: true, live: f.publish, count: 0 };
    }
    if (row.owner !== email) return { ok: false, reason: 'owner' };
    if (row.updated !== f.base) return { ok: false, reason: 'conflict', updated: row.updated };
    const published = f.publish || !!row.published;
    // the public copy keeps its last good version while the draft has no question in it
    const def = published && f.def ? f.def : row.def;
    const stamp = Math.max(now, row.updated + 1); // two saves in one millisecond must still look different
    sql.exec('UPDATE forms SET title = ?, draft = ?, def = ?, published = ?, questions = ?, updated = ? WHERE id = ?', f.title, f.draft, def, published ? 1 : 0, f.questions, stamp, id);
    return { ok: true, updated: stamp, published, open: !!row.open, live: published && !!f.def, count: row.count };
  }
  formDraft(email, id) {
    if (!this.#ownForm(email, id)) return null;
    return this.ctx.storage.sql.exec('SELECT title, draft, def, open, published, created, updated, count FROM forms WHERE id = ?', id).toArray()[0];
  }
  formGet(id) { return this.ctx.storage.sql.exec('SELECT owner, def, open, published FROM forms WHERE id = ?', id).toArray()[0] || null; }
  formList(email) { return this.ctx.storage.sql.exec('SELECT id, title, open, published, questions, count, created, updated FROM forms WHERE owner = ? ORDER BY updated DESC', email).toArray(); }
  /** Takes the public link and the answers away; the draft stays. */
  formUnpublish(email, id) {
    if (!this.#ownForm(email, id)) return false;
    this.ctx.storage.sql.exec('DELETE FROM formres WHERE form = ?', id);
    this.ctx.storage.sql.exec("UPDATE forms SET published = 0, def = '', open = 1, count = 0, bytes = 0 WHERE id = ?", id);
    return true;
  }
  formOpen(email, id, open) {
    if (!this.#ownForm(email, id)) return false;
    this.ctx.storage.sql.exec('UPDATE forms SET open = ? WHERE id = ?', open ? 1 : 0, id);
    return true;
  }
  formRemove(email, id, any) {
    const sql = this.ctx.storage.sql, row = this.formGet(id);
    if (!row || (row.owner !== email && !any)) return false;
    sql.exec('DELETE FROM formres WHERE form = ?', id);
    sql.exec('DELETE FROM forms WHERE id = ?', id);
    return true;
  }
  /** Adds one response. who = a fingerprint of the person, only when each may answer once. */
  formAnswer(id, r, once, most, mostBytes) {
    const sql = this.ctx.storage.sql;
    const f = sql.exec('SELECT open, count, bytes FROM forms WHERE id = ?', id).toArray()[0];
    if (!f) return { ok: false, reason: 'gone' };
    if (!f.open) return { ok: false, reason: 'closed' };
    if (once && sql.exec('SELECT 1 AS x FROM formres WHERE form = ? AND who = ? LIMIT 1', id, r.who).toArray().length) return { ok: false, reason: 'twice' };
    if (f.count >= most || f.bytes + r.body.length > mostBytes) return { ok: false, reason: 'full' };
    sql.exec('INSERT INTO formres (id, form, who, email, body, score, max, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', this.#newId(12), id, r.who, r.email, r.body, r.score, r.max, Date.now());
    sql.exec('UPDATE forms SET count = count + 1, bytes = bytes + ? WHERE id = ?', r.body.length, id);
    return { ok: true };
  }
  formResponses(email, id, offset) {
    if (!this.#ownForm(email, id)) return null;
    const sql = this.ctx.storage.sql;
    const f = sql.exec('SELECT def, open, count FROM forms WHERE id = ?', id).toArray()[0];
    return { def: f.def, open: !!f.open, count: f.count, rows: sql.exec('SELECT id, email, body, score, max, at FROM formres WHERE form = ? ORDER BY at, id LIMIT 1000 OFFSET ?', id, offset).toArray() };
  }
  /** One response (rid), or all of them. */
  formResponsesDelete(email, id, rid) {
    if (!this.#ownForm(email, id)) return false;
    const sql = this.ctx.storage.sql;
    if (rid) sql.exec('DELETE FROM formres WHERE form = ? AND id = ?', id, rid); else sql.exec('DELETE FROM formres WHERE form = ?', id);
    sql.exec('UPDATE forms SET count = (SELECT COUNT(*) FROM formres WHERE form = ?), bytes = (SELECT COALESCE(SUM(LENGTH(body)), 0) FROM formres WHERE form = ?) WHERE id = ?', id, id, id);
    return true;
  }

  // ── scheduled tasks + inbox + developer keys ──
  taskCreate(email, t, max) {
    const sql = this.ctx.storage.sql;
    const n = sql.exec('SELECT COUNT(*) AS n FROM tasks WHERE email = ? AND active = 1', email).toArray()[0].n;
    if (n >= max) return { ok: false, reason: 'limit', max };
    const id = crypto.randomUUID().slice(0, 8), now = Date.now();
    sql.exec('INSERT INTO tasks (id, email, kind, title, instruction, every_h, at_hour, next_run, created, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)', id, email, t.kind, t.title, t.instruction, t.everyH, t.atHour == null ? null : t.atHour, t.nextRun, now);
    return { ok: true, id };
  }
  taskList(email) { return this.ctx.storage.sql.exec('SELECT id, kind, title, instruction, every_h, at_hour, next_run, last_run, runs FROM tasks WHERE email = ? AND active = 1 ORDER BY created', email).toArray(); }
  taskDelete(email, id) { const r = this.ctx.storage.sql.exec('UPDATE tasks SET active = 0 WHERE id = ? AND email = ? AND active = 1', id, email); return r.rowsWritten > 0; }
  taskDue(now, limit) { return this.ctx.storage.sql.exec('SELECT * FROM tasks WHERE active = 1 AND next_run <= ? ORDER BY next_run LIMIT ?', now, limit).toArray(); }
  taskDone(id, nextRun, hash) { this.ctx.storage.sql.exec('UPDATE tasks SET next_run = ?, last_run = ?, last_hash = ?, runs = runs + 1 WHERE id = ?', nextRun, Date.now(), hash, id); }
  inboxAdd(email, taskId, title, body) {
    const sql = this.ctx.storage.sql;
    sql.exec('INSERT INTO inbox (email, ts, task_id, title, body, read) VALUES (?, ?, ?, ?, ?, 0)', email, Date.now(), taskId, String(title || '').slice(0, 120), String(body || '').slice(0, 6000));
    sql.exec('DELETE FROM inbox WHERE email = ? AND id NOT IN (SELECT id FROM inbox WHERE email = ? ORDER BY id DESC LIMIT 100)', email, email);
  }
  inboxList(email, limit) { return this.ctx.storage.sql.exec('SELECT id, ts, task_id, title, body, read FROM inbox WHERE email = ? ORDER BY id DESC LIMIT ?', email, limit || 30).toArray(); }
  inboxUnread(email) { return this.ctx.storage.sql.exec('SELECT COUNT(*) AS n FROM inbox WHERE email = ? AND read = 0', email).toArray()[0].n; }
  inboxRead(email, ids) {
    const sql = this.ctx.storage.sql;
    if (ids === 'all') sql.exec('UPDATE inbox SET read = 1 WHERE email = ?', email);
    else for (const id of (Array.isArray(ids) ? ids : []).slice(0, 100)) sql.exec('UPDATE inbox SET read = 1 WHERE email = ? AND id = ?', email, Number(id) || 0);
  }
  inboxDelete(email, id) { this.ctx.storage.sql.exec(id === 'all' ? 'DELETE FROM inbox WHERE email = ?' : 'DELETE FROM inbox WHERE email = ? AND id = ?', ...(id === 'all' ? [email] : [email, Number(id) || 0])); }
  // ── knowledge base ──
  #kbRow(r) { let tags = []; try { tags = JSON.parse(r.tags || '[]'); } catch {} return { id: r.id, title: r.title, body: r.body, tags, source: r.source || '', created: r.created, updated: r.updated, uses: r.uses || 0 }; }
  kbList(email) { return this.ctx.storage.sql.exec('SELECT id, title, body, tags, source, created, updated, uses FROM kb WHERE email = ? ORDER BY updated DESC', email).toArray().map(r => this.#kbRow(r)); }
  kbCount(email) { return this.ctx.storage.sql.exec('SELECT COUNT(*) AS n FROM kb WHERE email = ?', email).toArray()[0].n; }
  kbTouch(email, ids) { for (const id of (ids || []).slice(0, 10)) this.ctx.storage.sql.exec('UPDATE kb SET uses = uses + 1 WHERE email = ? AND id = ?', email, String(id)); }
  /** Adds or updates a note. {id?, title, body, mode:'append'|'replace', tags, source}. With no id the title picks the note (case-insensitive), so repeating a title merges. */
  kbWrite(email, n, max) {
    const sql = this.ctx.storage.sql, now = Date.now();
    const tags = JSON.stringify(n.tags || []);
    let row = null;
    if (n.id) row = sql.exec('SELECT id, title, body, tags FROM kb WHERE email = ? AND id = ?', email, String(n.id)).toArray()[0] || null;
    if (!row) row = sql.exec('SELECT id, title, body, tags FROM kb WHERE email = ? AND lower(title) = lower(?)', email, n.title).toArray()[0] || null;
    if (!row) {
      if (this.kbCount(email) >= max) return { ok: false, max };
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      sql.exec('INSERT INTO kb (id, email, title, body, tags, source, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, email, n.title, n.body, tags, n.source || '', now, now);
      return { ok: true, id, title: n.title, chars: n.body.length, created: true };
    }
    let body = n.body, trimmed = false;
    if (n.mode === 'append') {
      const had = String(row.body || '');
      if (had.includes(n.body)) body = had;                       // saying the same thing twice must not grow the note
      else body = had ? had + '\n' + n.body : n.body;
      if (body.length > 4000) { body = body.slice(body.length - 4000); const nl = body.indexOf('\n'); if (nl > 0 && nl < 400) body = body.slice(nl + 1); trimmed = true; }
    }
    let merged = n.tags || [];
    if (n.mode === 'append') { try { merged = [...new Set([...JSON.parse(row.tags || '[]'), ...merged])].slice(0, 6); } catch {} }
    sql.exec('UPDATE kb SET title = ?, body = ?, tags = ?, updated = ? WHERE email = ? AND id = ?', n.id ? n.title : row.title, body, JSON.stringify(merged), now, email, row.id);
    return { ok: true, id: row.id, title: n.id ? n.title : row.title, chars: body.length, created: false, trimmed };
  }
  kbDelete(email, id) { return this.ctx.storage.sql.exec('DELETE FROM kb WHERE email = ? AND id = ?', email, String(id)).rowsWritten > 0; }
  kbDeleteByTitle(email, title) { return this.ctx.storage.sql.exec('DELETE FROM kb WHERE email = ? AND lower(title) = lower(?)', email, title).rowsWritten > 0; }
  devKeyCreate(owner, label, hash, max) {
    const sql = this.ctx.storage.sql;
    if (sql.exec('SELECT COUNT(*) AS n FROM devkeys WHERE owner = ?', owner).toArray()[0].n >= max) return { ok: false, reason: 'limit' };
    sql.exec('INSERT INTO devkeys (hash, owner, label, created, used, day, tokens) VALUES (?, ?, ?, ?, 0, ?, 0)', hash, owner, String(label || 'key').slice(0, 40), Date.now(), dayOf());
    return { ok: true };
  }
  devKeyList(owner) { return this.ctx.storage.sql.exec('SELECT substr(hash, 1, 8) AS id, label, created, used FROM devkeys WHERE owner = ? ORDER BY created', owner).toArray(); }
  devKeyRevoke(owner, id) { return this.ctx.storage.sql.exec("DELETE FROM devkeys WHERE owner = ? AND substr(hash, 1, 8) = ?", owner, String(id || '')).rowsWritten > 0; }
  /** The owner of a developer key (and counts one use), or null. dailyLimit = tokens the key may use today; returns {owner, over} */
  devKeyUse(hash, dailyLimit) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec('SELECT owner, day, tokens FROM devkeys WHERE hash = ?', hash).toArray()[0];
    if (!row) return null;
    const day = dayOf(), tokens = row.day === day ? row.tokens : 0;
    sql.exec('UPDATE devkeys SET used = ?, day = ?, tokens = ? WHERE hash = ?', Date.now(), day, tokens, hash);
    return { owner: row.owner, over: tokens >= dailyLimit };
  }
  devKeyAdd(hash, tokens) { this.ctx.storage.sql.exec('UPDATE devkeys SET tokens = tokens + ? WHERE hash = ?', Math.max(0, Math.floor(tokens) || 0), hash); }

  /** One live code per person: a new one replaces the old. Returns { code, exp }. */
  quickCreate(uid, email, now = Date.now()) {
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM quickcodes WHERE exp < ? OR uid = ?', now, uid);
    let code = '';
    for (let i = 0; i < 20; i++) {
      const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
      code = String(n).padStart(6, '0');
      if (!sql.exec('SELECT 1 FROM quickcodes WHERE code = ?', code).toArray().length) break;
    }
    const exp = now + 120000;
    sql.exec('INSERT INTO quickcodes (code, uid, email, exp) VALUES (?, ?, ?, ?)', code, uid, email, exp);
    return { code, exp };
  }
  /** Trades a code for the account it belongs to (once). Wrong guesses are counted per address and overall so a code can't be brute-forced. */
  quickRedeem(code, ip, now = Date.now()) {
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM quickfails WHERE t < ?', now - 3600000);
    sql.exec('DELETE FROM quickcodes WHERE exp < ?', now);
    const count = (q, ...a) => sql.exec(q, ...a).toArray()[0].n;
    if (count('SELECT COUNT(*) AS n FROM quickfails WHERE ip = ? AND t > ?', ip, now - 600000) >= 8) return { error: 'locked' };
    if (count('SELECT COUNT(*) AS n FROM quickfails WHERE t > ?', now - 3600000) >= 300) return { error: 'locked' };
    const row = /^\d{6}$/.test(code) ? sql.exec('SELECT uid, email FROM quickcodes WHERE code = ? AND exp > ?', code, now).toArray()[0] : null;
    if (!row) { sql.exec('INSERT INTO quickfails (ip, t) VALUES (?, ?)', ip, now); return { error: 'bad' }; }
    sql.exec('DELETE FROM quickcodes WHERE code = ?', code);
    return { uid: row.uid, email: row.email };
  }

  // ---- approve-on-your-phone sign-in ----
  // The new device (signed out) calls approveStart(email) and shows `num`. Every device signed in as that email sees the request in
  // approvePending() with THREE numbers (num + two decoys, never num on its own) and must tap the right one in approveDecide(); a wrong
  // pick, "no", or the 3 minutes running out kills the request. Only the new device, holding `secret`, can collect the result.
  approveStart(email, label, place, ip, now = Date.now()) {
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM approvals WHERE exp < ?', now - 60000);
    const count = (q, ...a) => sql.exec(q, ...a).toArray()[0].n;
    if (count('SELECT COUNT(*) AS n FROM approvals WHERE ip = ? AND created > ?', ip, now - 600000) >= 6) return { error: 'limited' };
    sql.exec("DELETE FROM approvals WHERE email = ? AND ip = ? AND status = 'pending'", email, ip); // asking again replaces your own earlier ask
    if (count("SELECT COUNT(*) AS n FROM approvals WHERE email = ? AND status = 'pending' AND exp > ?", email, now) >= 4) return { error: 'limited' };
    const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
    const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
    const num = 10 + rnd(90);
    const set = new Set([num]);
    while (set.size < 3) set.add(10 + rnd(90));
    const choices = [...set];
    for (let i = choices.length - 1; i > 0; i--) { const j = rnd(i + 1); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    const id = hex(8), secret = hex(16), exp = now + 180000;
    sql.exec('INSERT INTO approvals (id, secret, email, num, choices, label, place, ip, created, exp, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, secret, email, num, JSON.stringify(choices), String(label || '').slice(0, 80), String(place || '').slice(0, 80), ip, now, exp, 'pending');
    return { id, secret, num, exp };
  }
  /** Open requests for a signed-in email, without the right answer. */
  approvePending(email, now = Date.now()) {
    return this.ctx.storage.sql.exec("SELECT id, label, place, created, exp, choices FROM approvals WHERE email = ? AND status = 'pending' AND exp > ? ORDER BY created DESC LIMIT 3", email, now)
      .toArray().map(r => ({ id: r.id, label: r.label, place: r.place, created: r.created, exp: r.exp, choices: JSON.parse(r.choices) }));
  }
  /** yes + the number shown on the new device approves it; anything else ends the request. -> { ok } | { error } */
  approveDecide(email, uid, id, yes, pick, now = Date.now()) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec("SELECT num FROM approvals WHERE id = ? AND email = ? AND status = 'pending' AND exp > ?", String(id || ''), email, now).toArray()[0];
    if (!row) return { error: 'gone' };
    if (!yes) { sql.exec("UPDATE approvals SET status = 'denied' WHERE id = ?", id); return { ok: true, denied: true }; }
    if (Number(pick) !== row.num) { sql.exec("UPDATE approvals SET status = 'denied' WHERE id = ?", id); return { error: 'wrong' }; }
    sql.exec("UPDATE approvals SET status = 'approved', uid = ? WHERE id = ?", uid, id);
    return { ok: true };
  }
  /** What the new device polls: pending | approved (once: -> { uid }) | denied | expired | gone */
  approveStatus(id, secret, now = Date.now()) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec('SELECT secret, status, uid, exp FROM approvals WHERE id = ?', String(id || '')).toArray()[0];
    if (!row || row.secret !== String(secret || '')) return { status: 'gone' };
    if (row.status === 'approved') {
      sql.exec("UPDATE approvals SET status = 'used' WHERE id = ?", id);
      return row.exp > now - 60000 ? { status: 'approved', uid: row.uid } : { status: 'expired' };
    }
    if (row.status === 'denied') return { status: 'denied' };
    if (row.status !== 'pending') return { status: 'gone' };
    return row.exp > now ? { status: 'pending' } : { status: 'expired' };
  }

  shareList(email) { return this.ctx.storage.sql.exec('SELECT id, title, created, updated, views FROM shares WHERE owner = ? ORDER BY updated DESC', email).toArray(); }

  /** 2026-12-17: allowances moved from tokens to neurons. Runs once (flag meta:unit): converts a saved limits config, every person's bonus, the bonus inside
   *  every code and the history, and today's counters. 1,000 tokens = 14.5 neurons (a 70% read / 30% written mix on Gemma); limits still on the old
   *  defaults move to the new defaults, changed numbers are converted. */
  async #toNeurons(c) {
    if (await this.ctx.storage.get('meta:unit')) return c;
    const F = 0.0145, conv = n => Math.max(0, Math.round((Number(n) || 0) * F));
    if (c.limits) {
      const old = { guest: [10000, 150], free: [75000, 1100], plus: [480000, 6000] };
      if (c.limits.free && c.limits.free.tokens === 50000 && c.limits.plus && c.limits.plus.tokens === 240000) { c.limits.free.tokens = 75000; c.limits.plus.tokens = 480000; }
      for (const plan of Object.keys(c.limits)) {
        const l = c.limits[plan];
        if (l && l.tokens != null) { l.neurons = old[plan] && l.tokens === old[plan][0] ? old[plan][1] : conv(l.tokens); delete l.tokens; }
      }
      await this.ctx.storage.put('config', c);
    }
    const fixGrant = g => { if (g && g.bonusTokens != null) { g.bonusNeurons = conv(g.bonusTokens); delete g.bonusTokens; } };
    for (const [k, user] of await this.ctx.storage.list({ prefix: 'user:' })) {
      if (user.bonus) user.bonus = conv(user.bonus);
      for (const h of user.history || []) fixGrant(h.grant);
      await this.ctx.storage.put(k, user);
    }
    for (const [k, rec] of await this.ctx.storage.list({ prefix: 'code:' })) { fixGrant(rec.grant); await this.ctx.storage.put(k, rec); }
    for (const [k, used] of await this.ctx.storage.list({ prefix: 'use:' })) await this.ctx.storage.put(k, Math.round(used * F * 100) / 100);
    await this.ctx.storage.put('meta:unit', 'neurons');
    return c;
  }

  async #config() {
    let c = (await this.ctx.storage.get('config')) || {};
    c = await this.#toNeurons(c);
    return {
      limits: { ...DEFAULT_CONFIG.limits, ...(c.limits || {}) },
      pool: { ...DEFAULT_CONFIG.pool, ...(c.pool || {}) },
      rates: { ...DEFAULT_CONFIG.rates, ...(c.rates || {}) },
      images: { ...DEFAULT_CONFIG.images, ...(c.images || {}) },
      shop: { ...DEFAULT_CONFIG.shop, ...(c.shop || {}) },
      hydro: { ...DEFAULT_CONFIG.hydro, ...(c.hydro || {}) },
      products: Object.keys(c.products || {}).length ? c.products : DEFAULT_CONFIG.products,
    };
  }
  async #user(email) { return (await this.ctx.storage.get('user:' + email)) || { plusUntil: 0, bonus: 0, history: [] }; }

  async #applyGrant(email, grant, label, source, sold) {
    const now = Date.now();
    const user = await this.#user(email);
    if (grant.plusDays === -1) user.plusUntil = -1;
    else if (grant.plusDays > 0 && user.plusUntil !== -1) user.plusUntil = Math.max(now, user.plusUntil || 0) + grant.plusDays * DAY_MS;
    // time that was bought (a product key), kept apart from free time: only this earns an allowance on the paid models
    if (sold && grant.plusDays > 0) user.paidUntil = Math.max(now, user.paidUntil || 0) + grant.plusDays * DAY_MS;
    user.bonus = (user.bonus || 0) + (grant.bonusNeurons || 0);
    if (grant.boostPercent > 0) {
      const live = user.boostUntil > now;
      user.boostPct = live ? Math.max(user.boostPct || 0, grant.boostPercent) : grant.boostPercent;
      user.boostUntil = (live ? user.boostUntil : now) + grant.boostDays * DAY_MS;
    }
    user.history = [{ code: label, at: now, grant, source }, ...(user.history || [])].slice(0, 30);
    await this.ctx.storage.put('user:' + email, user);
    return user;
  }

  // ── epic AI usage ──

  async #rollDay(day) {
    const prev = await this.ctx.storage.get('meta:day');
    if (prev === day) return;
    const old = await this.ctx.storage.list({ prefix: 'use:' });
    const dead = [...old.keys()].filter(k => !k.startsWith('use:' + day + ':'));
    if (dead.length) await this.ctx.storage.delete(dead.slice(0, 120));
    const oldImg = [...(await this.ctx.storage.list({ prefix: 'img:' })).keys()].filter(k => !k.startsWith('img:' + day + ':'));
    if (oldImg.length) await this.ctx.storage.delete(oldImg.slice(0, 120));
    const oldRes = [...(await this.ctx.storage.list({ prefix: 'res:' })).keys()].filter(k => !k.startsWith('res:' + day + ':'));
    if (oldRes.length) await this.ctx.storage.delete(oldRes.slice(0, 120));
    if (prev) await this.ctx.storage.delete(['pool:' + prev, 'imgpool:' + prev, 'imgprem:' + prev]);
    await this.ctx.storage.put('meta:day', day);
  }
  #subject(email, ip) { return email ? 'u:' + email : 'g:' + ip; }

  /** Before a message: may this person use epic AI right now? Nothing is counted yet; record() counts what was really used. */
  async check(email, ip, countMessage = false) {
    const now = Date.now(), day = dayOf(now), cfg = await this.#config();
    await this.#rollDay(day);
    const user = email ? await this.#user(email) : null;
    const plan = email ? planOf(user, now) : 'guest';
    const limit = limitFor(cfg, plan, user, now);
    const used = (await this.ctx.storage.get('use:' + day + ':' + this.#subject(email, ip))) || 0;
    const bonus = user ? user.bonus || 0 : 0;
    const poolUsed = (await this.ctx.storage.get('pool:' + day)) || 0;
    const poolCap = cfg.pool.neurons * (plan === 'plus' ? 1 : (100 - cfg.pool.reservePct) / 100);
    // people who are not signed in also get a small number of messages a day (steps of a phone task are not messages)
    const msgLimit = plan === 'guest' ? (cfg.limits.guest && cfg.limits.guest.messages != null ? cfg.limits.guest.messages : 5) : 0;
    const msgKey = 'msgs:' + day + ':' + this.#subject(email, ip);
    const msgUsed = plan === 'guest' ? ((await this.ctx.storage.get(msgKey)) || 0) : 0;
    let reason = '';
    if (poolUsed >= poolCap) reason = 'pool';
    else if (plan === 'guest' && countMessage && msgLimit > 0 && msgUsed >= msgLimit) reason = 'messages';
    else if (used >= limit && bonus <= 0) reason = 'person';
    if (!reason && plan === 'guest' && countMessage) await this.ctx.storage.put(msgKey, msgUsed + 1);
    if (reason) {
      const stat = (await this.ctx.storage.get('stat:' + day)) || {};
      stat.denied = (stat.denied || 0) + 1;
      await this.ctx.storage.put('stat:' + day, stat);
    }
    return { ok: !reason, reason, plan, unit: 'neurons', used: Math.round(used * 10) / 10, limit, bonus, messageLimit: msgLimit, resetsAt: nextMidnight(now), plusUntil: user ? userView(user, now).plusUntil : 0 };
  }

  /** After a message: count what it really cost, in neurons (the model's own price for the tokens read and written), against the person's daily allowance
   *  (then their bonus neurons) and the shared pool. A model paid for in dollars costs 0 neurons here; its tokens still show up in the day's stats. */
  async record(email, ip, inTokens, outTokens, modelRates) {
    const now = Date.now(), day = dayOf(now), cfg = await this.#config();
    inTokens = clampInt(inTokens, 0, 5_000_000); outTokens = clampInt(outTokens, 0, 5_000_000);
    if (!(inTokens + outTokens)) return;
    await this.#rollDay(day);
    const rt = modelRates && modelRates.inPerM > 0 && modelRates.outPerM > 0 ? modelRates : cfg.rates;
    const neurons = modelRates && modelRates.noPool ? 0 : inTokens * rt.inPerM / 1e6 + outTokens * rt.outPerM / 1e6;
    const user = email ? await this.#user(email) : null;
    const plan = email ? planOf(user, now) : 'guest';
    const limit = limitFor(cfg, plan, user, now);
    const key = 'use:' + day + ':' + this.#subject(email, ip);
    if (neurons > 0) {
      const used = (await this.ctx.storage.get(key)) || 0;
      const room = Math.max(0, limit - used), fromDaily = Math.min(neurons, room);
      // landing exactly on the limit must read as "used up" (adding floating point leftovers could leave it a hair short)
      await this.ctx.storage.put(key, neurons >= room ? Math.max(used, limit) : used + fromDaily);
      if (user && neurons > fromDaily) { user.bonus = Math.max(0, (user.bonus || 0) - (neurons - fromDaily)); await this.ctx.storage.put('user:' + email, user); }
      await this.ctx.storage.put('pool:' + day, ((await this.ctx.storage.get('pool:' + day)) || 0) + neurons);
    }
    const stat = (await this.ctx.storage.get('stat:' + day)) || {};
    const who = email ? 'signedIn' : 'guests';
    stat.requests = (stat.requests || 0) + 1;
    stat[who] = (stat[who] || 0) + 1;
    stat.tokensIn = (stat.tokensIn || 0) + inTokens; stat.tokensOut = (stat.tokensOut || 0) + outTokens; stat.neurons = (stat.neurons || 0) + neurons;
    await this.ctx.storage.put('stat:' + day, stat);
  }

  /** Deep research: counts one run for today (the plan step) unless the person has used all `max` of them. */
  async researchRun(who, max) {
    const now = Date.now(), day = dayOf(now);
    await this.#rollDay(day);
    const key = 'res:' + day + ':' + String(who || '').toLowerCase();
    const n = (await this.ctx.storage.get(key)) || 0;
    if (max > 0 && n >= max) return { ok: false, used: n, limit: max, resetsAt: nextMidnight(now) };
    await this.ctx.storage.put(key, n + 1);
    return { ok: true, used: n + 1, limit: max, resetsAt: nextMidnight(now) };
  }

  // ── pictures ──
  // A picture is reserved BEFORE it is made (so two at once can't both slip under the limit) and released again if making it fails.

  /** May this person make a picture now? wantBest asks for the Nano Banana one (oeper+ only). Returns what was reserved, or why not. */
  async imageReserve(email, wantBest, owner, neurons) {
    if (!email) return { ok: false, reason: 'signin' };
    const now = Date.now(), day = dayOf(now), cfg = await this.#config(), im = cfg.images;
    await this.#rollDay(day);
    const user = await this.#user(email);
    const plan = owner ? 'plus' : planOf(user, now);
    const max = plan === 'plus' ? im.plus : im.free;
    const key = 'img:' + day + ':' + email;
    const mine = (await this.ctx.storage.get(key)) || { n: 0, best: 0 };
    const base = { plan, limit: max, used: mine.n, bestLimit: plan === 'plus' ? im.plusPremium : 0, bestUsed: mine.best, resetsAt: nextMidnight(now) };
    if (!owner && mine.n >= max) return { ok: false, reason: 'limit', ...base };
    // best (Nano Banana): oeper+ only, a few per person, and a cap for everyone together; costs money, not neurons
    const premKey = 'imgprem:' + day;
    const premUsed = (await this.ctx.storage.get(premKey)) || 0;
    const best = !!wantBest && plan === 'plus' && im.premiumGlobal > 0 && (owner || mine.best < im.plusPremium) && premUsed < im.premiumGlobal;
    let spent = 0;
    if (best) await this.ctx.storage.put(premKey, premUsed + 1);
    else {
      const used = (await this.ctx.storage.get('imgpool:' + day)) || 0;
      const cap = im.budget * (plan === 'plus' ? 1 : (100 - cfg.pool.reservePct) / 100);
      const poolUsed = (await this.ctx.storage.get('pool:' + day)) || 0;
      // never take the chat's own allowance dry: stop when the whole pool is used
      if (used + neurons > cap || poolUsed + neurons > cfg.pool.neurons) return { ok: false, reason: 'busy', ...base };
      spent = neurons;
      await this.ctx.storage.put({ ['imgpool:' + day]: used + neurons, ['pool:' + day]: poolUsed + neurons });
    }
    mine.n++; if (best) mine.best++;
    await this.ctx.storage.put(key, mine);
    const stat = (await this.ctx.storage.get('stat:' + day)) || {};
    stat.images = (stat.images || 0) + 1; if (best) stat.bestImages = (stat.bestImages || 0) + 1; stat.neurons = (stat.neurons || 0) + spent;
    await this.ctx.storage.put('stat:' + day, stat);
    return { ok: true, best, spent, wantedBest: !!wantBest, ...base, used: mine.n, bestUsed: mine.best };
  }
  /** Gives back what imageReserve took, when the picture could not be made. */
  async imageRelease(email, r) {
    const day = dayOf();
    const key = 'img:' + day + ':' + email;
    const mine = await this.ctx.storage.get(key);
    if (mine) { mine.n = Math.max(0, mine.n - 1); if (r.best) mine.best = Math.max(0, mine.best - 1); await this.ctx.storage.put(key, mine); }
    if (r.best) await this.ctx.storage.put('imgprem:' + day, Math.max(0, ((await this.ctx.storage.get('imgprem:' + day)) || 0) - 1));
    else if (r.spent) await this.ctx.storage.put({
      ['imgpool:' + day]: Math.max(0, ((await this.ctx.storage.get('imgpool:' + day)) || 0) - r.spent),
      ['pool:' + day]: Math.max(0, ((await this.ctx.storage.get('pool:' + day)) || 0) - r.spent),
    });
    const stat = (await this.ctx.storage.get('stat:' + day)) || {};
    stat.images = Math.max(0, (stat.images || 0) - 1); if (r.best) stat.bestImages = Math.max(0, (stat.bestImages || 0) - 1); stat.neurons = Math.max(0, (stat.neurons || 0) - (r.spent || 0));
    await this.ctx.storage.put('stat:' + day, stat);
  }

  async me(email, ip) {
    const now = Date.now(), day = dayOf(now), cfg = await this.#config();
    const user = email ? await this.#user(email) : null;
    const plan = email ? planOf(user, now) : 'guest';
    const used = (await this.ctx.storage.get('use:' + day + ':' + this.#subject(email, ip))) || 0;
    const v = user ? userView(user, now) : { plusUntil: 0, bonus: 0 };
    const poolUsed = (await this.ctx.storage.get('pool:' + day)) || 0;
    const msgLimit = plan === 'guest' ? (cfg.limits.guest && cfg.limits.guest.messages != null ? cfg.limits.guest.messages : 5) : 0;
    const msgUsed = plan === 'guest' ? ((await this.ctx.storage.get('msgs:' + day + ':' + this.#subject(email, ip))) || 0) : 0;
    const im = cfg.images, mine = email ? (await this.ctx.storage.get('img:' + day + ':' + email)) || { n: 0, best: 0 } : { n: 0, best: 0 };
    return {
      images: { used: mine.n, limit: plan === 'plus' ? im.plus : plan === 'guest' ? 0 : im.free, bestUsed: mine.best, bestLimit: plan === 'plus' && im.premiumGlobal > 0 ? im.plusPremium : 0 },
      shop: cfg.shop,
      unit: 'neurons',
      plans: { free: { neurons: (cfg.limits.free || {}).neurons || 0, images: im.free }, plus: { neurons: (cfg.limits.plus || {}).neurons || 0, images: im.plus, best: im.premiumGlobal > 0 ? im.plusPremium : 0 } },
      messageLimit: msgLimit, messagesUsed: msgUsed,
      plan, used: Math.round(used * 10) / 10, limit: limitFor(cfg, plan, user, now), bonus: v.bonus,
      boostPercent: user && user.boostUntil > now ? user.boostPct || 0 : 0, boostUntil: user && user.boostUntil > now ? user.boostUntil : 0, plusUntil: v.plusUntil, marker: v.marker || 0, resetsAt: nextMidnight(now), signedIn: !!email,
      poolPct: cfg.pool.neurons ? Math.min(100, Math.round(poolUsed / cfg.pool.neurons * 100)) : 100, history: user ? (user.history || []).slice(0, 10) : [],
    };
  }

  // ── models that cost real money ──
  // Money is reserved BEFORE a call and corrected after it, so calls running at the same time can't both slip under the cap, and a call that never
  // reports back stays charged.

  async #hydro(email, owner) {
    const now = Date.now(), cfg = await this.#config(), h = cfg.hydro;
    if (!email) return null;
    if (!owner) {
      const user = await this.#user(email);
      if (!h.members || !(user.paidUntil > now) || planOf(user, now) !== 'plus') return null;
    }
    const key = owner ? 'hydro:owners' : 'hydro:u:' + email;
    let row = await this.ctx.storage.get(key);
    if (!row || now >= row.start + h.days * DAY_MS) row = { start: now, spent: 0 };
    return { key, row, cap: owner ? h.ownerUsd : h.memberUsd };
  }
  /** May this person see the paid models at all? */
  async hydroAllowed(email, owner) { return !!(await this.#hydro(email, owner)); }
  async hydroReserve(email, owner, usd) {
    const s = await this.#hydro(email, owner);
    if (!s || !(usd >= 0)) return { ok: false };
    if (s.row.spent + usd > s.cap) return { ok: false, spent: s.row.spent, cap: s.cap };
    s.row.spent += usd;
    await this.ctx.storage.put(s.key, s.row);
    return { ok: true, key: s.key, spent: s.row.spent, cap: s.cap };
  }
  /** Replaces what was reserved by what the call really cost. */
  async hydroSettle(key, reserved, actual) {
    const row = await this.ctx.storage.get(key);
    if (!row || !(actual >= 0)) return;
    row.spent = Math.max(0, row.spent - reserved + actual);
    await this.ctx.storage.put(key, row);
    const day = dayOf(), stat = (await this.ctx.storage.get('stat:' + day)) || {};
    stat.hydroUsd = (stat.hydroUsd || 0) + actual;
    await this.ctx.storage.put('stat:' + day, stat);
  }

  // ── redeeming ──

  /** [phoneOk]: the person has a verified phone (or is an owner); a code that gives oeper+ is refused without it. */
  async redeem(email, rawCode, source, ip, phoneOk) {
    const now = Date.now(), day = dayOf(now);
    const failKeys = ['fail:' + day + ':u:' + email, 'fail:' + day + ':g:' + ip];
    const fails = await Promise.all(failKeys.map(k => this.ctx.storage.get(k)));
    if ((fails[0] || 0) >= MAX_FAILS_PER_DAY || (fails[1] || 0) >= MAX_FAILS_PER_IP) return { ok: false, reason: 'locked', error: 'Too many wrong codes today. Try again tomorrow.' };
    const bad = async (reason, error) => {
      if (reason === 'invalid') await Promise.all(failKeys.map((k, i) => this.ctx.storage.put(k, (fails[i] || 0) + 1)));
      return { ok: false, reason, error };
    };
    const code = normalizeCode(rawCode);
    if (!code || code.length > 40) return bad('invalid', "That doesn't look like a code.");
    let rec = await this.ctx.storage.get('code:' + code);
    if (!rec && SEED_PROMOS[code]) {
      const seed = SEED_PROMOS[code];
      rec = { code, kind: 'promo', scope: 'epicai', grant: cleanGrant(seed.grant), maxUses: 0, uses: 0, startsAt: 0, expiresAt: seed.expiresAt, disabled: false, note: seed.note, createdAt: now, createdBy: 'system' };
      await this.ctx.storage.put('code:' + code, rec);
    }
    if (!rec) return bad('invalid', "That code isn't valid. Check it and try again.");
    if (rec.disabled) return bad('inactive', 'That code is no longer active.');
    if (rec.startsAt && rec.startsAt > now) return bad('inactive', "That code isn't active yet.");
    if (rec.expiresAt && rec.expiresAt < now) return bad('expired', 'That code has expired.');
    if (source === 'app' && rec.scope === 'site') return bad('wrong_place', "That's an oeper.dev code. Redeem it at oeper.dev/redeem instead of in the app.");
    if (rec.maxUses > 0 && rec.uses >= rec.maxUses) return bad('used_up', rec.kind === 'key' ? 'That key has already been used.' : 'That code has been used up.');
    if (await this.ctx.storage.get('redeem:' + email + ':' + code)) return bad('already', "You've already used that code.");
    if (rec.grant.plusDays !== 0 && !phoneOk) return { ok: false, reason: 'phone', error: 'Verify your phone number to get oeper+.' };
    const user = await this.#applyGrant(email, rec.grant, rec.kind === 'key' ? rec.code.slice(0, -4) + '••••' : rec.code, source, rec.kind === 'key');
    rec.uses++;
    await this.ctx.storage.put({ ['code:' + code]: rec, ['redeem:' + email + ':' + code]: now });
    return { ok: true, kind: rec.kind, grant: rec.grant, summary: describeGrant(rec.grant), ...userView(user, now) };
  }

  /** Remembers which oeper+ time was last published to the person's public profile (users/{email}.plusUntil), so it is only written when it changes. */
  async setMarker(email, value) { const user = await this.#user(email); user.marker = value; await this.ctx.storage.put('user:' + email, user); }

  // ── owner tools ──

  async adminListCodes() {
    const all = await this.ctx.storage.list({ prefix: 'code:' });
    return [...all.values()].sort((a, b) => b.createdAt - a.createdAt);
  }
  async adminGetConfig() { return this.#config(); }
  async adminSetConfig(patch) {
    const cfg = await this.#config();
    if (patch.limits) for (const plan of ['guest', 'free', 'plus']) if (patch.limits[plan]) cfg.limits[plan] = { neurons: clampInt(patch.limits[plan].neurons, 0, 1_000_000_000), ...(plan === 'guest' ? { messages: clampInt(patch.limits[plan].messages, 0, 100_000) } : {}) };
    if (patch.pool) cfg.pool = { neurons: clampInt(patch.pool.neurons, 0, 100_000_000), reservePct: clampInt(patch.pool.reservePct, 0, 100) };
    if (patch.images) {
      const p = patch.images, im = cfg.images;
      cfg.images = {
        free: clampInt(p.free ?? im.free, 0, 1000), plus: clampInt(p.plus ?? im.plus, 0, 1000), plusPremium: clampInt(p.plusPremium ?? im.plusPremium, 0, 1000),
        budget: clampInt(p.budget ?? im.budget, 0, 1_000_000), premiumGlobal: clampInt(p.premiumGlobal ?? im.premiumGlobal, 0, 100_000),
      };
    }
    if (patch.shop) {
      const out = {};
      for (const k of ['month', 'year']) { const o = patch.shop[k] || cfg.shop[k]; out[k] = { days: clampInt(o.days, 1, 3650), priceMYR: Math.max(0, Math.min(100000, Math.round(Number(o.priceMYR) * 100) / 100 || 0)) }; }
      cfg.shop = out;
    }
    if (patch.rates) cfg.rates = { inPerM: clampInt(patch.rates.inPerM, 1, 10_000_000), outPerM: clampInt(patch.rates.outPerM, 1, 10_000_000) };
    if (patch.products) {
      const products = {};
      for (const [id, p] of Object.entries(patch.products)) {
        const prefix = String((p && p.prefix) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        if (/^[a-z0-9_-]{2,20}$/.test(id) && prefix.length >= 2) products[id] = { name: String(p.name || id).slice(0, 40), prefix };
      }
      if (Object.keys(products).length) {
        const prefixes = Object.values(products).map(p => p.prefix);
        if (new Set(prefixes).size !== prefixes.length) throw new Error('Two products share a prefix.');
        cfg.products = products;
      }
    }
    await this.ctx.storage.put('config', cfg);
    return cfg;
  }

  async adminCreatePromo(spec, by) {
    const cfg = await this.#config();
    const code = normalizeCode(spec.code);
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) throw new Error('A promo code is 3 to 32 letters, numbers, - or _.');
    if (looksLikeKey(code, cfg)) throw new Error('That looks like a product key. Promo codes must not use a product prefix.');
    if (await this.ctx.storage.get('code:' + code)) throw new Error('That code already exists.');
    const grant = cleanGrant(spec.grant);
    if (grantEmpty(grant)) throw new Error('Give it something: Plus days, bonus neurons, or a boost.');
    const rec = {
      code, kind: 'promo', scope: spec.scope === 'site' ? 'site' : 'epicai', grant, maxUses: clampInt(spec.maxUses, 0, 10_000_000), uses: 0,
      startsAt: spec.startsAt ? Number(spec.startsAt) : 0, expiresAt: spec.expiresAt ? Number(spec.expiresAt) : 0,
      disabled: false, note: String(spec.note || '').slice(0, 200), createdAt: Date.now(), createdBy: by,
    };
    await this.ctx.storage.put('code:' + code, rec);
    return rec;
  }

  async adminCreateKeys(spec, by) {
    const cfg = await this.#config();
    const product = cfg.products[spec.product];
    if (!product) throw new Error('Unknown product.');
    const count = clampInt(spec.count, 1, 200);
    const grant = cleanGrant(spec.grant);
    if (grantEmpty(grant)) throw new Error('Give the key something: oeper+ days, bonus neurons or a boost.');
    const keys = [], now = Date.now();
    while (keys.length < count) {
      const code = randomKey(product.prefix);
      if (await this.ctx.storage.get('code:' + code)) continue;
      const rec = {
        code, kind: 'key', product: spec.product, scope: spec.scope === 'site' ? 'site' : 'epicai', grant, maxUses: spec.maxUses === 0 ? 0 : clampInt(spec.maxUses || 1, 1, 10_000_000), uses: 0,
        startsAt: 0, expiresAt: spec.expiresAt ? Number(spec.expiresAt) : 0, disabled: false, note: String(spec.note || '').slice(0, 200), createdAt: now, createdBy: by,
      };
      await this.ctx.storage.put('code:' + code, rec);
      keys.push(code);
    }
    return keys;
  }

  async adminUpdateCode(rawCode, patch) {
    const code = normalizeCode(rawCode), rec = await this.ctx.storage.get('code:' + code);
    if (!rec) throw new Error('No such code.');
    if ('disabled' in patch) rec.disabled = !!patch.disabled;
    if ('maxUses' in patch) rec.maxUses = clampInt(patch.maxUses, 0, 10_000_000);
    if ('expiresAt' in patch) rec.expiresAt = patch.expiresAt ? Number(patch.expiresAt) : 0;
    if ('note' in patch) rec.note = String(patch.note || '').slice(0, 200);
    if ('scope' in patch) rec.scope = patch.scope === 'site' ? 'site' : 'epicai';
    if (patch.grant) { const g = cleanGrant(patch.grant); if (!grantEmpty(g)) rec.grant = g; }
    await this.ctx.storage.put('code:' + code, rec);
    return rec;
  }
  async adminDeleteCode(rawCode) { return this.ctx.storage.delete('code:' + normalizeCode(rawCode)); }

  async adminUser(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email) throw new Error('Give an email.');
    const user = await this.#user(email), now = Date.now();
    const used = (await this.ctx.storage.get('use:' + dayOf(now) + ':u:' + email)) || 0;
    return { email, ...userView(user, now), usedToday: Math.round(used * 10) / 10, history: user.history || [] };
  }
  async adminGrantUser(rawEmail, grantIn, by) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email.includes('@')) throw new Error('Give an email.');
    const grant = cleanGrant(grantIn);
    if (grantEmpty(grant)) throw new Error('Give it something: oeper+ days, bonus neurons or a boost.');
    const user = await this.#applyGrant(email, grant, 'by ' + by, 'admin');
    return { email, ...userView(user) };
  }
  async adminRevokePlus(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    const user = await this.#user(email);
    user.plusUntil = 0;
    user.paidUntil = 0;
    await this.ctx.storage.put('user:' + email, user);
    return { email, ...userView(user) };
  }
  /** An owner can choose to be counted like a normal member (real plan limits) instead of unlimited. */
  async ownerNormal(email) { return !!(await this.ctx.storage.get('ownernormal:' + String(email || '').toLowerCase())); }
  async setOwnerNormal(email, on) { const k = 'ownernormal:' + String(email || '').toLowerCase(); if (on) await this.ctx.storage.put(k, true); else await this.ctx.storage.delete(k); return !!on; }
  /** Sets a person's bonus neurons (and any usage boost) back to nothing; plan and daily allowance are untouched. */
  async adminClearBonus(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    const user = await this.#user(email);
    user.bonus = 0; user.boostPct = 0; user.boostUntil = 0;
    user.history = [{ code: 'bonus reset', at: Date.now(), grant: { plusDays: 0, bonusNeurons: 0, boostPercent: 0, boostDays: 0 }, source: 'admin' }, ...(user.history || [])].slice(0, 30);
    await this.ctx.storage.put('user:' + email, user);
    return { email, ...userView(user) };
  }
  // ── feedback and bug reports (from the epic AI app and the website) ──
  // Kept here so nothing is lost even when no Discord webhook is set; the owners read them on promo-admin.html. Newest 500 are kept.

  /** Stores one report. At most 5 per hour per person (guests: per network address). Returns {ok, id} or {ok:false, reason}. */
  async addFeedback(entry, ip) {
    const now = Date.now();
    const subject = entry.email ? 'u:' + entry.email : 'g:' + ip;
    const rk = 'fbrate:' + subject;
    const r = (await this.ctx.storage.get(rk)) || { at: now, n: 0 };
    if (now - r.at > 3600_000) { r.at = now; r.n = 0; }
    if (r.n >= 5) return { ok: false, reason: 'rate' };
    r.n++;
    await this.ctx.storage.put(rk, r);
    // forget old rate counters so the address/email of someone who wrote once isn't kept
    const stale = [...(await this.ctx.storage.list({ prefix: 'fbrate:' })).entries()].filter(([, v]) => now - v.at > 3600_000).map(([k]) => k);
    if (stale.length) await this.ctx.storage.delete(stale.slice(0, 120));
    const id = 'fb:' + String(now).padStart(14, '0') + '-' + crypto.randomUUID().slice(0, 4);
    await this.ctx.storage.put(id, { id, at: now, status: 'new', ...entry });
    const all = [...(await this.ctx.storage.list({ prefix: 'fb:' })).keys()];
    if (all.length > 500) await this.ctx.storage.delete(all.slice(0, all.length - 500).slice(0, 120));
    return { ok: true, id };
  }
  async adminFeedback() { return [...(await this.ctx.storage.list({ prefix: 'fb:', reverse: true, limit: 200 })).values()]; }
  async adminFeedbackUpdate(id, patch) {
    if (!String(id).startsWith('fb:')) throw new Error('Not a feedback id');
    const f = await this.ctx.storage.get(id);
    if (!f) throw new Error('No such report');
    if (patch && ['new', 'seen', 'done'].includes(patch.status)) f.status = patch.status;
    await this.ctx.storage.put(id, f);
    return f;
  }
  async adminFeedbackDelete(id) { if (String(id).startsWith('fb:')) await this.ctx.storage.delete(id); }

  async adminStats() {
    const day = dayOf();
    const codes = [...(await this.ctx.storage.list({ prefix: 'code:' })).values()];
    return {
      day, today: { requests: 0, signedIn: 0, guests: 0, denied: 0, tokensIn: 0, tokensOut: 0, neurons: 0, images: 0, bestImages: 0, ...((await this.ctx.storage.get('stat:' + day)) || {}) },
      pool: (await this.#config()).pool,
      codes: codes.length, keys: codes.filter(c => c.kind === 'key').length, redemptions: codes.reduce((n, c) => n + c.uses, 0),
    };
  }
}
