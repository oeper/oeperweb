// A small per-visitor request cap, kept in memory (no dependency). Two buckets per address:
//   writes  POST / PUT / PATCH / DELETE on any route         (default 90 a minute)
//   remote  every request to /searver-remote (the Searver remote API; it also throttles wrong keys itself)   (default 240 a minute)
// Plain GETs of pages, files and thumbnails are not counted: a gallery page can fetch hundreds of them.
// Over the cap -> 429 with Retry-After. Limits can be changed in .env: RATE_WRITES_PER_MIN, RATE_REMOTE_PER_MIN (0 = off).
// req.ip is the real visitor because the server only listens on this machine and the tunnel passes the visitor's address along.

module.exports = function rateLimit() {
  const WINDOW = 60_000;
  const limits = {
    writes: Number(process.env.RATE_WRITES_PER_MIN ?? 90),
    remote: Number(process.env.RATE_REMOTE_PER_MIN ?? 240),
  };
  const hits = new Map(); // `${bucket}|${ip}` -> { start, n }

  // forget old windows now and then so the map can't grow without end
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (now - v.start > WINDOW) hits.delete(k);
  }, WINDOW).unref();

  function over(bucket, ip) {
    const max = limits[bucket];
    if (!max) return 0;
    const k = bucket + '|' + ip, now = Date.now();
    let e = hits.get(k);
    if (!e || now - e.start > WINDOW) { e = { start: now, n: 0 }; hits.set(k, e); }
    e.n++;
    return e.n > max ? Math.ceil((e.start + WINDOW - now) / 1000) : 0;
  }

  return function (req, res, next) {
    const ip = req.ip || 'unknown';
    let wait = 0;
    if (req.path === '/searver-remote' || req.path.startsWith('/searver-remote/')) wait = over('remote', ip);
    else if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') wait = over('writes', ip);
    if (!wait) return next();
    res.set('Retry-After', String(wait));
    res.status(429).json({ error: `Too many requests. Try again in ${wait} s.` });
  };
};
