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
  // listeners for what the native side pushes (terminal output, plugin servers, the browser pane)
  const subs = { term: new Set(), termExit: new Set(), mcp: new Set(), mcpLog: new Set(), mcpExit: new Set(), browser: new Set() };
  const emit = (kind, ...a) => subs[kind].forEach(f => { try { f(...a); } catch (e) { console.error(e); } });
  const on = kind => f => { subs[kind].add(f); return () => subs[kind].delete(f); };
  // the native side calls these through webview.eval (no event permission needed)
  Object.defineProperty(window, '__epicNative', { value: Object.freeze({
    quick: p => { if (quickCb) quickCb(p); else queuedQuick.push(p); },
    menu: name => { if (menuCb) menuCb(name); },
    term: (id, b64) => emit('term', id, b64),
    termExit: (id, code) => emit('termExit', id, code),
    mcp: (id, line) => emit('mcp', id, line),
    mcpLog: (id, line) => emit('mcpLog', id, line),
    mcpExit: (id, code) => emit('mcpExit', id, code),
    browser: info => emit('browser', info),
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
    // folders the user picked (the only places epic AI may read or write), plus the plugins folder
    fs: Object.freeze({
      pickFolder: () => call('pick_folder'),
      folders: () => call('folders'),
      forget: path => call('forget_folder', { path }),
      list: path => call('fs_list', { path }),
      read: (path, max) => call('fs_read', { path, max: max || null }),
      readData: path => call('fs_read_data', { path }),
      write: (path, text) => call('fs_write', { path, text: String(text) }),
      mkdir: path => call('fs_mkdir', { path }),
      remove: path => call('fs_remove', { path }),
      rename: (from, to) => call('fs_rename', { from, to }),
      removePlugin: name => call('plugin_remove', { name }),
      search: (path, query, max) => call('fs_search', { path, query, max: max || null }),
      find: (path, pattern, max) => call('fs_find', { path, pattern, max: max || null }),
    }),
    run: (cwd, command, timeoutMs) => call('run_command', { cwd, command, timeoutMs: timeoutMs || null }),
    pcCheck: topic => call('pc_check', { topic: topic || 'overview' }),
    term: Object.freeze({
      open: (cwd, cols, rows) => call('term_open', { cwd: cwd || null, cols, rows }),
      write: (id, data) => call('term_write', { id, data }),
      resize: (id, cols, rows) => quiet('term_resize', { id, cols, rows }),
      close: id => quiet('term_close', { id }),
      onData: on('term'),
      onExit: on('termExit'),
    }),
    mcp: Object.freeze({
      start: (id, command, args, env, cwd) => call('mcp_start', { id, command, args: args || [], env: env || null, cwd: cwd || null }),
      send: (id, line) => call('mcp_send', { id, line }),
      stop: id => quiet('mcp_stop', { id }),
      onLine: on('mcp'),
      onLog: on('mcpLog'),
      onExit: on('mcpExit'),
    }),
    browser: Object.freeze({
      open: (url, r) => call('browser_open', { url, x: r.x, y: r.y, w: r.w, h: r.h }),
      bounds: (r, visible) => quiet('browser_bounds', { x: r.x, y: r.y, w: r.w, h: r.h, visible: !!visible }),
      go: action => quiet('browser_go', { action }),
      close: () => quiet('browser_close'),
      url: () => call('browser_url'),
      act: async (name, args) => { const t = await call('browser_act', { call: name, args: JSON.stringify(args || []) }); try { return JSON.parse(t); } catch { return t; } },
      onChange: on('browser'),
    }),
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
