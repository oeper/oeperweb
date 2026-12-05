// node cf-ai-worker/test/research.test.mjs
import assert from 'node:assert/strict';
import { parsePlan, parseQueries, pickUrls, buildNotes, normUrl, textOf, handleResearch } from '../src/research.js';

// parsePlan
let p = parsePlan('```json\n{"title":"Solar","steps":[{"question":"How much?","queries":["solar cost 2026","solar price per watt","third"]},{"question":"Risks","query":"solar problems"},{"bad":1}]}\n```', 'x');
assert.equal(p.title, 'Solar'); assert.equal(p.steps.length, 2); assert.equal(p.steps[0].queries.length, 2); assert.deepEqual(p.steps[1].queries, ['solar problems']);
p = parsePlan('sorry, no json', 'why is the sky blue');
assert.equal(p.steps.length, 1); assert.equal(p.steps[0].queries[0], 'why is the sky blue');
assert.equal(parsePlan('', ''), null);
assert.equal(parsePlan(JSON.stringify({ steps: Array.from({ length: 9 }, (_, i) => ({ question: 'q' + i, queries: ['a'] })) }), 'x').steps.length, 5);

// parseQueries
assert.deepEqual(parseQueries('{"queries":["a b","c d","e f"]}'), ['a b', 'c d']);
assert.deepEqual(parseQueries('nope'), []);

// pickUrls
const res = [
  { title: 'A', url: 'https://www.example.com/a', snippet: 's' },
  { title: 'A2', url: 'https://example.com/b', snippet: 's' },
  { title: 'Vid', url: 'https://www.youtube.com/watch?v=1' },
  { title: 'Pdf', url: 'https://site.org/f.pdf' },
  { title: 'Seen', url: 'https://seen.org/x/?utm_source=z' },
  { title: 'B', url: 'https://other.net/page' },
  { title: 'C', url: 'https://third.io/' },
];
const picked = pickUrls(res, ['https://seen.org/x'], 2);
assert.deepEqual(picked.map(x => x.url), ['https://www.example.com/a', 'https://other.net/page']);
assert.equal(normUrl('https://www.A.com/p/#h'), 'a.com/p');

// buildNotes
const long = 'word '.repeat(2000);
let n = buildNotes([{ n: 1, title: 'T', url: 'https://a.com', text: long }, { n: 1, title: 'dup', url: 'https://b.com', text: long }, { n: 2, url: 'javascript:1', text: long }, { n: 3, title: 'ok', url: 'https://c.com', text: 'x'.repeat(40) }, null]);
assert.deepEqual(n.used, [1, 3]); assert.ok(n.text.includes('[1] T (a.com)')); assert.ok(n.text.length < 3200 + 200);
n = buildNotes(Array.from({ length: 24 }, (_, i) => ({ n: i + 1, title: 't', url: 'https://x' + i + '.com', text: long })));
assert.ok(n.text.length <= 30000); assert.ok(n.used.length >= 9 && n.used.length < 24);

// textOf
assert.equal(textOf({ response: '<think>x</think> hi' }), 'hi');
assert.equal(textOf({ choices: [{ message: { content: 'yo' } }] }), 'yo');

// handleResearch gating + a full plan/gather run with stubs
const json = (data, status) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
let runs = 0, recorded = 0;
const led = {
  me: async e => ({ plan: e === 'plus@x' ? 'plus' : 'free' }),
  check: async () => ({ ok: true }), record: async () => { recorded++; },
  researchRun: async () => ({ ok: ++runs <= 2, limit: 2 }),
};
const deps = {
  userFromRequest: async r => { const a = r.headers.get('x-u'); return a ? { email: a } : null; },
  ownerUnlimited: async () => false, ledgerOf: () => led, limitMessage: () => 'limit',
  searchWeb: async () => JSON.stringify({ results: res }),
  readWebpage: async a => JSON.stringify({ url: a.url, title: 'T', text: 'content '.repeat(30) }),
  json, corsHeaders: () => ({}), MODELS: { gemma: { id: 'g', rates: {} } }, DEFAULT_MODEL: 'gemma', pickModel: () => ({ key: 'gemma', id: 'g' }),
  regionOf: () => null, estimateInputTokens: () => 10, CHARS_PER_TOKEN: 3.3,
};
const env = { LEDGER: {}, AI: { run: async () => ({ response: '{"title":"T","steps":[{"question":"q","queries":["a b"]}]}', usage: { prompt_tokens: 5, completion_tokens: 5 } }) } };
const call = (who, body) => handleResearch(new Request('https://w/api/research', { method: 'POST', headers: who ? { 'x-u': who } : {}, body: JSON.stringify(body) }), env, deps);
assert.equal((await call(null, { step: 'plan', question: 'abc' })).status, 401);
assert.equal((await call('free@x', { step: 'plan', question: 'abc' })).status, 403);
assert.equal((await call('plus@x', { step: 'nope' })).status, 400);
let r = await call('plus@x', { step: 'plan', question: 'how do heat pumps work' });
assert.equal(r.status, 200); assert.equal((await r.json()).steps.length, 1); assert.equal(recorded, 1);
r = await call('plus@x', { step: 'gather', query: 'heat pump', skip: [] });
const g = await r.json(); assert.equal(g.sources.length, 2);
await call('plus@x', { step: 'plan', question: 'second run' });
assert.equal((await call('plus@x', { step: 'plan', question: 'third run' })).status, 429);
assert.equal((await call('plus@x', { step: 'write', question: 'abc', notes: [] })).status, 422);
console.log('research tests passed');
