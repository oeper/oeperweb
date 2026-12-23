// Knowledge base: ranking, prompt, and the three tools against a tiny in-memory ledger.
import assert from 'node:assert/strict';
import { scoreNotes, kbPrompt, runKbTool, cleanTags, cleanTitle, KB_LIMITS } from '../src/kb.js';

const notes = [
  { id: 'a1', title: 'oeper hosting plan', body: 'Move the server to a mini PC. Cloudflare tunnel stays.', tags: ['server'], updated: 3 },
  { id: 'b2', title: 'Sister birthday', body: 'Her birthday is 4 March. She likes orchids.', tags: ['family'], updated: 2 },
  { id: 'c3', title: 'Gym routine', body: 'Mon legs, Wed back, Fri chest.', tags: [], updated: 1 },
];
assert.deepEqual(scoreNotes(notes, 'when is my sister birthday').map(n => n.id), ['b2']);
assert.deepEqual(scoreNotes(notes, 'mini pc server move').map(n => n.id), ['a1']);
assert.deepEqual(scoreNotes(notes, 'quantum chromodynamics'), []);
assert.deepEqual(scoreNotes(notes, 'the and what'), []);   // only stop words: nothing
assert.deepEqual(cleanTags(['Server ', 'server', 'A b!', 'x'.repeat(40), '', 1, 2, 3, 4, 5, 6, 7]).length, KB_LIMITS.tags);
assert.equal(cleanTitle('  hello \n  world  '), 'hello world');

const p = kbPrompt(notes, 3);
assert.match(p, /kb_search/); assert.match(p, /oeper hosting plan/);
assert.match(kbPrompt([], 0), /no notes yet/);

// a fake ledger with the same semantics as the Durable Object's kbWrite
const rows = [...notes.map(n => ({ ...n, body: n.body }))];
const ledger = {
  kbList: async () => rows.slice(),
  kbTouch: async () => {},
  kbWrite: async (email, n, max) => {
    let r = rows.find(x => x.title.toLowerCase() === n.title.toLowerCase());
    if (!r) { if (rows.length >= max) return { ok: false, max }; r = { id: 'n' + rows.length, title: n.title, body: n.body, tags: n.tags, updated: 9 }; rows.push(r); return { ok: true, id: r.id, title: r.title, chars: r.body.length, created: true }; }
    r.body = n.mode === 'append' ? r.body + '\n' + n.body : n.body; return { ok: true, id: r.id, title: r.title, chars: r.body.length, created: false };
  },
  kbDeleteByTitle: async (email, t) => { const i = rows.findIndex(x => x.title.toLowerCase() === t.toLowerCase()); if (i < 0) return false; rows.splice(i, 1); return true; },
};
const who = { email: 'x@example.test' };
const used = [];
let out = JSON.parse(await runKbTool('kb_search', { query: 'sister birthday' }, ledger, who, 10, used));
assert.equal(out.notes.length, 1); assert.match(out.notes[0].content, /orchids/); assert.equal(used[0].title, 'Sister birthday');
out = JSON.parse(await runKbTool('kb_write', { title: 'gym routine', content: 'Sat: run', mode: 'append' }, ledger, who, 10, used));
assert.equal(out.ok, true); assert.match(out.note, /updated/); assert.match(rows[2].body, /Sat: run/);
out = JSON.parse(await runKbTool('kb_write', { title: 'New topic', content: 'Something' }, ledger, who, 10, used));
assert.match(out.note, /New note/);
out = JSON.parse(await runKbTool('kb_write', { title: 'Too many', content: 'xx' }, ledger, who, 4, used));   // max 4, already 4 rows
assert.match(out.error, /most their plan/);
out = JSON.parse(await runKbTool('kb_write', { title: '', content: 'x' }, ledger, who, 10, used));
assert.ok(out.error);
out = JSON.parse(await runKbTool('kb_delete', { title: 'New topic' }, ledger, who, 10, used)); assert.equal(out.ok, true);
out = JSON.parse(await runKbTool('kb_delete', { title: 'nope' }, ledger, who, 10, used)); assert.ok(out.error);
out = JSON.parse(await runKbTool('kb_search', { query: 'x' }, ledger, null, 10, used)); assert.match(out.error, /signed in/);
console.log('kb ok');
