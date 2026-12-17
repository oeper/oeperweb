// The daily allowance is counted in neurons (ledger.js). Run: node test/neurons.test.mjs
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';

const tmp = new URL('../src/.ledger.neurons.tmp.mjs', import.meta.url);
writeFileSync(tmp, readFileSync(new URL('../src/ledger.js', import.meta.url), 'utf8')
  .replace(/import \{ DurableObject \} from 'cloudflare:workers';/, 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }'));
let Ledger;
try { ({ Ledger } = await import(tmp.href)); } finally { rmSync(tmp); }

const fresh = async seed => {
  const map = new Map(Object.entries(seed || {}));
  const storage = {
    get: async k => structuredClone(map.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) map.set(a, structuredClone(b)); else map.set(k, structuredClone(v)); },
    delete: async k => { for (const x of [].concat(k)) map.delete(x); },
    list: async ({ prefix }) => new Map([...map].filter(([k]) => k.startsWith(prefix))),
    sql: { exec: () => ({ toArray: () => [], rowsWritten: 0 }) },
  };
  let ready;
  const led = new Ledger({ storage, blockConcurrencyWhile: f => (ready = f()) }, {});
  await ready;                       // the real runtime holds every request until this has finished
  return { map, led };
};
const GEMMA = { inPerM: 9091, outPerM: 27273 };

// 1. nothing saved: the new defaults, and a turn is charged by what it costs (reading is a third of writing)
{
  const { led } = await fresh();
  const c0 = await led.check('a@x', 'ip');
  assert.equal(c0.unit, 'neurons'); assert.equal(c0.limit, 1100); assert.equal(c0.used, 0);
  await led.record('a@x', 'ip', 3000, 500, GEMMA);              // 27.273 + 13.637 = 40.91
  const m = await led.me('a@x', 'ip');
  assert.equal(m.used, 40.9);
  assert.equal(m.plans.free.neurons, 1100); assert.equal(m.plans.plus.neurons, 6000);
  // 3,500 tokens read only costs less than 3,500 written
  await led.record('b@x', 'ip', 3500, 0, GEMMA); await led.record('c@x', 'ip', 0, 3500, GEMMA);
  assert.ok((await led.me('b@x', 'ip')).used < (await led.me('c@x', 'ip')).used / 2);
  // a dearer model costs more per token
  await led.record('d@x', 'ip', 1000, 1000, { inPerM: 40909, outPerM: 290909 });
  assert.ok((await led.me('d@x', 'ip')).used > 300);
}

// 2. a model paid in dollars takes no neurons, but still shows in the day's stats
{
  const { led } = await fresh();
  await led.record('a@x', 'ip', 9000, 800, { inPerM: 0, outPerM: 0, noPool: true });
  assert.equal((await led.me('a@x', 'ip')).used, 0);
  const st = await led.adminStats();
  assert.equal(st.today.requests, 1); assert.equal(st.today.tokensIn, 9000); assert.equal(st.today.neurons, 0);
}

// 3. running out: the allowance, then bonus neurons, then 'person'
{
  const { led } = await fresh({ config: { limits: { guest: { neurons: 150, messages: 5 }, free: { neurons: 50 }, plus: { neurons: 6000 } } } });
  await led.adminGrantUser('a@x', { bonusNeurons: 30 }, 'owner');
  await led.record('a@x', 'ip', 3000, 500, GEMMA);             // 40.9 of 50, nothing from the bonus
  let c = await led.check('a@x', 'ip'); assert.equal(c.ok, true); assert.equal(c.bonus, 30);
  await led.record('a@x', 'ip', 3000, 500, GEMMA);             // 9.1 more fit; 31.8 spill past the allowance and empty the bonus
  c = await led.check('a@x', 'ip'); assert.equal(c.ok, false); assert.equal(c.reason, 'person'); assert.equal(c.used, 50); assert.equal(c.bonus, 0);
}

// 4. migration from tokens: untouched defaults become the new defaults, changed numbers are converted, bonus + codes + history + today's counters follow
{
  const day = new Date().toISOString().slice(0, 10);
  const { map, led } = await fresh({
    config: { limits: { guest: { tokens: 10000, messages: 7 }, free: { tokens: 75000 }, plus: { tokens: 200000 } } },
    'user:a@x': { plusUntil: 0, bonus: 100000, history: [{ code: 'X', at: 1, grant: { plusDays: 0, bonusTokens: 50000, boostPercent: 0, boostDays: 0 } }] },
    'code:PROMO': { code: 'PROMO', kind: 'promo', scope: 'epicai', grant: { plusDays: 0, bonusTokens: 20000, boostPercent: 0, boostDays: 0 }, maxUses: 0, uses: 0 },
    ['use:' + day + ':u:a@x']: 40000,
  });
  const m = await led.me('a@x', 'ip');
  assert.equal(m.plans.free.neurons, 1100);                      // untouched default
  assert.equal(m.plans.plus.neurons, Math.round(200000 * 0.0145)); // changed: converted
  assert.equal(m.messageLimit, 0);                               // (signed in: no message cap) and the saved guest messages survive:
  assert.equal((map.get('config').limits.guest.messages), 7);
  assert.equal(map.get('config').limits.guest.neurons, 150);
  assert.equal(m.bonus, 1450);                                   // 100,000 tokens
  assert.equal(map.get('user:a@x').history[0].grant.bonusNeurons, 725);
  assert.equal('bonusTokens' in map.get('user:a@x').history[0].grant, false);
  assert.equal(map.get('code:PROMO').grant.bonusNeurons, 290);
  assert.equal(m.used, 580);                                     // 40,000 tokens used today
  assert.equal(map.get('meta:unit'), 'neurons');
  // it only runs once
  map.get('config').limits.free.neurons = 5; await led.me('a@x', 'ip');
  assert.equal(map.get('config').limits.free.neurons, 5);
}

console.log('neurons ok');
