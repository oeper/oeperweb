// The dollar caps on paid models (ledger.js). Run: node test/hydro.test.mjs
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pickModel, modelList, MODELS } from '../src/models.js';

const tmp = new URL('../src/.ledger.test.tmp.mjs', import.meta.url);
writeFileSync(tmp, readFileSync(new URL('../src/ledger.js', import.meta.url), 'utf8')
  .replace(/import \{ DurableObject \} from 'cloudflare:workers';/, 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }'));
let Ledger;
try { ({ Ledger } = await import(tmp.href)); } finally { rmSync(tmp); }

const map = new Map();
const storage = {
  get: async k => structuredClone(map.get(k)),
  put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) map.set(a, structuredClone(b)); else map.set(k, structuredClone(v)); },
  delete: async k => { for (const x of [].concat(k)) map.delete(x); },
  list: async ({ prefix }) => new Map([...map].filter(([k]) => k.startsWith(prefix))),
  sql: { exec: () => ({ toArray: () => [], rowsWritten: 0 }) },
};
const led = new Ledger({ storage, blockConcurrencyWhile: f => f() }, {});
const code = (name, kind, days) => map.set('code:' + name, { code: name, kind, scope: 'epicai', grant: { plusDays: days, bonusTokens: 0, boostPercent: 0, boostDays: 0 }, maxUses: 0, uses: 0 });
code('OPD-AAAA-BBBB-CCCC', 'key', 30);
code('FREEPLUS', 'promo', 30);

// free time (promo code, owner grant) earns nothing on a paid model
map.set('config', { hydro: { members: true } });
assert.equal((await led.redeem('free', 'FREEPLUS', 'site', 'ip', true)).ok, true);
assert.equal(await led.hydroAllowed('free', false), false);
await led.adminGrantUser('gift@', { plusDays: 365 }, 'owner');
assert.equal(await led.hydroAllowed('gift@', false), false);

// a bought key does, up to the cap and not a cent over
assert.equal((await led.redeem('buyer', 'OPD-AAAA-BBBB-CCCC', 'site', 'ip', true)).ok, true);
assert.equal(await led.hydroAllowed('buyer', false), true);
let n = 0;
while ((await led.hydroReserve('buyer', false, 0.07)).ok) n++;
assert.equal(n, Math.floor(2 / 0.07));
// calls made at the same moment can't pass the cap either
await Promise.all(Array.from({ length: 40 }, () => led.hydroReserve('buyer', false, 0.001)));
assert.ok(map.get('hydro:u:buyer').spent <= 2, 'over the cap');
// settling to the real price gives the difference back
const before = map.get('hydro:u:buyer').spent;
await led.hydroSettle('hydro:u:buyer', 0.07, 0.02);
assert.ok(Math.abs(map.get('hydro:u:buyer').spent - (before - 0.05)) < 1e-9);

// switched off for members = nobody but owners; owners share one allowance
map.set('config', { hydro: { members: false } });
assert.equal(await led.hydroAllowed('buyer', false), false);
assert.equal((await led.hydroReserve('a', true, 3)).ok, true);
assert.equal((await led.hydroReserve('b', true, 3)).ok, false);

// revoking oeper+ takes the allowance away
map.set('config', { hydro: { members: true } });
await led.adminRevokePlus('buyer');
assert.equal(await led.hydroAllowed('buyer', false), false);

// the other routes that pick a model can never land on a paid one
assert.equal(pickModel('hydrogen', true).key, 'gemma');
assert.equal(pickModel('hydrogen', true, true).key, 'hydrogen');
assert.ok(!modelList(true).some(m => m.key === 'hydrogen'));
assert.ok(modelList(true, true).some(m => m.key === 'hydrogen'));
// Haiku 5.5 is paid and picture-capable like Hydrogen, and cheaper
assert.equal(pickModel('haiku', true).key, 'gemma');
assert.equal(pickModel('haiku', true, true).key, 'haiku');
assert.ok(pickModel('haiku', true, true).vision);
assert.ok(!modelList(true).some(m => m.key === 'haiku'));
assert.ok(modelList(true, true).some(m => m.key === 'haiku'));
assert.ok(MODELS.haiku.usd.inPerM < MODELS.hydrogen.usd.inPerM);
console.log('hydro caps ok');
