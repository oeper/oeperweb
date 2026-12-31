// Selling Micro, without a worker. Run: node test/micro.test.mjs
import assert from 'node:assert';
import { FILE, MICRO, PASS, micro } from '../src/micro.js';
let n = 100, log = [], outside = false; const kv = new Map([['roles', '{"micro":"77"}']]), used = {}, threads = new Map();
const D = async (how, path, body) => { log.push([how, path, body]); const p = path.split('/');
  if (path === '/guilds/9/channels') return [{ type: 0, name: '🆘┃help', id: '2' }];
  if (how === 'GET' && /members/.test(path)) { if (outside) throw Object.assign(new Error('x'), { status: 404 }); return {}; }
  if (how === 'GET') return threads.get(p[2]);
  const id = String(n++); if (/threads$/.test(path)) threads.set(id, { id, thread_metadata: {} }); return { id }; };
const H = { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, allow: async (k, most) => (used[k] = (used[k] || 0) + 1) <= most };
let files = { get: async k => k === FILE ? { arrayBuffer: async () => new Uint8Array([77, 90]).buffer } : null };
const go = (what, extra, user = '7', more = {}, to, back) => { log = []; return micro({ D, H, home: '9', boss: '1', invite: 'INVITE', files, it: { member: { user: { id: user, username: 'u' + user } }, ...more } }, what, extra, to, back); };
for (const b of MICRO.components[0].components) assert(b.label.length <= 80 && b.emoji && (b.url ? b.style === 5 && !b.custom_id && b.url === PASS : b.custom_id));
// nobody gets the file without having been given it
for (const how of ['getmicro', 'command']) { const r = await go(how); assert.match(r.content, /don't have Micro/); assert(!r.file); }
// buying opens one private chat with the maker, and only the maker's button works, only there
let r = await go('buymicro'); const t = kv.get('order:7'); assert.match(r.content, new RegExp(`<#${t}>`)); const made = log.find(l => /threads$/.test(l[1]))[2]; assert(made.type === 12 && made.invitable === false);
const first = log.at(-1)[2]; assert.deepEqual(first.allowed_mentions, { parse: [], users: ['7', '1'] }); assert.equal(first.components[0].components[1].custom_id, 'r:givemicro:7');
assert.match((await go('buymicro')).content, /already open/);
assert.match((await go('givemicro', '7', '7', { channel_id: t })).content, /Only the maker/); assert.match((await go('givemicro', '7', '1', { channel_id: '5' })).content, /isn't a chat/); assert.match((await go('givemicro', '8', '1', { channel_id: t })).content, /isn't a chat/);
assert(!kv.get('micro:7') && !kv.get('micro:8'));
assert.match((await go('givemicro', '7', '1', { channel_id: t })).content, /Handed over/); assert(log.some(l => l[0] === 'PUT' && l[1] === '/guilds/9/members/7/roles/77')); assert.match((await go('givemicro', '7', '1', { channel_id: t })).content, /already/);
// then it's theirs, also a new version later, but not for someone else
r = await go('getmicro'); assert.equal(r.file.name, FILE); assert.equal(r.file.data.byteLength, 2); assert.match(r.content, /Press \*\*Start/); assert(!(await go('getmicro', '', '8')).file); assert.match((await go('buymicro')).content, /already have/);
// by command: the maker gives and takes back, nobody else
assert.match((await go('command', '', '7', {}, '7')).content, /Only the maker/); await go('command', '', '1', {}, '8'); assert((await go('command', '', '8')).file); await go('command', '', '1', {}, '8', true); assert(!(await go('command', '', '8')).file); assert((await go('command', '', '1')).file);
for (let i = 0; i < 9; i++) await go('getmicro'); assert.match((await go('getmicro')).content, /10 times/);
outside = true; assert.match((await go('buymicro', '', '6')).content, /Join the AutoIslands server/); files = undefined; assert.match((await go('command', '', '1')).content, /isn't ready/);
console.log('Micro: bought in a private chat, handed over only by the maker, downloaded only by those who have it');
