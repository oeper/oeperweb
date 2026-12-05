// Injected into every page of the Tauri build before the page's own scripts run. It gives the bundled UI the same small API the
// Electron preloads exposed (window.epicDesktop in the main window, window.epicQuick in the quick-entry box), so desktop/epicai/app
// runs unchanged in both builds. Only on epic AI's own pages (https://oeper.dev/__epic/*); nothing is exposed anywhere else.
(() => {
  if (!location.href.startsWith('https://oeper.dev/__epic/')) return;
  const T = window.__TAURI_INTERNALS__;
  if (!T || window.epicDesktop) return;
  const call = (cmd, args) => T.invoke(cmd, args || {});
  const quiet = (cmd, args) => { call(cmd, args).catch(() => {}); };
  const platform = /Mac/i.test(navigator.platform) ? 'darwin' : 'win32';
  let quickCb = null, menuCb = null, queuedQuick = [];
  // the native side calls these through webview.eval (no event permission needed)
  Object.defineProperty(window, '__epicNative', { value: Object.freeze({
    quick: p => { if (quickCb) quickCb(p); else queuedQuick.push(p); },
    menu: name => { if (menuCb) menuCb(name); },
  }) });

  window.epicDesktop = Object.freeze({
    platform,
    info: () => call('info'),
    signIn: () => call('sign_in'),
    focus: () => quiet('focus_main'),
    captureScreen: opts => call('capture', { opts: { hideWindow: !!(opts && opts.hideWindow) } }),
    openScreenSettings: () => quiet('screen_settings'),
    micAccess: async () => true,
    getLogin: () => call('get_login'),
    setLogin: on => quiet('set_login', { on: !!on }),
    setTheme: mode => quiet('set_theme', { mode: String(mode || 'system') }),
    chromeColors: (bg, fg) => quiet('chrome_colors', { bg: String(bg || ''), fg: String(fg || '') }),
    openExternal: url => quiet('open_link', { url: String(url) }),
    ready: () => quiet('ui_ready'),
    onQuick: cb => { quickCb = cb; const q = queuedQuick; queuedQuick = []; q.forEach(p => cb(p)); },
    onMenu: cb => { menuCb = cb; },
  });
  window.epicQuick = Object.freeze({
    platform,
    submit: (text, screen) => quiet('quick_submit', { text: String(text || ''), screen: !!screen }),
    close: () => quiet('quick_close'),
  });

  // WebView2 has no notification UI of its own: show them as Windows notifications instead
  class EpicNotification {
    constructor(title, opts) { this.title = String(title || ''); this.body = String((opts && opts.body) || ''); this.onclick = null; quiet('notify', { title: this.title, body: this.body }); }
    close() {}
    addEventListener() {}
    removeEventListener() {}
    static get permission() { return 'granted'; }
    static requestPermission(cb) { if (typeof cb === 'function') cb('granted'); return Promise.resolve('granted'); }
  }
  try { Object.defineProperty(window, 'Notification', { value: EpicNotification, configurable: true, writable: true }); } catch {}

  // the Electron build had a menu bar for these; here they are plain shortcuts
  const isQuick = location.pathname.endsWith('/quick.html');
  addEventListener('keydown', e => {
    if (isQuick || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const send = name => { e.preventDefault(); if (menuCb) menuCb(name); };
    if (k === 'n' && !e.shiftKey) send('new-chat');
    else if (k === 'k' && !e.shiftKey) send('search');
    else if (k === ',') send('settings');
    else if (k === 'b' && !e.shiftKey) send('sidebar');
    else if (k === 'r' && !e.shiftKey) { e.preventDefault(); location.reload(); }
  }, true);
  // macOS: the page runs under the hidden title bar, so the top strips (sidebar head, top bar) move the window and a double-click zooms it,
  // as `-webkit-app-region: drag` did in Electron
  if (platform === 'darwin' && !isQuick) {
    addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const t = e.target;
      if (!t || !t.closest || !t.closest('.side-top, #top')) return;
      if (t.closest('button, a, input, select, textarea, label, [contenteditable], [role="button"], .pick')) return;
      e.preventDefault();
      quiet(e.detail === 2 ? 'toggle_zoom' : 'drag_window');
    });
  }
  // links that would leave the app open in the normal browser (the native side also guards navigations)
  addEventListener('click', e => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.href;
    if (!/^https?:/i.test(href) || href.startsWith('https://oeper.dev/__epic/')) return;
    e.preventDefault();
    quiet('open_link', { url: href });
  }, true);
})();
