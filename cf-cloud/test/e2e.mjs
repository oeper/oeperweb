// End-to-end test of the control plane against a local `wrangler dev`, with a pretend host.
//   cd cf-cloud && npm run dev      (in one terminal)
//   npm test                        (in another; needs Node 22+)
import assert from 'node:assert/strict';

import { OWNER_EMAILS } from '../../cf-ai-worker/src/auth.js';
const API = process.env.API || 'http://127.0.0.1:8790';
const OWNER = OWNER_EMAILS[0]; // TEST_AUTH only works on localhost
const stamp = Date.now().toString(36);
const friend = `friend-${stamp}@example.com`;

async function call(who, method, path, body) {
  const headers = who.startsWith('ock_') ? { Authorization: 'Bearer ' + who } : who ? { Authorization: 'Test ' + who } : {};
  const res = await fetch(API + '/v1/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
}
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]} -> ${r.status} ${r.data.error}`); return r.data; };
const refused = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[1]} ${a[2]} should be ${status}, was ${r.status}`); return r.data; };
const once = (ws, type) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timed out waiting for ' + type)), 8000);
  ws.addEventListener(type, e => { clearTimeout(t); resolve(e); }, { once: true });
});

/** A pretend host agent: says yes to everything and echoes what a viewer sends. */
function host(token, info) {
  const ws = new WebSocket(API.replace('http', 'ws') + '/v1/agent');
  const seen = [];
  ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'hello', token, info, running: [] })));
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    seen.push(m);
    if (m.type !== 'cmd') return;
    if (m.action === 'open') {
      const relay = new WebSocket(`${API.replace('http', 'ws')}/v1/relay?s=${m.session}&side=host&t=${m.ticket}`);
      relay.binaryType = 'arraybuffer';
      relay.addEventListener('message', ev => {
        if (ev.data === '{"relay":"peer"}') relay.send(new TextEncoder().encode('RFB 003.008\n'));
        else relay.send(ev.data);
      });
    }
    ws.send(JSON.stringify({ type: 'result', id: m.id, ok: true }));
  });
  return { ws, seen, welcome: new Promise((resolve, reject) => { ws.addEventListener('message', resolve, { once: true }); ws.addEventListener('close', e => reject(new Error('closed ' + e.code)), { once: true }); }) };
}

// who may come in
await refused(401, '', 'GET', 'me');
await refused(403, friend, 'GET', 'instances');
assert.equal((await ok(friend, 'GET', 'me')).allowed, false);
assert.equal((await ok(OWNER, 'GET', 'me')).owner, true);

// a host
const { host: made, token } = await ok(OWNER, 'POST', 'hosts', { name: 'test ' + stamp });
assert.match(token, /^och_/);
await refused(400, OWNER, 'POST', 'hosts', { name: '  ' });
const bad = host('och_wrong', {});
await assert.rejects(bad.welcome, /closed 4001/);
const agent = host(token, { os: 'test', desktop: 'process', phones: [{ serial: 'emulator-1', model: 'Pretend', android: '16' }] });
await agent.welcome;
let hosts = (await ok(OWNER, 'GET', 'hosts')).hosts;
assert.equal(hosts.find(h => h.id === made.id).online, true);
// a host that does not wall desktops off can never be shared
await refused(400, OWNER, 'PATCH', 'hosts/' + made.id, { shared: true });

// an instance, its life and a session through the relay
const { instance } = await ok(OWNER, 'POST', 'instances', { name: 'desk', kind: 'desktop', host: made.id, size: 'medium' });
assert.equal(instance.status, 'stopped');
assert.equal(instance.config.width, 1600);
await refused(409, OWNER, 'POST', `instances/${instance.id}/connect`);
assert.equal((await ok(OWNER, 'POST', `instances/${instance.id}/start`)).instance.status, 'running');
const session = await ok(OWNER, 'POST', `instances/${instance.id}/connect`);
const url = `${API.replace('http', 'ws')}/v1/relay?s=${session.session}&side=client&t=${session.ticket}`;
const viewer = new WebSocket(url);
viewer.binaryType = 'arraybuffer';
let frame = await once(viewer, 'message');
assert.equal(new TextDecoder().decode(frame.data), 'RFB 003.008\n');
viewer.send(new TextEncoder().encode('hello desktop'));
frame = await once(viewer, 'message');
assert.equal(new TextDecoder().decode(frame.data), 'hello desktop');
const again = new WebSocket(url); // a ticket works once
await once(again, 'error');
viewer.close();

