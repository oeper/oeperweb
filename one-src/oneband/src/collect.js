/* oneBand — picking up files you have just downloaded: watch a folder, or take a whole folder (picked or dropped). */
(() => {
'use strict';
const RW = window.RW, h = RW.h;
const WANTED = /\.(wav|wave|mp3|m4a|mp4|aac|ogg|oga|flac|aif|aiff|opus|mid|midi|zip)$/i;

RW.canWatch = !!window.showDirectoryPicker;

// Watches a folder and hands over each new matching file once it has stopped growing.
// Only file names that match are opened, and nothing in the folder is changed.
RW.watchFolder = async ({ onFile, onState, match = WANTED }) => {
  const dir = await window.showDirectoryPicker({ id: 'oneband-downloads', startIn: 'downloads', mode: 'read' });
  const seen = new Map(), pending = new Map(), recent = [], since = Date.now();
  const sig = f => f.size + ':' + f.lastModified;
  const scan = async () => {
    const found = [];
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== 'file' || !match.test(name)) continue;
      try { found.push(await handle.getFile()); } catch { /* being renamed or removed: next round */ }
    }
    return found;
  };
  for (const f of await scan()) { seen.set(f.name, sig(f)); if (since - f.lastModified < 3600e3) recent.push(f); }
  let timer = 0, stopped = false, count = 0;
  const tick = async () => {
    if (stopped) return;
    try {
      for (const f of await scan()) {
        const s = sig(f);
        if (stopped || seen.get(f.name) === s) continue;
        if (!f.size || pending.get(f.name) !== s) { pending.set(f.name, s); continue; } // still being written: look again
        pending.delete(f.name); seen.set(f.name, s); count++; onFile(f);
      }
    } catch { stopped = true; if (onState) onState({ error: 'Lost access to the folder.' }); return; }
    if (onState && !stopped) onState({ name: dir.name, count });
    timer = setTimeout(tick, 1200);
  };
  timer = setTimeout(tick, 600);
  return { name: dir.name, recent, stop() { stopped = true; clearTimeout(timer); } };
};

// Every file in what was dropped, going into folders.
RW.filesFromDrop = async dt => {
  // the entries have to be read before the first await, while the drop event is still live
  const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const plain = [...(dt.files || [])];
  if (!entries.some(e => e.isDirectory)) return plain;
  const out = [];
  const walk = async (e, depth) => {
    if (out.length > 400 || depth > 4 || e.name.startsWith('.')) return;
    if (e.isFile) { out.push(await new Promise((ok, no) => e.file(ok, no))); return; }
    const reader = e.createReader();
    for (;;) {
      const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) break;
      for (const child of batch) await walk(child, depth + 1);
    }
  };
  for (const e of entries) { try { await walk(e, 0); } catch { /* unreadable entry */ } }
  return out;
};

RW.pickFolder = () => new Promise(res => {
  const i = h('input', { type: 'file', multiple: true, style: { display: 'none' } });
  i.webkitdirectory = true;
  i.addEventListener('change', () => { res([...i.files].filter(f => WANTED.test(f.name))); i.remove(); });
  i.addEventListener('cancel', () => { res([]); i.remove(); });
  document.body.append(i); i.click();
});

// The "Watch my downloads" control: a button, what it is doing, and a way to take the files downloaded just before.
RW.watchPanel = ({ onFiles, match }) => {
  let w = null, busy = false;
  const label = h('span', null, 'Watch my downloads');
  const go = h('button', { class: 'btn primary', type: 'button', 'aria-pressed': 'false' }, RW.ic('folder'), label);
  const earlier = h('button', { class: 'btn small', type: 'button', hidden: true });
  const status = h('small', { class: 'wp-status', 'aria-live': 'polite' }, 'Each file you download is added here by itself.');
  const stop = () => {
    if (w) w.stop();
    w = null; label.textContent = 'Watch my downloads'; go.setAttribute('aria-pressed', 'false'); earlier.hidden = true; el.classList.remove('on');
  };
  go.onclick = async () => {
    if (busy) return;
    if (w) { stop(); status.textContent = 'Stopped watching.'; return; }
    busy = true;
    try {
      w = await RW.watchFolder({ match, onFile: f => onFiles([f]), onState: s => {
        if (s.error) { stop(); status.textContent = s.error; return; }
        status.textContent = `Watching “${s.name}”${s.count ? ` · ${s.count} picked up` : ' · waiting for a download'}`;
      } });
    } catch (e) {
      if (e.name !== 'AbortError') status.textContent = 'That folder can’t be watched here. Try a folder inside Downloads, or use “Choose a folder”.';
      busy = false; return;
    }
    busy = false;
    if (!el.isConnected) { stop(); return; } // the dialog was closed while the folder was being picked
    el.classList.add('on'); label.textContent = 'Stop watching'; go.setAttribute('aria-pressed', 'true');
    status.textContent = `Watching “${w.name}” · waiting for a download`;
    const recent = w.recent;
    if (recent.length) {
      earlier.hidden = false; earlier.textContent = `Add ${recent.length} from the last hour`;
      earlier.onclick = () => { earlier.hidden = true; onFiles(recent); };
    }
  };
  const folder = h('button', { class: 'btn', type: 'button', onclick: async () => { const fs = await RW.pickFolder(); if (fs.length) onFiles(fs); } }, 'Choose a folder');
  const el = h('div', { class: 'wp' }, h('div', { class: 'wp-row' }, RW.canWatch ? go : null, folder, earlier),
    RW.canWatch ? status : h('small', { class: 'wp-status' }, 'This browser can’t watch a folder (Chrome and Edge can). Choose the folder the files are in instead.'));
  el.stop = stop;
  return el;
};
})();
