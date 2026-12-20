// Approve-on-your-phone sign-in (ledger.js approve*). Run: node test/approve.test.mjs  (needs Node 22+ for node:sqlite)
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

const tmp = new URL('../src/.ledger.approve.tmp.mjs', import.meta.url);
writeFileSync(tmp, readFileSync(new URL('../src/ledger.js', import.meta.url), 'utf8')
  .replace(/import \{ DurableObject \} from 'cloudflare:workers';/, 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }'));
let Ledger;
try { ({ Ledger } = await import(tmp.href)); } finally { rmSync(tmp); }

const fresh = async () => {
  const db = new DatabaseSync(':memory:');
  const map = new Map();
  const storage = {
    get: async k => structuredClone(map.get(k)),
    put: async (k, v) => { map.set(k, structuredClone(v)); },
    delete: async () => {},
    list: async () => new Map(),
    sql: { exec: (q, ...a) => { const st = db.prepare(q); const rows = /^\s*(SELECT|PRAGMA)/i.test(q) ? st.all(...a) : (st.run(...a), []); return { toArray: () => rows, rowsWritten: 0 }; } },
  };
  let ready;
  const led = new Ledger({ storage, blockConcurrencyWhile: f => (ready = f()) }, {});
  await ready;
  return led;
};
const now = 1_000_000;

// 1. a request shows three numbers to the signed-in side, never the answer on its own, and the right pick approves it once
{
  const L = await fresh();
  const s = L.approveStart('a@x.com', 'Chrome on Windows', 'Kuala Lumpur, MY', '1.1.1.1', now);
  assert.ok(s.id && s.secret && s.num >= 10 && s.num <= 99);
  assert.deepEqual(L.approveStatus(s.id, s.secret, now + 1000), { status: 'pending' });
  assert.deepEqual(L.approveStatus(s.id, 'wrong', now + 1000), { status: 'gone' });
  assert.equal(L.approvePending('b@x.com', now + 1000).length, 0);       // someone else's account sees nothing
  const p = L.approvePending('a@x.com', now + 1000);
  assert.equal(p.length, 1); assert.equal(p[0].choices.length, 3); assert.ok(p[0].choices.includes(s.num));
  assert.equal(new Set(p[0].choices).size, 3); assert.equal(p[0].num, undefined);
  assert.deepEqual(L.approveDecide('a@x.com', 'uid-1', s.id, true, s.num, now + 2000), { ok: true });
  assert.deepEqual(L.approveStatus(s.id, s.secret, now + 3000), { status: 'approved', uid: 'uid-1' });
  assert.deepEqual(L.approveStatus(s.id, s.secret, now + 4000), { status: 'gone' }); // collected once
}
// 2. a wrong number, or "no", ends the request; another account cannot answer it; it expires after 3 minutes
{
  const L = await fresh();
  const a = L.approveStart('a@x.com', '', '', '2.2.2.2', now);
  const wrong = L.approvePending('a@x.com', now)[0].choices.find(n => n !== a.num);
  assert.deepEqual(L.approveDecide('a@x.com', 'u', a.id, true, wrong, now), { error: 'wrong' });
  assert.deepEqual(L.approveStatus(a.id, a.secret, now), { status: 'denied' });
  const b = L.approveStart('a@x.com', '', '', '3.3.3.3', now);
  assert.deepEqual(L.approveDecide('b@x.com', 'u2', b.id, true, b.num, now), { error: 'gone' });
  assert.deepEqual(L.approveDecide('a@x.com', 'u', b.id, false, 0, now), { ok: true, denied: true });
  assert.deepEqual(L.approveStatus(b.id, b.secret, now), { status: 'denied' });
  const c = L.approveStart('a@x.com', '', '', '4.4.4.4', now);
  assert.deepEqual(L.approveStatus(c.id, c.secret, now + 181000), { status: 'expired' });
  assert.deepEqual(L.approveDecide('a@x.com', 'u', c.id, true, c.num, now + 181000), { error: 'gone' });
}
// 3. limits: 6 asks per address in 10 minutes, 4 open asks per account; asking again from the same address replaces the old ask
{
  const L = await fresh();
  const x = L.approveStart('a@x.com', '', '', '5.5.5.5', now), y = L.approveStart('a@x.com', '', '', '5.5.5.5', now + 1);
  assert.deepEqual(L.approveStatus(x.id, x.secret, now + 2), { status: 'gone' });   // replaced
  assert.equal(L.approvePending('a@x.com', now + 2).length, 1);
  for (let i = 0; i < 3; i++) L.approveStart('a@x.com', '', '', '6.6.6.' + i, now + 3);
  assert.deepEqual(L.approveStart('a@x.com', '', '', '7.7.7.7', now + 4), { error: 'limited' }); // 4 already open
  const M = await fresh();
  for (let i = 0; i < 6; i++) M.approveStart('m' + i + '@x.com', '', '', '8.8.8.8', now + i);
  assert.deepEqual(M.approveStart('z@x.com', '', '', '8.8.8.8', now + 10), { error: 'limited' });
  assert.ok(M.approveStart('z@x.com', '', '', '9.9.9.9', now + 10).id);               // another address is fine
  assert.ok(M.approveStart('z2@x.com', '', '', '8.8.8.8', now + 700000).id);           // and the first one after 10 minutes
}
console.log('approve.test.mjs ok');
