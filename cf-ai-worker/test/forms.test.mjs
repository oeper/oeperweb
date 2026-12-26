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
  formSave: (email, id, title, d, open) => { forms.set('form12345678', { owner: email, def: d, open }); return { ok: true, id: 'form12345678', open, count: 0 }; },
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
assert.equal((await call('POST', '/api/forms', { body: { form: raw } })).status, 401, 'publishing needs a sign-in');
assert.equal((await call('POST', '/api/forms', { user: 'me', body: { form: raw } })).id, 'form12345678');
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
