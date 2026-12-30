// The live card, without a worker: what Discord is told when a PC reports. Run: node test/card.test.mjs
import assert from 'node:assert';
import { deliver } from '../src/card.js';
let n = 1, log = [], fail = 0; const there = new Map();
const D = async (how, path, body, picture) => {
  const id = path.split('/')[4]; log.push([how, id, body, !!picture]);
  if (how === 'PATCH' && (fail || !there.has(id))) throw Object.assign(new Error('x'), { status: fail || 404 });
  if (how === 'DELETE') { there.delete(id); return null; }
  const at = id || 'm' + n++; there.set(at, { ...there.get(at), ...body }); return { id: at };
};
const to = { user: '7', pc: 'p1', place: 'dm', channel: 'c1' }; let card = null, now = 1e12;
const got = async (title, fields = [], more = {}, who = to) => { log = []; now += 60e3; card = await deliver(D, who, { title, fields, name: 'Alt', running: true, colour: 0x3fb950, ...more }, more.pic, card, now); return there.get(card.id); };
const field = (m, name) => m.embeds[0].fields.find(f => f.name.includes(name))?.value;

let m = await got('Started on ores', [['Ore', '10'], ['Crystallized iron', '10']]);
assert.match(m.embeds[0].title, /^<:ai_ore:\d+> Mining ores$/); assert.equal(m.flags, 4096); assert.match(field(m, 'Crystallized'), /^10$/);
for (const k of [11, 12, 13]) m = await got('Crystallized iron obtained! +1', [['You have', String(k)], ['An hour', 'about 42']], { colour: 0x7fd6ff });
assert.equal(there.size, 1); assert.deepEqual(log.map(l => l[0]), ['PATCH']); assert.match(field(m, 'Crystallized'), /^13 \(\+3 this run\)\nabout 42 an hour\nlast one <t:\d+:R>$/); assert.match(m.embeds[0].title, /Mining ores/); assert.equal(field(m, 'Ore'), '10');
m = await got('Still running, chopped 5', [['Ores', '50 in 10 min, about 300 an hour'], ['Ore', '60 (+50)'], ['Crystallized iron', '13 (+3), about 18 an hour']], { colour: 0x8a9099 });
assert.equal(there.size, 1); assert.match(field(m, 'Crystallized'), /^13 \(\+3 this run\)\nabout 18/); assert.equal(m.embeds[0].color, 0x3fb950);
// a sequence: the step ends, the next one starts, still the same card, and the iron of both counts
m = await got('Stopped', [], { running: true, colour: 0x8a9099 }); assert.match(m.embeds[0].title, /next step/); m = await got('Sequence, round 1', [['Next round', 'now']], { pic: new Uint8Array(3) }); assert(log[0][3] && m.embeds[0].image && m.attachments.length === 1);
await got('Started on ores', [['Crystallized iron', '2']]); m = await got('Crystallized iron obtained! +2', [['You have', '4']]); assert.equal(there.size, 1); assert.match(field(m, 'Crystallized'), /^4 \(\+5 this run\)/); assert.deepEqual(m.attachments, []);
// iron with a ping: the card changes, and one small message that replaces the one before
await got('Crystallized iron obtained! +1', [['You have', '5']], { ping: true }); await got('Crystallized iron obtained! +1', [['You have', '6']], { ping: true });
assert.equal(there.size, 2); const small = there.get(card.ping); assert.match(small.content, /^<:ai_crystal:\d+> Crystallized iron \*\*\+1\*\*, you have 6$/); assert(!small.components && !small.flags);
// every ten: the number of this run comes along. Gears get their own small message and a place on the card
{ const n = there.size; m = await got('Crystallized iron obtained! +10', [['You have', '1,016'], ['This run', '+12']], { ping: true }); assert.match(field(card.id ? there.get(card.id) : m, 'Crystallized'), /^1,016 \(\+15 this run\)/); assert.equal(there.size, n);
  await got('Pink sticky gear obtained! +1', [['You have', '5'], ['This run', '+2']], { ping: true }); await got('Pink sticky gear obtained! +1', [['This run', '+3']], { ping: true });
  assert.equal(there.size, n + 1); assert.match(field(there.get(card.id), 'Pink sticky gears'), /^\+3$/); assert.match(there.get(card.finds['Pink sticky gear']).content, /^🌸 Pink sticky gear \*\*\+1\*\*$/);
  const gear = card.finds['Pink sticky gear']; there.delete(gear); card.finds = {}; }
// a problem with a ping keeps its own message
await got('Lost the connection', [], { ping: true, text: 'Pressing Reconnect.', colour: 0xe5534b }); assert.equal(there.size, 3); assert.equal(log.at(-1)[0], 'POST'); assert(!log.at(-1)[2].flags);
// stopping: the card moves down (an edit wouldn't show as new)
let id = card.id; m = await got('Stopped', [['Ores', '90 in 20 min']], { running: false, text: 'You left Roblox', colour: 0x8a9099 }); assert.notEqual(card.id, id); assert(!there.has(id)); assert.match(m.embeds[0].description, /^Ran from .*\nYou left Roblox$/); assert(!field(m, 'Next round')); assert.equal(m.components[0].components.length, 1);
// a later run is a new card; the old one stays as it ended
now += 10 * 60e3; id = card.id; m = await got('Started: Night', [['Steps', '1. Ores']]); assert.notEqual(card.id, id); assert(there.has(id)); assert.match(m.embeds[0].title, /^Running: Night$/); assert.equal(field(m, 'Crystallized'), undefined);
// deleted by the person, too many edits of an old one, another channel, Discord down
there.delete(card.id); id = card.id; await got('Still running, x'); assert.notEqual(card.id, id);
fail = 400; id = card.id; await got('Still running, x'); assert.notEqual(card.id, id); assert(!there.has(id));
fail = 500; await assert.rejects(got('Still running, x')); fail = 0;
id = card.id; await got('Crystallized iron obtained! +1', [['You have', '1']], { ping: true }, { ...to, place: 'c2', channel: 'c2' }); assert.notEqual(card.id, id); assert.equal(there.get(card.ping).content.slice(0, 5), '<@7> '); assert.deepEqual(there.get(card.ping).allowed_mentions, { parse: [], users: ['7'] });
const size = there.size, keep = card.id; await got('Test message', [], { ping: true }); assert.equal(there.size, size + 1); assert.equal(card.id, keep);
assert(!JSON.stringify([...there.values()]).includes('undefined')); console.log('card: one per run, pings apart, moves down when it ends, comes back when deleted');