// a phone
const { instance: phone } = await ok(OWNER, 'POST', 'instances', { name: 'phone', kind: 'phone', host: made.id });
assert.equal(phone.config.serial, 'emulator-1');
await refused(409, OWNER, 'POST', 'instances', { name: 'phone 2', kind: 'phone', host: made.id });

// somebody else: desktops only, only on walled-off hosts that are shared
await ok(OWNER, 'PUT', 'access/' + friend, { instances: 1, hours: 5 });
assert.deepEqual((await ok(friend, 'GET', 'hosts')).hosts, []);
await refused(403, friend, 'POST', 'instances', { name: 'x', kind: 'phone' });
await refused(409, friend, 'POST', 'instances', { name: 'x', kind: 'desktop', host: made.id });
await refused(404, friend, 'POST', `instances/${instance.id}/connect`);
await refused(403, friend, 'POST', 'hosts', { name: 'mine' });
await refused(403, friend, 'GET', 'access/x').catch(() => refused(404, friend, 'GET', 'access'));
const boxed = await ok(OWNER, 'POST', 'hosts', { name: 'boxed ' + stamp });
const agent2 = host(boxed.token, { os: 'test', desktop: 'container', phones: [] });
await agent2.welcome;
await ok(OWNER, 'PATCH', 'hosts/' + boxed.host.id, { shared: true });
const theirs = (await ok(friend, 'POST', 'instances', { name: 'x', kind: 'desktop', host: 'auto', idleMinutes: 0 })).instance;
assert.equal(theirs.host, boxed.host.id);
assert.equal(theirs.config.idleMinutes, 30, 'only owners may switch idle stopping off');
await refused(400, friend, 'POST', 'instances', { name: 'y', kind: 'desktop' });
await ok(friend, 'POST', `instances/${theirs.id}/start`);
assert.equal((await ok(friend, 'GET', 'instances')).instances.length, 1);

// API keys act as the person who made them
const { key } = await ok(friend, 'POST', 'keys', { label: 'cli' });
assert.equal((await ok(key, 'GET', 'me')).email, friend);
await ok(OWNER, 'DELETE', 'access/' + friend);
await refused(401, key, 'GET', 'me');
await refused(403, friend, 'GET', 'instances');

// the host going away, then cleaning up
agent2.ws.close();
await new Promise(r => setTimeout(r, 500));
assert.equal((await ok(OWNER, 'GET', `instances/${theirs.id}`)).instance.status, 'offline');
await refused(409, OWNER, 'DELETE', `instances/${theirs.id}`);
await ok(OWNER, 'DELETE', `instances/${theirs.id}?force=1`);
assert.equal((await ok(OWNER, 'POST', `instances/${instance.id}/stop`)).instance.status, 'stopped');
await refused(409, OWNER, 'DELETE', 'hosts/' + made.id);
await ok(OWNER, 'DELETE', `instances/${instance.id}`);
await ok(OWNER, 'DELETE', `instances/${phone.id}`);
await ok(OWNER, 'DELETE', 'hosts/' + made.id);
await ok(OWNER, 'DELETE', 'hosts/' + boxed.host.id);
assert.ok((await ok(OWNER, 'GET', 'activity')).activity.length > 5);
assert.ok(agent.seen.some(m => m.action === 'start'));

console.log('oeper cloud control plane: all checks passed');
process.exit(0);
