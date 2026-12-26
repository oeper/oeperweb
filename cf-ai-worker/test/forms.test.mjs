// node cf-ai-worker/test/forms.test.mjs  — the checks oneForm makes on forms and on what people send.
import assert from 'node:assert';
import { cleanForm, publicForm, checkAnswers, grade, handleForms } from '../src/forms.js';

const raw = {
  title: ' Lunch ', accent: 'red', settings: { quiz: true },
  items: [
    { id: 'a', type: 'short', title: 'Email', required: true, validate: 'email' },
    { id: 'b', type: 'choice', title: 'Pick', options: ['Rice', 'Noodles', 'Rice'], other: false, points: 2, answer: ['Rice'] },
    { id: 'c', type: 'checks', title: 'Sides', options: ['Egg', 'Soup'], other: true, points: 1, answer: ['Egg', 'Soup'] },
    { id: 'd', type: 'scale', title: 'Hungry', min: 1, max: 5 },
    { id: 'e', type: 'grid', title: 'Days', rows: ['Mon', 'Tue'], cols: ['Yes', 'No'], required: true },
    { id: 'p', type: 'page', title: 'Page 2' },
    { id: 'a', type: 'long', title: 'duplicate id is dropped' },
    { id: 'zz', type: 'upload', title: 'unknown type is dropped' },
    { type: 'short', title: 'a question with no id is dropped' },
  ],
};
const def = cleanForm(raw);
assert.equal(def.title, 'Lunch');
assert.equal(def.accent, '#673ab7');
assert.deepEqual(def.items.map(i => i.id), ['a', 'b', 'c', 'd', 'e', 'p']);
assert.deepEqual(def.items[1].options, ['Rice', 'Noodles']);
assert.equal(cleanForm({ items: [] }), null);
assert.equal(cleanForm({ items: [{ id: 'x', type: 'title' }] }), null, 'a form with no question cannot be published');

const pub = publicForm(def);
assert.ok(!JSON.stringify(pub).includes('"answer"'), 'the answer key never leaves');
assert.equal(pub.items[1].points, 2);

const ok = checkAnswers(def, { a: 'a@b.co', b: 'Rice', c: ['Egg', 'Soup'], d: 4, e: { 0: 'Yes', 1: 'No' }, extra: 'ignored' });
assert.ok(ok.ok, ok.error);
assert.ok(!('extra' in ok.answers));
for (const [answers, item] of [
  [{ b: 'Rice', e: { 0: 'Yes', 1: 'No' } }, 'a'],                      // required
  [{ a: 'nope', e: { 0: 'Yes', 1: 'No' } }, 'a'],                      // not an email
  [{ a: 'a@b.co', b: 'Pizza', e: { 0: 'Yes', 1: 'No' } }, 'b'],        // not an option
  [{ a: 'a@b.co', c: ['x', 'y'], e: { 0: 'Yes', 1: 'No' } }, 'c'],     // only one "other"
  [{ a: 'a@b.co', d: 9, e: { 0: 'Yes', 1: 'No' } }, 'd'],              // off the scale
  [{ a: 'a@b.co', e: { 0: 'Yes' } }, 'e'],                             // a row left empty
]) assert.equal(checkAnswers(def, answers).item, item);
assert.deepEqual([grade(def, ok.answers).score, grade(def, ok.answers).max], [3, 3]);
assert.equal(grade(def, { b: 'Noodles', c: ['Egg'] }).score, 0);

// the routes, over a small stand-in for the ledger
const forms = new Map(), sent = [];
const ledger = {
  formDraftSave: (email, id, f) => {
    const row = forms.get(id);
    if (!row && f.base) return { ok: false, reason: 'gone' };
    if (row && row.owner !== email) return { ok: false, reason: 'owner' };
    if (row && row.updated !== f.base) return { ok: false, reason: 'conflict', updated: row.updated };
    const published = f.publish || !!row?.published, updated = (row?.updated || 0) + 1;
    forms.set(id, { owner: email, draft: f.draft, def: published && f.def ? f.def : row?.def || '', open: true, published, updated });
    return { ok: true, updated, published, open: true, live: published && !!f.def, count: 0 };
  },
  formDraft: (email, id) => (forms.get(id)?.owner === email ? forms.get(id) : null),
  formGet: id => forms.get(id) || null,
  formAnswer: (id, r) => { sent.push(r); return { ok: true }; },
  formResponses: (email, id) => (forms.get(id)?.owner === email ? { def: forms.get(id).def, open: true, count: sent.length, rows: sent.map((r, i) => ({ id: 'r' + i, at: 1, ...r })) } : null),
};
const call = async (method, path, { user, body } = {}) => {
  const url = new URL('https://x.test' + path);
  const res = await handleForms(new Request(url, { method, body: body && JSON.stringify(body) }), {}, url, {
    userFromRequest: async () => (user ? { email: user } : null), ledger: () => ledger, isOwner: () => false,
    json: (data, status) => new Response(JSON.stringify(data), { status }),
  });
  return { status: res.status, ...(await res.json()) };
};
const save = (user, extra) => call('PUT', '/api/forms/form12345678', { user, body: { doc: { title: '', named: false, form: raw }, ...extra } });
assert.equal((await save(null)).status, 401, 'saving needs a sign-in');
const first = await save('me');
assert.deepEqual([first.status, first.published], [200, false]);
assert.equal((await call('GET', '/api/forms/form12345678')).status, 404, 'a draft is not public');
assert.equal((await call('POST', '/api/forms/form12345678/respond', { body: { answers: { a: 'a@b.co' } } })).status, 404);
const mine = await call('GET', '/api/forms/form12345678/draft', { user: 'me' });
assert.equal(mine.form.items[1].answer[0], 'Rice', 'the owner gets the whole draft back');
assert.equal((await call('GET', '/api/forms/form12345678/draft', { user: 'someone else' })).status, 404);
assert.equal((await save('someone else', { base: first.updated })).status, 404);
assert.equal((await save('me', { base: 999 })).status, 409, 'a save from an old version is refused');
assert.equal((await save('me')).status, 409);
const published = await save('me', { base: first.updated, publish: true });
assert.deepEqual([published.published, published.live], [true, true]);
assert.equal((await call('PUT', '/api/forms/gone12345678', { user: 'me', body: { doc: { form: raw }, base: 5 } })).status, 410);
const seen = await call('GET', '/api/forms/form12345678');
assert.equal(seen.open, true);
assert.ok(!JSON.stringify(seen).includes('"answer"'));
const got = await call('POST', '/api/forms/form12345678/respond', { body: { answers: { a: 'a@b.co', b: 'Rice', e: { 0: 'Yes', 1: 'No' } } } });
assert.equal(got.score, 2);
assert.ok(got.marks.every(m => !m.answer), 'right answers are not told unless the form says so');
assert.equal(sent[0].email, '', 'no address is kept unless the form collects it');
assert.equal((await call('GET', '/api/forms/form12345678/responses', { user: 'someone else' })).status, 404);
assert.equal((await call('GET', '/api/forms/form12345678/responses', { user: 'me' })).responses.length, 1);
console.log('forms: all checks passed');
