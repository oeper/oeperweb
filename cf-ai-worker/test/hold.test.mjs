// "Think and search before talking": the first words of a tool-enabled round are held back and dropped when a tool call follows.
import { streamOneRound } from '../src/round.js';
import assert from 'node:assert/strict';
const enc = new TextEncoder();
const stream = chunks => new ReadableStream({ start(c) { for (const o of chunks) c.enqueue(enc.encode('data: ' + JSON.stringify(o) + '\n\n')); c.enqueue(enc.encode('data: [DONE]\n\n')); c.close(); } });
const text = t => ({ choices: [{ delta: { content: t } }] });
const call = { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'search_web', arguments: '{"query":"x"}' } }] }, finish_reason: 'tool_calls' }] };
async function run(chunks, opts) { const out = []; const r = await streamOneRound(stream(chunks), o => out.push(o), false, { outChars: 0 }, opts); return { r, said: out.filter(o => o.choices && o.choices[0].delta.content).map(o => o.choices[0].delta.content).join('') }; }

// 1. an announcement followed by a tool call is dropped; the tool call still comes through
let x = await run([text('Let me check '), text('that for you.'), call], { hold: true });
assert.equal(x.said, ''); assert.equal(x.r.finishedWithToolCalls, true); assert.equal(x.r.assistantContent, ''); assert.equal(x.r.toolCalls[0].name, 'search_web');
// 2. a short plain answer is shown (once the round ends)
x = await run([text('Paris.')], { hold: true });
assert.equal(x.said, 'Paris.');
// 3. a long answer streams as soon as it passes the hold
x = await run([text('a'.repeat(100)), text('b'.repeat(100)), text('c')], { hold: true });
assert.equal(x.said, 'a'.repeat(100) + 'b'.repeat(100) + 'c');
// 4. a short hedge is dropped when the caller will make the model check; shown when it won't
x = await run([text("I'm not sure about that.")], { hold: true, canNudge: true, hedge: /not sure/i });
assert.equal(x.said, ''); assert.equal(x.r.vetoed, true);
x = await run([text("I'm not sure about that.")], { hold: true, canNudge: false });
assert.equal(x.said, "I'm not sure about that."); assert.equal(x.r.vetoed, false);
// 5. without hold nothing changes
x = await run([text('Let me check that.'), call], {});
assert.equal(x.said, 'Let me check that.');
console.log('hold ok');
