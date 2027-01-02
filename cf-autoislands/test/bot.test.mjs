// The whole chain on this PC: a fake Discord that signs commands, the real worker (wrangler dev), and the macro's real bot.py.
// Run: node test/bot.test.mjs <folder of the macro>
import http from 'node:http'; import { spawn, spawnSync } from 'node:child_process'; import assert from 'node:assert'; import { webcrypto as wc } from 'node:crypto'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module';
const { WebSocketServer } = createRequire(import.meta.url)('../../cf-ai-worker/node_modules/ws');
const macro = process.argv[2], W = 'http://127.0.0.1:8792', APP = '882957622683271199', wait = ms => new Promise(d => setTimeout(d, ms));
const { publicKey, privateKey } = await wc.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const pub = Buffer.from(await wc.subtle.exportKey('raw', publicKey)).toString('hex');
const wrong = [], log = [], channels = [], refuse = new Set(); let n = 100;
const fake = http.createServer((q, s) => {
  const parts = []; q.on('data', d => parts.push(d)); q.on('end', () => {
    const raw = Buffer.concat(parts), t = q.headers['content-type'] || ''; let body = null, file = false;
    if (t.startsWith('multipart')) { const x = raw.toString('latin1'); body = JSON.parse(x.match(/\r\n\r\n(\{.*?\})\r\n--/s)[1]); file = x.includes('items.png') || /filename="screen\.jpg"\r\nContent-Type: image\/jpeg\r\n\r\n\xff\xd8/.test(x) || /filename="AutoIslands Micro\.exe"[^]*MZ-test/.test(x); } else if (raw.length) body = JSON.parse(raw);
    const e = { m: q.method, p: q.url, body, file, auth: q.headers.authorization }; log.push(e); if (q.method !== 'GET' && /messages/.test(q.url)) try { legal(body); } catch (x) { wrong.push(x.message + ' in ' + JSON.stringify(body).slice(0, 400)); }
    const send = (d, c = 200) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(d)); };
    if ([...refuse].some(r => q.url.startsWith(r))) return send({ code: 50007 }, 403);
    if (q.url === '/applications/@me') { if (q.method === 'PATCH' && body.flags) flags = body.flags; return send({ id: APP, owner: { id: '1' }, flags }); }
    const role = q.url.match(/^\/guilds\/9\/members\/(\w+)\/roles\/(\d+)$/); if (role) { const name = roles.find(x => x.id === role[2]).name + ' ' + role[1]; if (q.method === 'PUT') given.add(name); else given.delete(name); return send(null, 200); }
    if (q.url === '/guilds/9/members/' + APP) return send({ user: { id: APP, bot: true }, roles: roles.filter(r => given.has(r.name + ' ' + APP)).map(r => r.id) });
    if (q.url === '/guilds/9/roles') { if (q.method === 'GET') return send(roles); const x = { ...body, id: String(n++) }; roles.push(x); return send(x); }
    if (q.url.endsWith('/emojis') && q.url.startsWith('/applications')) return send(q.method === 'GET' ? { items: [] } : { id: String(n++) });
    if (q.url === '/guilds/9/emojis') { if (q.method === 'GET') return send(emojis); assert.match(body.image, /^data:image\/png;base64,/); emojis.push({ name: body.name }); return send({}); }
    if (q.url.startsWith('/guilds/9/members?')) return send(people);
    if (q.url === '/guilds/9' && q.method === 'GET') return send({ id: '9', owner_id: '1' });
    if (q.url.endsWith('/commands') && q.method === 'GET') return send([{ name: 'link' }]);
    if (q.url === '/users/@me/guilds') return send([{ id: '8' }]);
    if (q.url === '/guilds/8') return send({ id: '8', owner_id: '2' });
    if (q.url === '/users/@me/channels') return send({ id: 'dm' + body.recipient_id });
    if (/^\/guilds\/\d+\/channels$/.test(q.url)) { if (q.method === 'GET') return send(channels); if (!body) return send({}); const c = { ...body, id: String(n++) }; channels.push(c); return send(c); }
    if (/^\/channels\/\d+$/.test(q.url) && q.method === 'PATCH') { Object.assign(channels.find(c => c.id === q.url.split('/')[2]), body); return send({}); }
    if (/messages\?limit/.test(q.url)) return send([{ id: '71', author: { id: '5' }, embeds: [{}] }, { id: '70', author: { id: APP }, embeds: [{}] }]);
    if (q.url === '/guilds/9' && q.method === 'PATCH') return send({ code: 50013 }, 403);
    if (/invites$/.test(q.url)) return send({ code: 'abc' });
    send({ id: String(n++) });
  });
}).listen(8791);
// Discord's gateway: says hello, wants to be told who it is, and tells about people who join
const emojis = [{ name: 'ai_tree' }, { name: 'mine' }], roles = [], given = new Set(), came = [], people = [{ user: { id: '1' }, roles: [] }, { user: { id: '21' }, roles: [] }, { user: { id: '22', bot: true }, roles: [] }]; let line = null, flags = 1 << 19, beats = 0;
const gate = new WebSocketServer({ port: 8793 }); gate.on('connection', ws => {
  line = ws; ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 1000 } }));
  ws.on('message', m => { const { op, d } = JSON.parse(m); if (op === 1) { beats++; return ws.send(JSON.stringify({ op: 11 })); } came.push([op, d]);
    if (op === 2 && d.intents & 2 && !(flags & 1 << 15)) return ws.close(4014);
    if (op === 2) ws.send(JSON.stringify({ op: 0, s: 1, t: 'READY', d: { session_id: 'S', resume_gateway_url: 'ws://127.0.0.1:8793' } })); if (op === 6) ws.send(JSON.stringify({ op: 0, s: 9, t: 'RESUMED', d: {} })); });
});
const joins = (id, guild = '9', bot = false) => line.send(JSON.stringify({ op: 0, s: 5, t: 'GUILD_MEMBER_ADD', d: { guild_id: guild, user: { id, bot } } }));
const store = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-bot-'));
fs.mkdirSync(store, { recursive: true }); fs.writeFileSync(path.join(store, 'micro.bin'), 'MZ-test');
spawnSync('npx', ['wrangler', 'r2', 'object', 'put', '"autoislands-micro/AutoIslands Micro.exe"', '--file', `"${path.join(store, 'micro.bin')}"`, '--local', '--persist-to', `"${store}"`], { shell: true });
const dev = spawn('npx', ['wrangler', 'dev', '--port', '8792', '--persist-to', store, '--var', 'PUBLIC_KEY:' + pub, '--var', 'DISCORD_API:http://127.0.0.1:8791', '--var', 'DISCORD_GATEWAY:ws://127.0.0.1:8793', '--var', 'DISCORD_BOT_TOKEN:fake'], { shell: true });
let out = ''; dev.stdout.on('data', d => out += d); dev.stderr.on('data', d => out += d);
let py; const stop = () => { for (const p of [dev, py]) if (p) spawnSync('taskkill', ['/pid', p.pid, '/T', '/F']); fake.close(); gate.close(); for (const c of gate.clients) c.terminate(); fs.rmSync(store, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
function legal(m) {
  if (!m || !m.components) return; assert(m.components.length <= 5, 'rows'); const ids = [];
  for (const line of m.components) { assert(line.type === 1 && line.components.length >= 1 && line.components.length <= 5);
    for (const c of line.components) { if (c.custom_id) { ids.push(c.custom_id); assert(c.custom_id.length <= 100); } else assert(c.style === 5 && c.url);
      if (c.type === 2) assert(c.label.length <= 80 && c.style >= 1 && c.style <= 5);
      if (c.type === 3) { assert(line.components.length === 1 && c.options.length >= 1 && c.options.length <= 25 && c.placeholder.length <= 150); assert(new Set(c.options.map(o => o.value)).size === c.options.length); assert(c.options.every(o => o.label && o.label.length <= 100 && (o.description === undefined || o.description.length <= 100)));
        const on = c.options.filter(o => o.default).length; assert(on <= (c.max_values ?? 1)); assert((c.max_values ?? 1) <= c.options.length); } } }
  assert.equal(new Set(ids).size, ids.length, 'the same id twice'); assert(m.content || (m.embeds && m.embeds.length), 'empty message');
}
const until = async (f, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error('waited too long for ' + what); await wait(60); } };
let turn = 0;
/** Sends what Discord would send. Gives back the message the person then sees, and [how] it was opened. */
async function send(it, { user = '7', guild = null, perms = '0', bad = false } = {}) {
  const token = 'tok' + ++turn, u = { id: user, username: 'tester', global_name: 'Tester' };
  const body = JSON.stringify({ token, channel_id: '555', app_permissions: '8', ...it, ...(guild ? { guild_id: guild, member: { user: u, permissions: perms } } : { user: u }) });
  const at = String(Math.floor(Date.now() / 1000)), sig = Buffer.from(await wc.subtle.sign('Ed25519', privateKey, Buffer.from(at + body + (bad ? 'x' : '')))).toString('hex');
  const r = await fetch(W + '/discord', { method: 'POST', body, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': at } });
  if (bad) return r.status;
  const first = await r.json(); if (first.type === 1 || first.type === 9) return first;
  const m = (await until(() => log.find(e => e.p.includes('/' + token + '/')), 'the answer to ' + JSON.stringify(it))).body;
  return { ...m, how: first.type, text: [m.content, ...(m.embeds || []).map(e => e.description)].filter(Boolean).join('\n'), ids: (m.components || []).flatMap(l => l.components.filter(c => !c.disabled).map(c => c.custom_id)) };
}
const cmd = async (name, options = {}, who = {}) => { const m = await send(name ? { type: 2, data: { name, options: Object.entries(options).map(([k, v]) => ({ name: k, value: v })) } } : { type: 1 }, who); return m.how ? (assert.equal(m.how, 5), m.text) : m; };
const press = (id, values, who) => send({ ...(who?.message ? { message: who.message, ...(who.at ? { channel_id: who.at } : {}) } : {}), type: 3, data: { custom_id: id, ...(values ? { values } : {}) } }, who);
const has = (m, start) => { const id = m.ids.find(i => i && i.startsWith(start)); assert(id, start + ' missing in ' + m.ids); return id; };
try {
  await until(() => fetch(W).then(r => r.ok, () => false), 'the worker', 40000);
  const r = await (await fetch(W + '/ready')).json(); assert(r.ready && r.add.includes(APP), JSON.stringify(r));
  const reg = log.filter(e => e.m === 'PUT').length; await fetch(W + '/ready'); assert.equal(log.filter(e => e.m === 'PUT').length, reg);
  assert(log.every(e => e.auth === 'Bot fake')); assert.equal(await cmd('status', {}, { bad: true }), 401); assert.deepEqual(await cmd(null), { type: 1 });
  console.log('commands registered once, forged commands refused');
  assert.match(await cmd('status'), /No PC is linked/); assert.match(await cmd('link', { code: 'WRONGONE' }), /isn't right/);
  assert.equal((await fetch(W + '/report', { method: 'POST', body: '{}', headers: { Authorization: 'Bearer ' + 'a'.repeat(16) + '.' + 'b'.repeat(64) } })).status, 401);
  py = spawn(path.join(macro, '.venv/Scripts/python.exe'), ['test_bot.py', '--with', W], { cwd: macro });
  let said = '', err = ''; py.stdout.on('data', d => said += d); py.stderr.on('data', d => err += d);
  const last = () => { const l = said.trim().split('\n').pop(); return l ? JSON.parse(l) : []; };
  await until(() => last()[0] && last()[3], 'a code'); const code = last()[0];
  assert.match(await cmd('status'), /No PC is linked/);
  assert.match(await cmd('link', { code: 'x' }), /isn't right/);
  assert.equal((await press('m:link:')).data.components[0].components[0].custom_id, 'code');
  assert.match((await send({ type: 5, data: { custom_id: 'm:code:', components: [{ components: [{ custom_id: 'code', value: ' ' + code.toLowerCase() }] }] } })).text, /Linked! Reports/); await until(() => last()[1] === 'Tester', 'the macro to hear it');
  assert.match(await cmd('link', { code }, { user: '8' }), /isn't right/);
  const reports = await until(() => { const l = log.filter(e => e.p === '/channels/dm7/messages'); return l.length >= 3 && l; }, 'the reports');
  assert.equal(reports[1].body.flags, 4096); assert.equal(reports[1].body.embeds[0].author.name, 'Alt 1'); assert.deepEqual(reports[1].body.allowed_mentions, { parse: [] });
  assert(reports[2].file && !reports[2].body.flags && reports[2].body.embeds[0].image); console.log('linked with the code, reports by DM, picture too, quiet unless it pings');
  assert.match(await cmd('start', { what: 'ores' }), /^did start ores \u2713x+/); assert.match(await cmd('status', {}, { user: '8' }), /No PC is linked/);
  assert.match(await cmd('status', { account: 'alt 1' }), /^did status/); assert.match(await cmd('status', { account: 'other' }), /no PC with that/);
  assert.match(await cmd('updates', { where: 'here' }, { guild: '9' }), /Only someone who can manage/);
  assert.match(await cmd('updates', { where: 'here', every: 10 }, { guild: '9', perms: '16' }), /this channel\. One every 10/); await until(() => last()[2] === '555', 'the new place');
  // the panel, the way a person would click through it
  let p = await press(has({ ids: reports[1].body.components[0].components.map(c => c.custom_id) }, 'r:open:')); assert.equal(p.how, 5);
  assert(!p.ids.some(i => i.startsWith('p:start:')) && /Alt 1$/.test(p.embeds[0].title), 'start is closed while it runs');
  p = await press(has(p, 'p:stop:')); assert.equal(p.how, 6); assert.match(p.content, /^did stop/); assert(!p.ids.some(i => i.startsWith('p:stop:')));
  p = await press(has(p, 'p:start:'), ['trees']); assert.match(p.content, /^did start trees/);
  p = await press(has(p, 'p:stop:')); assert.deepEqual(p.components[0].components[0].options.slice(6).map(o => [o.label, o.value]), [['Day', 'preset:Day'], ['Night 🌙', 'preset:Night 🌙']]);
  p = await press(has(p, 'p:start:'), ['preset:Night 🌙']); assert.match(p.content, /^did start preset:Night 🌙/);
  p = await press(has(p, 'p:baker:')); assert.match(p.embeds[0].description, /🍞 \*\*Honey Toast\*\* pays 106 · from \*\*100\*\*: tells you, asks before selling\n▫️ \*\*Cake\*\*  · no price set/);
  p = await press(has(p, 'p:bitem:'), ['Honey Toast']); assert.equal(p.components.length, 4); assert.equal(p.components[1].components[0].options.find(o => o.default).value, 'ask');
  { const f = await press(has(p, 'm:price:')); assert.equal(f.data.title, 'Honey Toast'); assert.equal(f.data.components.length, 1);
    const id = f.data.custom_id; const said = await send({ type: 5, data: { custom_id: id, components: [{ components: [{ custom_id: 'price', value: '1,250' }] }] } });
    assert.match(said.text, /did baker Honey Toast 1250/); assert.equal(said.how, 6);
    assert.match((await send({ type: 5, data: { custom_id: id, components: [{ components: [{ custom_id: 'price', value: 'lots' }] }] } })).text, /as a number/); }
  p = await press(has(p, 'p:btell:')); assert.match(p.content, /did baker Honey Toast/); p = await press(has(p, 'p:bsell:'), ['auto']); assert.match(p.content, /did baker Honey Toast/);
  assert.match(await cmd('baker'), /Honey Toast\*\* pays 106/);
  { const wants = log.find(e => /^The baker pays/.test(e.body?.embeds?.[0]?.title?.replace(/^\S+ /, '') || '') || /The baker pays/.test(e.body?.embeds?.[0]?.title || '')).body, ids = wants.components.flatMap(r => r.components.map(c => c.custom_id));
    const yes = ids.find(i => i.startsWith('p:sellyes:')); assert.match(yes, /:106:Honey Toast$/); assert(!wants.flags, 'it pings');
    const other = await press(yes, undefined, { user: '8', message: wants }); assert(other.ids.includes(yes), "someone else can't answer or remove it");
    const mine = await press(yes, undefined, { message: wants }); assert.match(mine.embeds[0].description, /did sell Honey Toast 106 True/); assert(!mine.ids.includes(yes));
    assert.match((await press(ids.find(i => i.startsWith('p:sellno:')), undefined, { message: wants })).embeds[0].description, /did sell Honey Toast 106 False/); }
  console.log('baker: prices, the price form, telling and selling; the sell question only listens to its owner');
  p = await press(has(p, 'p:open:'));
  p = await press(has(p, 'p:perms:')); assert.match(p.embeds[0].description, /🟢 On.*\*\*May build:\*\* `Bob_77`$/s); assert(!/bad name/.test(p.embeds[0].description));
  p = await press(has(p, 'p:permson:')); assert.match(p.content, /^did perms/); p = await press(has(p, 'p:permsall:')); assert.match(p.content, /^did perms/);
  p = await press(has(p, 'p:permsgone:'), ['Bob_77']); assert.match(p.content, /^did perms Bob_77 gone/);
  { const f = await press(has(p, 'm:perms:')); assert.equal(f.data.title, 'Who may build?'); const form = { type: 5, data: { custom_id: f.data.custom_id, components: [{ components: [{ custom_id: 'name', value: '@Zoe10' }] }] } };
    const said = await send(form); assert.match(said.text, /did perms @Zoe10 /); assert.equal(said.how, 6); assert.match((await send(form, { user: '8' })).text, /No PC is linked/); }
  assert.match(await cmd('perms', { add: 'Zoe10', remove: '@Bob_77' }), /did perms Zoe10 [^]*did perms Bob_77 gone[^]*May build/); assert.match(await cmd('perms'), /May build/);
  console.log('auto perms: on and off, everyone, adding and removing names, only by its owner');
  p = await press(has(p, 'p:open:'));
  p = await press(has(p, 'p:settings:')); assert.equal(p.components.length, 4);
  assert(!p.components[0].components[0].options.some(o => o.value === 'here') || p.components[0].components[0].options.find(o => o.value === 'here').default);
  p = await press(has(p, 'p:every:'), ['15']); assert.match(p.content, /^did every 15/); { const o = p.components.flatMap(l => l.components).find(c => c.custom_id?.startsWith('p:pings:')).options; assert.deepEqual([o.length, o.filter(x => x.default).map(x => x.value + x.description)], [Object.keys((await import('../src/panel.js')).PINGS).length, ['ironEvery 10']]); }
  p = await press(has(p, 'p:pings:'), []); assert.match(p.content, /^did set/);
  p = await press(has(p, 'p:place:'), ['dm']); assert.match(p.content, /your DMs/); await until(() => last()[2] === 'dm', 'reports back in DMs');
  p = await press(has(p, 'p:unlink:')); assert.match(p.text, /Forget this PC/); p = await press(has(p, 'p:settings:'));
  const theirs = await press(p.ids[0].replace('p:place', 'r:stop'), undefined, { user: '8' }); assert.match(theirs.text, /No PC is linked/); assert.equal(theirs.ids[0], 'm:link:');
  assert.match(await cmd('controls'), /^did status/);
  console.log('panel: start, stop, settings, pings, places and going back, all by clicking; not for others');
  // the live screen: one DM that keeps changing
  const at0 = log.length, dm = m => log.slice(at0).filter(e => e.m === m && e.p.startsWith('/channels/dm7/messages')), frames = () => dm('PATCH').filter(e => e.file && e.body.embeds[0].image?.url === 'attachment://screen.jpg');
  assert.match(await cmd('screen', {}, { guild: '9' }), /Live in your DMs: https:\/\/discord\.com\/channels\/@me\/dm7\/\d+/); await until(() => frames().length >= 3, 'three pictures');
  const first = dm('POST')[0].body, id = frames()[0].p.split('/').pop(); assert(frames().every(e => e.p.endsWith('/' + id) && e.body.attachments[0].filename === 'screen.jpg')); assert.match(first.embeds[0].title, /Roblox/);
  const seen = frames().pop().body, sel = seen.components.flatMap(l => l.components).find(c => c.type === 3); assert.deepEqual(sel.options.map(o => o.value), ['game', '1', '2']);
  const click = (cid, v) => press(cid, v, { message: { id }, at: 'dm7' }); assert.match((await click(sel.custom_id, ['1'])).embeds[0].title, /Screen 1/); await until(() => dm('PATCH').some(e => /Nothing to see/.test(e.body.embeds[0].description)), 'the other screen');
  const no = await click(sel.custom_id, ['2']); assert.equal(no.content, 'first tick it'); assert.match(no.embeds[0].title, /Screen 1/, 'it stays with what it showed');
  assert.match((await press(sel.custom_id, ['1'], { user: '8', message: { id } })).text, /No PC is linked/);
  const off = await click(sel.custom_id.replace('look', 'lookoff')); assert.match(off.text, /Not watching/); await wait(900); const count = dm('PATCH').length; await wait(1300); assert.equal(dm('PATCH').length, count, 'no pictures after stopping');
  assert.match((await click(has(off, 'p:look:'))).embeds[0].title, /Roblox/); const more = frames().length; await until(() => frames().length > more, 'pictures again'); assert.match(await cmd('screen', { show: 'off' }), /Stopped watching/); assert.match(await cmd('screen', { show: 'off' }), /Nothing was live/);
  assert.equal((await fetch(W + '/screen', { method: 'POST', body: new Uint8Array([255, 216, 1]), headers: { Authorization: 'Bearer ' + 'a'.repeat(16) + '.' + 'b'.repeat(64) } }).then(r => r.json())).on, false);
  console.log('live screen: in the DMs only, changes, switches, stops, not for others');
  // someone else's server
  const posted = () => log.filter(e => e.m === 'POST' && e.p === '/channels/555/messages' && e.body.embeds && /Your controls/.test(e.body.embeds[0].title)).length;
  const setupAs = (who, more = {}) => send({ type: 2, data: { name: 'setup' }, ...more }, who).then(m => m.text);
  assert.match(await setupAs({ guild: '8', user: '3', perms: '0' }), /Only someone who can manage/); assert.match(await setupAs({ guild: '8', user: '3', perms: '32' }, { app_permissions: '1024' }), /can't write in this channel/); assert.equal(posted(), 0);
  assert.match(await setupAs({ guild: '8', user: '3', perms: '32' }, { authorizing_integration_owners: { 0: '8' } }), /Everyone here can use the buttons/); assert.equal(posted(), 1);
  const away = await send({ type: 2, data: { name: 'updates', options: [{ name: 'where', value: 'here' }] }, authorizing_integration_owners: { 1: '7' } }, { guild: '77', perms: '8' }); assert.match(away.text, /not in this server yet[^]*oauth2\/authorize\?client_id=\d+\)/);
  assert.match(await cmd('setup', {}, { guild: '9', user: '1' }), /Made 12 channels[^]*discord\.gg\/abc/);
  assert.equal(channels.filter(c => c.type === 4).length, 3); assert.match(await cmd('setup', {}, { guild: '9', user: '1' }), /already there/); assert.equal((await (await fetch(W + '/ready')).json()).server, '9');
  // how the server looked before (/ready dressed it just now, so undo that), with a channel of the owner's own
  assert(channels.some(c => c.name === '👋┃welcome') && log.some(e => e.p === '/users/@me' && e.m === 'PATCH' && e.body.avatar.startsWith('data:image/png')));
  assert(log.some(e => e.m === 'PATCH' && /\/channels\/\d+\/messages\/70$/.test(e.p) && !JSON.stringify(e.body).includes('undefined')) && !log.some(e => /messages\/71$/.test(e.p)), 'only its own messages');
  assert.match((await (await fetch(W + '/ready')).json()).lookFailed, /^server picture: 50013$/);
  assert.match(await cmd('setup', {}, { guild: '8', user: '1', perms: '8' }), /Everyone here can use/, 'the owner in another server'); assert.equal((await (await fetch(W + '/ready')).json()).server, '9', 'home stays home');
  const { bare, dress } = await import('../src/server.js'), mock = [{ id: 'a', type: 4, name: 'Start here' }, { id: 'b', type: 0, name: 'show-your-island' }, { id: 'c', type: 0, name: 'my-own' }, { id: 'd', type: 0, name: '📜┃rules' }], did = [];
  await dress(async (m, p, b) => { if (m === 'PATCH') did.push([p, b.name]); return /channels$/.test(p) ? mock : []; }, '9', APP);
  assert.deepEqual(did.filter(d => d[1]), [['/channels/a', '━━ 🏝️ START HERE ━━'], ['/channels/b', '📸┃show-your-island']]); assert.equal(bare('📸┃show-your-island'), 'show-your-island');
  const lock = name => channels.find(c => c.name === name).permission_overwrites; assert.deepEqual(['📜┃rules', '📥┃download'].map(c => [6n, 11n, 35n, 36n, 38n].every(b => BigInt(lock(c)[0].deny) >> b & 1n)), [true, true]); assert.equal(BigInt(lock('👋┃welcome')[0].deny) >> 6n & 1n, 0n); assert(!channels.find(c => c.name === '💬┃chat').permission_overwrites);
  assert(log.filter(e => e.m === 'PUT' && /\/channels\/\d+\/permissions\/9$/.test(e.p) && BigInt(e.body.deny) >> 6n & 1n).length >= 2, 'channels that were there are locked too');
  // the bot loses the channel where the reports go: on in the DMs, and it says so
  const mine = await (await fetch(W + '/pair', { method: 'POST' })).json(), tell = () => fetch(W + '/report', { method: 'POST', body: JSON.stringify({ title: 'Still running', running: true }), headers: { Authorization: 'Bearer ' + mine.key } }).then(r => r.status);
  assert.match(await cmd('link', { code: mine.code }, { user: '60' }), /Linked!/); assert.match(await cmd('updates', { where: 'here' }, { guild: '8', user: '60', perms: '16' }), /this channel/); assert.equal(await tell(), 200);
  const dms = () => log.filter(e => e.m === 'POST' && e.p === '/channels/dm60/messages').map(e => e.body), had = dms().length; refuse.add('/channels/555/messages');
  assert.equal(await tell(), 200); assert(dms().slice(had).some(b => /can't write in <#555>/.test(b.content || '')) && dms().slice(had).some(b => b.embeds)); const all = dms().length; assert.equal(await tell(), 200); assert.equal(dms().length, all, 'then the same card goes on'); refuse.clear();
  console.log('orders reach only your own PC, channel needs permission, server built once');
  // ideas and feedback, by button
  assert.equal(channels.find(c => c.name === '📬┃inbox').permission_overwrites[0].deny, String(1n << 10n));
  const idea = await press('m:idea:'); assert.equal(idea.data.custom_id, 'm:idea:'); const fill = (id, said, who) => send({ type: 5, data: { custom_id: id, components: Object.entries(said).map(([custom_id, value]) => ({ components: [{ custom_id, value }] })) } }, who);
  assert.match((await fill('m:idea:', { title: 'More potatoes', text: '' })).text, /Posted in <#/); assert(log.some(e => /threads$/.test(e.p) && e.body.name === 'More potatoes'));
  assert.equal((await cmd('feedback', {}, { user: '44' })).includes('Suggest an idea'), true); const stars = await press('r:rate:'); assert.equal((await press(stars.ids[4])).data.custom_id, 'm:feedback:5'); assert.match((await fill('m:feedback:5', { text: 'nice' })).text, /Thank you/);
  const help = await fill('m:ticket:', { title: 'Broken', text: 'x', version: '1.0.2' }, { user: '44' }); assert.match(help.text, /Your ticket/); assert(log.some(e => /threads$/.test(e.p) && e.body.type === 12));
  console.log('ideas, tickets and feedback reach the server');
  const { FREE_NOW } = await import('../src/micro.js');
  // Micro: only for who has it, and only the owner hands it out
  if (!FREE_NOW) assert.match(await cmd('micro', {}, { user: '44' }), /don't have Micro/); assert.match(await cmd('micro', { to: '44' }, { user: '44' }), /Only the maker/); assert.match((await press('r:buymicro:', undefined, { user: '44' })).text ?? '', FREE_NOW ? /free for now/ : /private chat/); assert.equal(await (await fetch(W + '/micro/free/0')).text(), String(FREE_NOW)); const dl = await fetch(W + '/micro/download'); assert.equal(dl.status, FREE_NOW ? 200 : 404); if (FREE_NOW) { assert.equal(await dl.text(), 'MZ-test'); assert.match(dl.headers.get('content-disposition'), /AutoIslands Micro\.exe/); }
  assert.match(await cmd('micro', { to: '44' }, { user: '1' }), /has Micro now/); const sent = log.length; assert.match(await cmd('micro', {}, { user: '44' }), /AutoIslands Micro[^]*Turn on/); assert(log.slice(sent).some(e => e.m === 'PATCH' && e.file), 'the file came along');
  console.log('Micro: asked for, handed over by the owner, downloaded');
  // roles, online, and people who join
  const now = await (await fetch(W + '/ready')).json();
  assert.deepEqual(roles.map(x => x.name), ['👑 Owner', '🛡️ Moderator', '🧪 Tester', '🌴 Member', '🖥️ Micro', '🔗 Linked', '🤖 Bot'], JSON.stringify(now)); assert(roles.every(x => x.permissions === '0')); assert.equal(flags, 1 << 19 | 1 << 15);
  await until(async () => (await (await fetch(W + '/ready')).json()).bot === 'online', 'the bot to be online');
  const hi = came.filter(c => c[0] === 2).pop()[1]; assert.equal(hi.presence.status, 'online'); assert.equal(hi.intents, 3); assert.equal(hi.token, 'fake');
  await until(() => given.has('🌴 Member 1') && given.has('🌴 Member 21'), 'the people who were there already'); assert(given.has('👑 Owner 1') && given.has('🔗 Linked 7') && !given.has('🌴 Member 22'), [...given].join());
  await until(() => given.has('🤖 Bot 22'), 'the bot role'); assert.equal(emojis.length, 18); assert.equal(new Set(emojis.map(e => e.name)).size, 18); assert(emojis.every(e => /^\w{2,32}$/.test(e.name)));
  joins('31'); await until(() => given.has('🌴 Member 31'), 'the new person'); joins('32', '8'); joins('33', '9', true);
  line.close(4000); const before = came.length; await until(() => came.slice(before).some(c => c[0] === 6 && c[1].session_id === 'S' && c[1].seq === 5), 'it to come back', 20000); joins('34'); await until(() => given.has('🌴 Member 34'), 'someone after it came back'); await until(() => given.has('🤖 Bot 33'), 'a bot that joins');
  await until(() => beats > 2, 'heartbeats'); assert(!given.has('🌴 Member 32') && !given.has('🌴 Member 33')); assert.equal(roles.length, 7); assert.deepEqual((await (await fetch(W + '/ready')).json()).botRoles, ['🤖 Bot']); assert.equal((await (await fetch(W + '/ready')).json()).hearsJoins, true);
  console.log('seven roles, 17 emojis, online, Member for everyone who joins and Bot for bots, comes back after a dropped connection');
  await cmd('rejoin'); await until(() => py.exitCode !== null, 'the macro to close'); assert.equal(err, '');
  await wait(300); assert.match(await cmd('status'), /isn't running on that PC/); assert.match(await cmd('unlink'), /Unlinked/); assert(!given.has('🔗 Linked 7')); assert.match(await cmd('status'), /No PC/);
  { const call = async (path, key, body = {}) => { const r = await fetch(W + path, { method: 'POST', body: JSON.stringify(body), headers: key ? { Authorization: 'Bearer ' + key } : {} }); return [r.status, await r.json()]; };
    const [, first] = await call('/pair'); assert.equal((await call('/join', first.key, { name: 'x' }))[0], 409); assert.equal((await call('/join', 'a'.repeat(16) + '.' + 'b'.repeat(64)))[0], 409);
    assert.match(await cmd('link', { code: first.code }, { user: '70' }), /Linked/);
    const [ok, second] = await call('/join', first.key, { name: 'SlimeAlt' }); assert.equal(ok, 200); assert.notEqual(second.key, first.key);
    assert.match(await cmd('status', {}, { user: '70' }), /SlimeAlt/); assert.match(await cmd('status', { account: 'slimealt' }, { user: '70' }), /isn't running/); assert.match(await cmd('status', {}, { user: '71' }), /No PC/);
    assert.equal((await call('/report', second.key, { title: 'Hello', name: 'SlimeAlt' }))[0], 200);
    for (let i = 0; i < 3; i++) await call('/join', first.key, { name: 'n' + i }); assert.equal((await call('/join', first.key))[0], 409, 'five at most');
    console.log('another account on a linked PC joins the same person, with its own key'); }
  let codes = 0; for (let i = 0; i < 12; i++) if (/Too many/.test(await cmd('link', { code: 'AAAAAAAA' }))) codes++; assert(codes >= 2);
  assert.deepEqual(wrong, []); console.log('says when the PC is off, unlinks, stops people guessing codes\nall fine');
} catch (e) { console.error(e, '\n--- worker\n' + out.slice(-2500)); process.exitCode = 1; } finally { stop(); }
