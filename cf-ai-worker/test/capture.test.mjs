import assert from 'node:assert';
import { captureNote, parseCapture } from '../src/kb.js';

assert.deepEqual(parseCapture('Sure! ```json\n{"title":"Trip plan","body":"- Fly 3 May\\n- Hotel booked","tags":["Travel","trip"]}\n```'), { title: 'Trip plan', body: '- Fly 3 May\n- Hotel booked', tags: parseCapture('{"title":"x","body":"y","tags":["Travel","trip"]}').tags });
assert.equal(parseCapture('no json here'), null);
assert.equal(parseCapture('{"title":"","body":"x"}'), null);

// text + link: model answer is used, the link is kept as the source
let seen = null;
const r = await captureNote({ text: 'Dinner at 7 with Sam on Friday', url: 'https://example.test/a' }, {
  readPage: async () => { throw new Error('should not fetch: text is long enough?'); },
  run: async m => { seen = m; return { text: '{"title":"Friday dinner","body":"- 7pm with Sam","tags":["plans"]}', tokensIn: 50, tokensOut: 20 }; },
});
// text is short (<400) so the page is read; the readPage above throws and is ignored
assert.ok(r.ok && r.note.title === 'Friday dinner' && r.note.body.includes('Source: https://example.test/a') && r.tokensIn === 50);
assert.ok(seen[1].content.includes('Dinner at 7'));

// link only: page text goes to the model
const r2 = await captureNote({ url: 'https://example.test/p' }, { readPage: async () => ({ text: 'Long article text', title: 'Page' }), run: async m => { assert.ok(m[1].content.includes('Long article text')); return { text: '{"title":"Article","body":"- a point"}' }; } });
assert.ok(r2.ok && r2.note.title === 'Article');

// model down: raw text is still saved
const r3 = await captureNote({ text: 'Remember the wifi code is 4411\nmore' }, { readPage: async () => null, run: async () => { throw new Error('down'); } });
assert.ok(r3.ok && r3.note.title.startsWith('Remember the wifi') && r3.note.body.includes('4411'));

// nothing
assert.equal((await captureNote({}, { readPage: async () => null, run: async () => ({}) })).ok, false);
// javascript: links are ignored
const r4 = await captureNote({ text: 'hi there', url: 'javascript:alert(1)' }, { readPage: async () => { throw new Error('no'); }, run: async () => ({ text: '{"title":"Hi","body":"- hi"}' }) });
assert.ok(!r4.note.body.includes('javascript'));
console.log('capture ok');
