// The whole chain on this PC: a fake Discord that signs commands, the real worker (wrangler dev), and the macro's real bot.py.
// Run: node test/bot.test.mjs <folder of the macro>
import http from 'node:http'; import { spawn, spawnSync } from 'node:child_process'; import assert from 'node:assert'; import { webcrypto as wc } from 'node:crypto'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os';
const macro = process.argv[2], W = 'http://127.0.0.1:8792', APP = '882957622683271199', wait = ms => new Promise(d => setTimeout(d, ms));
const { publicKey, privateKey } = await wc.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const pub = Buffer.from(await wc.subtle.exportKey('raw', publicKey)).toString('hex');
const log = [], channels = [], refuse = new Set(); let n = 100;
const fake = http.createServer((q, s) => {
  const parts = []; q.on('data', d => parts.push(d)); q.on('end', () => {
    const raw = Buffer.concat(parts), t = q.headers['content-type'] || ''; let body = null, file = false;
    if (t.startsWith('multipart')) { const x = raw.toString('latin1'); body = JSON.parse(x.match(/\r\n\r\n(\{.*?\})\r\n--/s)[1]); file = x.includes('items.png'); } else if (raw.length) body = JSON.parse(raw);
    const e = { m: q.method, p: q.url, body, file, auth: q.headers.authorization }; log.push(e);
    const send = (d, c = 200) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(d)); };
    if (refuse.has(q.url)) return send({ code: 50007 }, 403);
    if (q.url === '/applications/@me') return send({ id: APP, owner: { id: '1' } });
    if (q.url.endsWith('/commands') && q.method === 'GET') return send([{ name: 'link' }]);
    if (q.url === '/users/@me/guilds') return send([{ id: '8' }]);
    if (q.url === '/guilds/8') return send({ id: '8', owner_id: '2' });
    if (q.url === '/users/@me/channels') return send({ id: 'dm' + body.recipient_id });
    if (/^\/guilds\/\d+\/channels$/.test(q.url)) { if (q.method === 'GET') return send(channels); const c = { ...body, id: String(n++) }; channels.push(c); return send(c); }
    if (/invites$/.test(q.url)) return send({ code: 'abc' });
    send({ id: String(n++) });
  });
}).listen(8791);
const store = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-bot-'));
const dev = spawn('npx', ['wrangler', 'dev', '--port', '8792', '--persist-to', store, '--var', 'PUBLIC_KEY:' + pub, '--var', 'DISCORD_API:http://127.0.0.1:8791', '--var', 'DISCORD_BOT_TOKEN:fake'], { shell: true });
let out = ''; dev.stdout.on('data', d => out += d); dev.stderr.on('data', d => out += d);
let py; const stop = () => { for (const p of [dev, py]) if (p) spawnSync('taskkill', ['/pid', p.pid, '/T', '/F']); fake.close(); fs.rmSync(store, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
const until = async (f, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error('waited too long for ' + what); await wait(60); } };
let turn = 0;
async function cmd(name, options = {}, { user = '7', guild = null, perms = '0', bad = false } = {}) {
  const token = 'tok' + ++turn, u = { id: user, username: 'tester', global_name: 'Tester' };
  const body = JSON.stringify({ type: name ? 2 : 1, token, data: { name, options: Object.entries(options).map(([k, v]) => ({ name: k, value: v })) }, channel_id: '555', app_permissions: '8', ...(guild ? { guild_id: guild, member: { user: u, permissions: perms } } : { user: u }) });
  const at = String(Math.floor(Date.now() / 1000)), sig = Buffer.from(await wc.subtle.sign('Ed25519', privateKey, Buffer.from(at + body + (bad ? 'x' : '')))).toString('hex');
  const r = await fetch(W + '/discord', { method: 'POST', body, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': at } });
  if (bad || !name) return bad ? r.status : r.json();
  assert.deepEqual(await r.json(), { type: 5, data: { flags: 64 } });
  return (await until(() => log.find(e => e.p.includes('/' + token + '/')), 'the answer to /' + name)).body.content;
}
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
  assert.match(await cmd('link', { code: ' ' + code.toLowerCase() }), /^Linked!/); await until(() => last()[1] === 'Tester', 'the macro to hear it');
  assert.match(await cmd('link', { code }, { user: '8' }), /isn't right/);
  const reports = await until(() => { const l = log.filter(e => e.p === '/channels/dm7/messages'); return l.length >= 3 && l; }, 'the reports');
  assert.equal(reports[1].body.flags, 4096); assert.equal(reports[1].body.embeds[0].author.name, 'Alt 1'); assert.deepEqual(reports[1].body.allowed_mentions, { parse: [] });
  assert(reports[2].file && !reports[2].body.flags && reports[2].body.embeds[0].image); console.log('linked with the code, reports by DM, picture too, quiet unless it pings');
  assert.match(await cmd('start', { what: 'ores' }), /^did start ores \u2713x+$/); assert.match(await cmd('status', {}, { user: '8' }), /No PC is linked/);
  assert.match(await cmd('status', { account: 'alt 1' }), /^did status/); assert.match(await cmd('status', { account: 'other' }), /No PC/);
  assert.match(await cmd('updates', { where: 'here' }, { guild: '9' }), /Only someone who can manage/);
  assert.match(await cmd('updates', { where: 'here', every: 10 }, { guild: '9', perms: '16' }), /this channel\. One every 10/); await until(() => last()[2] === '555', 'the new place');
  assert.match(await cmd('setup', {}, { guild: '9', perms: '8' }), /Only the bot's owner/); assert.match(await cmd('setup', {}, { guild: '9', user: '1' }), /Made 8 channels[^]*discord\.gg\/abc/);
  assert.equal(channels.filter(c => c.type === 4).length, 3); assert.match(await cmd('setup', {}, { guild: '9', user: '1' }), /already there/); assert.equal((await (await fetch(W + '/ready')).json()).server, '9');
  console.log('orders reach only your own PC, channel needs permission, server built once');
  assert.match(await cmd('stop'), /^did stop/); await until(() => py.exitCode !== null, 'the macro to close'); assert.equal(err, '');
  await wait(300); assert.match(await cmd('status'), /isn't running on that PC/); assert.match(await cmd('unlink'), /Unlinked/); assert.match(await cmd('status'), /No PC/);
  let codes = 0; for (let i = 0; i < 12; i++) if (/Too many/.test(await cmd('link', { code: 'AAAAAAAA' }))) codes++; assert(codes >= 2);
  console.log('says when the PC is off, unlinks, stops people guessing codes\nall fine');
} catch (e) { console.error(e, '\n--- worker\n' + out.slice(-2500)); process.exitCode = 1; } finally { stop(); }
