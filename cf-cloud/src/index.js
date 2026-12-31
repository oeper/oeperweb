// oeper cloud API (cloud-api.oeper.dev).
//
//   /v1/agent            WebSocket: a host's agent (cloud-agent/agent.mjs) signs in with its host token and waits for work
//   /v1/relay?s=&side=&t=  WebSocket: one desktop/phone session, browser on one side and the host on the other (one-time tickets)
//   /v1/...              JSON API used by oeper.dev/cloud: Firebase sign-in, or an API key made in the console
//
// Who may use it: the owners, and people they add under Access (desktops only, and only on hosts that isolate them).
import { userFromRequest } from '../../cf-ai-worker/src/auth.js';
import { sha256 } from './util.js';
export { Control } from './control.js';
export { Relay } from './relay.js';

// sign-in travels in a header, never a cookie, so a local test page on any port is harmless
const allowedOrigin = o => o === 'https://oeper.dev' || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o);

function cors(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !allowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (data, status, request) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(request) },
});
export const controlOf = env => env.CONTROL.get(env.CONTROL.idFromName('main'));

async function caller(request, env) {
  const h = request.headers.get('Authorization') || '';
  const key = /^Bearer (ock_[A-Za-z0-9_-]{20,})$/.exec(h);
  if (key) return controlOf(env).keyUser(await sha256(key[1]));
  const u = await userFromRequest(request, env);
  return u && { email: u.email };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) });
    const upgrade = (request.headers.get('Upgrade') || '').toLowerCase() === 'websocket';
    try {
      if (url.pathname === '/v1/agent') return upgrade ? controlOf(env).fetch(request) : json({ error: 'WebSocket only.' }, 426, request);
      if (url.pathname === '/v1/relay') {
        const session = url.searchParams.get('s') || '';
        if (!upgrade || !/^[0-9a-f]{32}$/.test(session)) return json({ error: 'Bad session.' }, 400, request);
        return env.RELAY.get(env.RELAY.idFromName(session)).fetch(request);
      }
      if (!url.pathname.startsWith('/v1/')) return new Response('oeper cloud is running.', { headers: cors(request) });

      const who = await caller(request, env);
      if (!who) return json({ error: 'Sign in first.' }, 401, request);
      let body = {};
      if (request.method !== 'GET' && request.method !== 'DELETE') {
        const text = await request.text();
        if (text.length > 16_000) return json({ error: 'Too much data.' }, 413, request);
        try { body = text ? JSON.parse(text) : {}; } catch { return json({ error: 'That is not JSON.' }, 400, request); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'That is not an object.' }, 400, request);
      }
      const parts = url.pathname.slice(4).split('/').filter(Boolean).map(decodeURIComponent);
      const r = await controlOf(env).api(who.email, request.method, parts, body, Object.fromEntries(url.searchParams));
      return json(r.data, r.status, request);
    } catch (e) {
      console.log('cloud error', e && e.stack || String(e));
      return json({ error: 'Something went wrong.' }, 500, request);
    }
  },
};
