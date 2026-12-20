// epic AI as an installed web app (2026-12-20). Only the /ai page and what it loads are handled here; every other request on oeper.dev goes straight to the network.
// Network first (a short wait, then the saved copy), so a normal visit always gets the newest page and being offline still opens the app and your saved chats.
const VERSION = 'eai-1';
const FILES = `${VERSION}-files`;
const OUR_PATHS = /^\/(ai(\.html)?|epicai-manifest\.json|epicai-pwa\/.*|epicai[a-z-]*\.(svg|png)|shared\/.*|css\.css|js\.js)$/;
const CDN = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|www\.gstatic\.com|cdn\.jsdelivr\.net)$/;
const WAIT_MS = 5000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('eai-') && k !== FILES) await caches.delete(k);
    await self.clients.claim();
  })());
});

function wanted(req) {
  if (req.method !== 'GET') return false;
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    if (req.mode === 'navigate') return u.pathname === '/ai' || u.pathname === '/ai.html';
    return OUR_PATHS.test(u.pathname);
  }
  return CDN.test(u.hostname);
}

async function networkFirst(req) {
  const cache = await caches.open(FILES);
  const key = req.mode === 'navigate' ? '/ai' : req;   // /ai, /ai.html and /ai?source=app are one page
  try {
    const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(no, WAIT_MS))]);
    if (res && (res.ok || res.type === 'opaque')) cache.put(key, res.clone()).catch(() => {});
    return res;
  } catch {
    const saved = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    if (saved) return saved;
    return fetch(req);   // nothing saved: let the browser show its own error
  }
}

self.addEventListener('fetch', e => { if (wanted(e.request)) e.respondWith(networkFirst(e.request)); });
