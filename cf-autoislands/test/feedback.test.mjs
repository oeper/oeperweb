// Ideas, tickets and feedback, without a worker. Run: node test/feedback.test.mjs
import assert from 'node:assert';
import { FEEDBACK, feedback, feedbackForm } from '../src/feedback.js';
let n = 100, log = [], gone = false, outside = false; const kv = new Map([['roles', '{"moderator":"55"}']]), used = {}, msgs = new Map(), threads = new Map();
const D = async (how, path, body) => {
  log.push([how, path, body]); const p = path.split('/');
  if (path === '/guilds/9/channels') return ['💡┃ideas', '🆘┃help', '📬┃inbox'].map((name, i) => ({ type: 0, name, id: String(i + 1) }));
  if (path === '/guilds/9/emojis') return [{ name: 'ai_yes', id: '71' }, { name: 'ai_no', id: '72' }];
  if (/members/.test(path)) { if (outside) throw Object.assign(new Error('x'), { status: 404 }); return {}; }
  if (how === 'GET' && p.length === 3) { if (gone) throw Object.assign(new Error('x'), { status: 404 }); return threads.get(p[2]); }
  if (how === 'GET') return msgs.get(p[4]);
  if (how === 'PATCH') { Object.assign(p[4] ? msgs.get(p[4]) : threads.get(p[2]).thread_metadata, body); return {}; }
  const id = String(n++); if (/threads$/.test(path)) threads.set(id, { id, thread_metadata: {} }); else if (body) msgs.set(id, body); return { id };
};
const H = { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, allow: async (k, most) => (used[k] = (used[k] || 0) + 1) <= most };
const go = (what, extra, { user = '7', roles = [], guild = '9', said, ...more } = {}) => { log = []; const u = { id: user, username: 'u' + user, global_name: 'User ' + user };
  return feedback({ D, H, home: '9', boss: '1', invite: 'INVITE', it: { ...(guild ? { guild_id: guild, member: { user: u, roles } } : { user: u }), ...more, data: { ...more.data, components: said && Object.entries(said).map(([custom_id, value]) => ({ components: [{ custom_id, value }] })) } } }, what, extra); };
// what Discord allows in a form and on buttons
for (const f of [feedbackForm('idea', ''), feedbackForm('ticket', ''), feedbackForm('feedback', '1'), feedbackForm('feedback', '5')]) { assert(f.data.title.length <= 45 && f.data.components.length <= 5); for (const { components: [c] } of f.data.components) assert(c.label.length <= 45 && c.placeholder.length <= 100 && c.max_length <= 4000); }
assert.equal(feedbackForm('code'), null); assert.equal(feedbackForm('feedback', '9'), null); assert(FEEDBACK.components[0].components.every(b => b.label.length <= 80 && b.emoji.id));
// an idea: votes, a thread, and only the team changes its status
let r = await go('idea', '', { said: { title: 'Potato counter @everyone', text: 'please' } }); assert.match(r.content, /Posted in <#1>/);
const [id, idea] = [...msgs].at(-1); assert.deepEqual(idea.allowed_mentions, { parse: [] }); assert.deepEqual(log.filter(l => /reactions/.test(l[1])).map(l => decodeURIComponent(l[1]).split('/')[6]), ['ai_yes:71', 'ai_no:72']); assert(log.some(l => l[1] === `/channels/1/messages/${id}/threads`));
const on = { channel_id: '1', message: { id, embeds: idea.embeds } };
assert.match((await go('state', '', on)).content, /Only the team/); assert.match((await go('setstate', `1-${id}`, { data: { values: ['done'] } })).content, /Only the team/); assert.match((await go('state', '', { ...on, roles: ['55'], guild: '8' })).content, /Only the team/, 'a role elsewhere is nothing');
r = await go('state', '', { ...on, roles: ['55'] }); assert.equal(r.components[0].components[0].custom_id, `p:setstate:1-${id}`);
r = await go('setstate', `1-${id}`, { user: '1', guild: null, data: { values: ['done'] } }); assert.match(r.content, /Set to \*\*Done/); assert.match(msgs.get(id).embeds[0].fields[0].value, /ai_yes.*Done$/); assert.match(msgs.get(id).embeds[0].title, /Potato/); assert.equal(msgs.get(id).components[0].components[0].custom_id, 'r:state:');
assert.match((await go('setstate', '../x', { user: '1', data: { values: ['done'] } })).content, /did not work/); assert.equal(log.length, 0);
for (let i = 0; i < 4; i++) await go('idea', '', { said: { title: 'more' } }); assert.match((await go('idea', '', { said: { title: 'more' } })).content, /5 ideas today/);
// a ticket: private, one at a time, closed by its owner or the team
r = await go('ticket', '', { said: { title: 'It stops', text: 'help', version: '' } }); const t = kv.get('ticket:7'); assert.match(r.content, new RegExp(`<#${t}>`));
const made = log.find(l => /channels\/2\/threads$/.test(l[1]))[2]; assert.equal(made.type, 12); assert.equal(made.invitable, false);
const first = log.at(-1)[2]; assert.equal(first.content, '<@7> <@1> <@&55>'); assert.deepEqual(first.allowed_mentions, { parse: [], users: ['7', '1'], roles: ['55'] }); assert.equal(first.embeds[0].fields[0].value, 'not given');
assert.match((await go('ticket', '', { said: { title: 'Again', text: 'x' } })).content, /already have a ticket/);
assert.match((await go('close', '', { user: '8', channel_id: t })).content, /Only the person/); assert.match((await go('close', '', { channel_id: '1' })).content, /isn't a ticket/);
assert.equal((await go('close', '', { channel_id: t })).content, 'Closed.'); assert.deepEqual(threads.get(t).thread_metadata, { archived: true, locked: true });
await go('ticket', '', { said: { title: 'New one', text: 'x' } }); assert.notEqual(kv.get('ticket:7'), t); gone = true; assert.match((await go('ticket', '', { said: { title: 'Deleted', text: 'x' } })).content, /Your ticket/);
await go('ticket', '', { user: '1', said: { title: 'Mine', text: 'x' } }); assert.deepEqual(log.at(-1)[2].allowed_mentions.users, ['1']);
outside = true; assert.match((await go('ticket', '', { user: '9', guild: null, said: { title: 'From a DM', text: 'x' } })).content, /join it first: INVITE/);
// feedback goes to the team only
r = await go('feedback', '4', { said: { text: '' } }); assert.match(r.content, /Thank you/); assert.equal(log.at(-1)[1], '/channels/3/messages'); assert.equal(log.at(-1)[2].embeds[0].title, '⭐⭐⭐⭐');
assert(!JSON.stringify([...msgs.values()]).includes('undefined')); console.log('ideas with votes and status, private tickets, feedback for the team');
