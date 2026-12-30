// Two jobs, both on oeper.dev so the site never has to link to GitHub:
//  1. Firebase's sign-in handler (/__/auth/*, /__/firebase/*), so Google's account chooser says "to continue to oeper.dev"
//     instead of "oepernet-….firebaseapp.com". shared/account.js has authDomain: "oeper.dev".
//  2. /download/<name>: streams the epic AI app files (kept in GitHub releases) under an oeper.dev address.
//  3. /__epic/<file>: the epic AI desktop UI (desktop/epicai/app on GitHub Pages) for the macOS app. Windows answers these addresses
//     from inside the program (WebView2 can), macOS's WKWebView cannot, so the Mac app loads the real pages from here and keeps
//     oeper.dev's origin (sign-in, the worker and uploads accept it). Revalidated on every load so a site push reaches it at once.
// Only these paths are routed here (see wrangler.toml); everything else on oeper.dev is still GitHub Pages.
const FIREBASE_HOST = 'oepernet-1683535959256.firebaseapp.com';
const DESKTOP = 'https://github.com/oeper/oeperweb/releases/download/epicai-desktop-latest/';
const EPIC_UI = 'https://oeper.dev/desktop/epicai/app/';
const FILES = {
  'epic-ai-android.apk': ['https://github.com/oeper/releases/releases/download/epicai-latest/EpicAI.apk', 'EpicAI.apk', 'application/vnd.android.package-archive'],
  'epic-ai-android-safe.apk': ['https://github.com/oeper/releases/releases/download/epicai-safe-latest/EpicAI-safe.apk', 'EpicAI-safe.apk', 'application/vnd.android.package-archive'],
  'epicenter-android.apk': ['https://github.com/oeper/releases/releases/download/epicenter-latest/Epicenter.apk', 'Epicenter.apk', 'application/vnd.android.package-archive'],
  'epic-ai-wear.apk': ['https://github.com/oeper/releases/releases/download/epicai-wear-latest/EpicAI-Wear.apk', 'EpicAI-Wear.apk', 'application/vnd.android.package-archive'],
  'one.apk': ['https://github.com/oeper/releases/releases/download/one-latest/One.apk', 'One.apk', 'application/vnd.android.package-archive'],
  'quickinvoice.apk': ['https://github.com/oeper/releases/releases/download/quickinvoice-latest/QuickInvoice.apk', 'QuickInvoice.apk', 'application/vnd.android.package-archive'],
  'hapgen.apk': ['https://github.com/oeper/releases/releases/download/hapgen-latest/Hapgen.apk', 'Hapgen.apk', 'application/vnd.android.package-archive'],
  'torkh.apk': ['https://github.com/oeper/releases/releases/download/torkh-latest/Torkh.apk', 'Torkh.apk', 'application/vnd.android.package-archive'],
  'heatup.apk': ['https://github.com/oeper/releases/releases/download/heatup-latest/HeatUp.apk', 'HeatUp.apk', 'application/vnd.android.package-archive'],
  'nisw.apk': ['https://github.com/oeper/releases/releases/download/nisw-latest/Nisw.apk', 'Nisw.apk', 'application/vnd.android.package-archive'],
  'epickey.apk': ['https://github.com/oeper/releases/releases/download/epickey-latest/Epickey.apk', 'Epickey.apk', 'application/vnd.android.package-archive'],
  'autoislands.exe': ['https://github.com/oeper/releases/releases/download/autoislands-latest/AutoIslands.exe', 'AutoIslands.exe', 'application/vnd.microsoft.portable-executable'],
  'epic-ai-windows.exe': [DESKTOP + 'epic-AI-Setup.exe', 'epic-AI-Setup.exe', 'application/vnd.microsoft.portable-executable'],
  'epic-ai-windows-portable.exe': [DESKTOP + 'epic-AI-Portable.exe', 'epic-AI-Portable.exe', 'application/vnd.microsoft.portable-executable'],
  // one universal Tauri build runs on Apple silicon and Intel; the two old names stay so existing links keep working
  'epic-ai-mac.dmg': [DESKTOP + 'epic-AI-mac.dmg', 'epic-AI-mac.dmg', 'application/x-apple-diskimage'],
  // (4th entry = the older Electron file, used only if the universal one is missing)
  'epic-ai-mac-apple-silicon.dmg': [DESKTOP + 'epic-AI-mac.dmg', 'epic-AI-mac.dmg', 'application/x-apple-diskimage', DESKTOP + 'epic-AI-mac-arm64.dmg'],
  'epic-ai-mac-intel.dmg': [DESKTOP + 'epic-AI-mac.dmg', 'epic-AI-mac.dmg', 'application/x-apple-diskimage', DESKTOP + 'epic-AI-mac-x64.dmg'],
  // {version} of the newest desktop build; the desktop apps read it to offer an update
  'epic-ai-desktop.json': [DESKTOP + 'epic-ai-desktop.json', '', 'application/json'],
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/download/')) {
      const f = FILES[url.pathname.slice('/download/'.length)];
      if (!f || (request.method !== 'GET' && request.method !== 'HEAD')) return new Response('Not found', { status: 404 });
      let upstream = await fetch(f[0], { method: request.method, redirect: 'follow' });
      if (!upstream.ok && f[3]) upstream = await fetch(f[3], { method: request.method, redirect: 'follow' });
      if (!upstream.ok) return new Response('This download is not available right now.', { status: 502 });
      const h = new Headers();
      h.set('content-type', f[2]);
      if (f[1]) h.set('content-disposition', `attachment; filename="${f[1]}"`);
      const len = upstream.headers.get('content-length'); if (len) h.set('content-length', len);
      h.set('cache-control', 'public, max-age=300');
      return new Response(request.method === 'HEAD' ? null : upstream.body, { status: 200, headers: h });
    }
    if (url.pathname.startsWith('/__epic/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not found', { status: 404 });
      const rest = url.pathname.slice('/__epic/'.length) || 'index.html';
      if (rest.includes('..') || !/^[\w./-]+$/.test(rest)) return new Response('Not found', { status: 404 });
      const upstream = await fetch(EPIC_UI + rest, { method: request.method, headers: { 'if-none-match': request.headers.get('if-none-match') || '' } });
      const h = new Headers(upstream.headers);
      h.set('cache-control', 'no-cache');
      h.set('x-robots-tag', 'noindex');
      h.set('x-content-type-options', 'nosniff');
      h.delete('set-cookie');
      return new Response(upstream.body, { status: upstream.status, headers: h });
    }
    if (!url.pathname.startsWith('/__/auth/') && !url.pathname.startsWith('/__/firebase/')) return new Response('Not found', { status: 404 });
    url.protocol = 'https:';
    url.hostname = FIREBASE_HOST;
    url.port = '';
    const upstream = await fetch(new Request(url, request), { redirect: 'manual' });
    // the handler page and its scripts are cached by the browser as usual; nothing is rewritten
    return new Response(upstream.body, upstream);
  },
};
