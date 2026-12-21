// Runs in the main window of the app (before the suite loads). Gives the suite what a browser tab has but a plain webview lacks:
//  - real saves (the suite's ONE.download looks for window.claude.use('downloads'); here that opens the system "Save as" dialog),
//  - links to other sites open in the default browser, never inside the app,
//  - files opened with the app (double click on a .oneword etc., "Open with", macOS Dock drop) are handed to the suite's importer.
(() => {
  if (window.top !== window || window.__oneBridge) return;
  const T = window.__TAURI_INTERNALS__;
  if (!T || !T.invoke) return;
  window.__oneBridge = true;
  const invoke = (cmd, args, opts) => T.invoke(cmd, args, opts);

  const toBytes = async data => {
    if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return new TextEncoder().encode(String(data));
  };
  const downloads = {
    save: async ({ filename, data }) => {
      const bytes = await toBytes(data);
      const where = await invoke('save_file', bytes, { headers: { 'x-name': encodeURIComponent(filename || 'download') } });
      if (!where) { const e = new Error('declined'); e.code = 'declined'; throw e; }
      return where;
    },
  };
  if (!window.claude) window.claude = { use: async ns => (ns === 'downloads' ? downloads : null) };

  // links to other sites -> the default browser
  const openOut = url => invoke('plugin:opener|open_url', { url }).catch(() => {});
  const onClick = e => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download')) return;
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if ((u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:') && u.origin !== location.origin) { e.preventDefault(); e.stopPropagation(); openOut(u.href); }
  };
  const hook = win => { try { win.document.addEventListener('click', onClick, true); const open = win.open; win.open = (url, ...r) => { if (url && /^(https?:|mailto:)/i.test(String(url))) { openOut(String(url)); return null; } return open.call(win, url, ...r); }; } catch {} };
  hook(window);
  document.addEventListener('load', e => { if (e.target && e.target.tagName === 'IFRAME') hook(e.target.contentWindow); }, true);

  // files the app was started with / handed later
  window.__oneOpened = async () => {
    try {
      const paths = await invoke('take_opened');
      if (!paths || !paths.length) return;
      const files = [];
      for (const p of paths) { const buf = await invoke('read_opened', { path: p }); files.push(new File([buf], p.split(/[\\/]/).pop())); }
      // the whole suite: its own importer picks the right app. A single-editor app has no suite around it: hand the files to the editor's own
      // "open" input (the same one File > Open uses), one at a time, as the suite's importer does.
      const go = async n => {
        if (window.ONE_SHELL_API && window.ONE_SHELL_API.importFiles) return window.ONE_SHELL_API.importFiles(files);
        const input = document.getElementById('openInput') || document.getElementById('file-upload');
        if (!input) { if (n < 60) setTimeout(() => go(n + 1), 250); return; }
        for (const f of files) {
          const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(r => setTimeout(r, 900));
        }
      };
      go(0);
    } catch (e) { console.warn('open files failed', e); }
  };
  addEventListener('DOMContentLoaded', () => setTimeout(window.__oneOpened, 500));
})();
