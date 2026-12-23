// A narrow door to Hugging Face's public LiteRT community models, for people whose network can't reach huggingface.co (it is blocked in
// mainland China, which left the epic AI app's model download stuck at 0 MB). oeper+ members and owners only, and only these paths:
//   GET /api/hf/api/models                                  the list (author is forced to litert-community)
//   GET /api/hf/api/models/litert-community/<repo>/tree/main   the files of one model
//   GET /api/hf/litert-community/<repo>/resolve/<rev>/<file>.litertlm   the model file itself (Range requests work: downloads resume)
// Nothing is stored; the answer is streamed straight through, so it costs the worker no memory and (being a pass-through) next to no CPU.

const REPO = /^[A-Za-z0-9._-]{1,120}$/;
const REV = /^(main|[0-9a-f]{40})$/;
const FILE = /^[A-Za-z0-9._\-\/]{1,200}\.litertlm$/;

export function hfTarget(rest, search) {
  if (rest === 'api/models') {
    const q = new URLSearchParams(search);
    const out = new URLSearchParams({ author: 'litert-community', limit: String(Math.min(40, Math.max(1, parseInt(q.get('limit') || '40', 10) || 40))), sort: 'downloads', direction: '-1' });
    const s = (q.get('search') || '').slice(0, 60);
    if (s) out.set('search', s);
    return 'https://huggingface.co/api/models?' + out.toString();
  }
  let m = rest.match(/^api\/models\/litert-community\/([^\/]+)\/tree\/main$/);
  if (m && REPO.test(m[1])) return 'https://huggingface.co/api/models/litert-community/' + m[1] + '/tree/main';
  m = rest.match(/^litert-community\/([^\/]+)\/resolve\/([^\/]+)\/(.+)$/);
  if (m && REPO.test(m[1]) && REV.test(m[2]) && FILE.test(m[3]) && !m[3].includes('..')) return 'https://huggingface.co/litert-community/' + m[1] + '/resolve/' + m[2] + '/' + m[3].split('/').map(encodeURIComponent).join('/');
  return null;
}

export async function handleHf(request, env, url, deps) {
  const { userFromRequest, ownerUnlimited, ledgerOf, json } = deps;
  if (request.method !== 'GET') return json({ error: 'GET only.' }, 405, request);
  const user = await userFromRequest(request, env);
  if (!user) return json({ error: 'Sign in to epic AI first.' }, 401, request);
  let ok = await ownerUnlimited(env, user);
  if (!ok && env.LEDGER) { try { const me = await ledgerOf(env).me(user.email, 'x'); ok = !!(me && me.plan === 'plus'); } catch {} }
  if (!ok) return json({ error: 'Running models on your phone is part of oeper+.' }, 403, request);
  const target = hfTarget(url.pathname.slice('/api/hf/'.length), url.search);
  if (!target) return json({ error: 'That path is not available here.' }, 404, request);
  const headers = { 'User-Agent': 'oeper-ai-worker' };
  const range = request.headers.get('Range'); if (range && /^bytes=\d*-\d*$/.test(range)) headers.Range = range;
  let r;
  try { r = await fetch(target, { headers, redirect: 'follow' }); }
  catch { return json({ error: 'Hugging Face could not be reached from here.' }, 502, request); }
  const out = new Headers();
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag']) { const v = r.headers.get(h); if (v) out.set(h, v); }
  out.set('Cache-Control', 'no-store');
  return new Response(r.body, { status: r.status, headers: out });
}
