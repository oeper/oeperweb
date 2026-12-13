/* oneBand — shared helpers, UI primitives, file utilities */
(() => {
'use strict';
const RW = window.RW = window.RW || {};

/* ---------- numbers & notes ---------- */
RW.uid = (p = '') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
RW.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
RW.clone = o => JSON.parse(JSON.stringify(o));
RW.NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
RW.noteName = p => RW.NOTE_NAMES[((p % 12) + 12) % 12] + (Math.floor(p / 12) - 1);
RW.isBlack = p => [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
RW.parseNote = s => {
  if (typeof s === 'number') return s;
  s = String(s).trim();
  if (/^-?\d+$/.test(s)) return RW.clamp(parseInt(s, 10), 0, 127);
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(s);
  if (!m) return null;
  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return RW.clamp((parseInt(m[3], 10) + 1) * 12 + base + acc, 0, 127);
};
// "Piano_C#4.wav", "bass-Fs2", "cello 60.wav" -> MIDI note, or null
RW.noteFromFilename = name => {
  const base = name.replace(/\.[^.]+$/, '');
  const re = /(?:^|[^A-Za-z])([A-Ga-g])(#|s|b)?(-?[0-8])(?![0-9])/g;
  let m, last = null;
  while ((m = re.exec(base))) last = m;
  if (last) {
    const b = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[last[1].toLowerCase()];
    const acc = last[2] === '#' || last[2] === 's' ? 1 : last[2] === 'b' ? -1 : 0;
    return RW.clamp((parseInt(last[3], 10) + 1) * 12 + b + acc, 0, 127);
  }
  const nums = [...base.matchAll(/(?:^|\D)(\d{2,3})(?!\d)/g)].map(x => +x[1]).filter(n => n >= 12 && n <= 120);
  return nums.length ? nums[nums.length - 1] : null;
};
RW.SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11], 'melodic minor': [0, 2, 3, 5, 7, 9, 11],
  'major pentatonic': [0, 2, 4, 7, 9], 'minor pentatonic': [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};
RW.inScale = (p, key, scale) => (RW.SCALES[scale] || RW.SCALES.chromatic).includes((((p - key) % 12) + 12) % 12);
RW.snapToScale = (p, key, scale, dir = 0) => {
  if (RW.inScale(p, key, scale)) return p;
  for (let d = 1; d < 12; d++) {
    if (dir >= 0 && RW.inScale(p + d, key, scale)) return p + d;
    if (dir <= 0 && RW.inScale(p - d, key, scale)) return p - d;
  }
  return p;
};
RW.CHORDS = {
  off: null, major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], min9: [0, 3, 7, 10, 14], add9: [0, 4, 7, 14],
  power: [0, 7, 12], octave: [0, 12], 'in-scale triad': 'tri', 'in-scale 7th': 'sev',
};
RW.chordNotes = (root, type, key, scale) => {
  const c = RW.CHORDS[type];
  if (!c) return [root];
  if (Array.isArray(c)) return c.map(i => root + i);
  const sc = RW.SCALES[scale] || RW.SCALES.major;
  const r = RW.snapToScale(root, key, scale, -1);
  const deg = sc.indexOf((((r - key) % 12) + 12) % 12);
  const out = [];
  const n = c === 'sev' ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const d = deg + i * 2;
    out.push(r - sc[deg] + sc[d % sc.length] + 12 * Math.floor(d / sc.length));
  }
  return out;
};
RW.DIVS = { '1/1': 4, '1/2': 2, '1/2d': 3, '1/4': 1, '1/4d': 1.5, '1/4t': 2 / 3, '1/8': 0.5, '1/8d': 0.75, '1/8t': 1 / 3, '1/16': 0.25, '1/16d': 0.375, '1/16t': 1 / 6, '1/32': 0.125 };
RW.TRACK_COLORS = ['#ff7a6b', '#ffb547', '#a6d65a', '#3fc9b0', '#4fb3ff', '#8a8cff', '#c77dff', '#ff6fb5', '#d9b98a', '#9aa7bd'];
RW.faderToGain = v => (v <= 0 ? 0 : Math.pow(v / 0.8, 2));
RW.gainToFader = g => 0.8 * Math.sqrt(Math.max(0, g));
RW.gainToDb = g => (g <= 0.00001 ? -Infinity : 20 * Math.log10(g));
RW.fmtDb = g => { const d = RW.gainToDb(g); return d === -Infinity ? '-∞' : (d > 0 ? '+' : '') + d.toFixed(1); };
RW.fmtClock = s => { s = Math.max(0, s); const m = Math.floor(s / 60); const r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(2); };
RW.fmtSize = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';

/* ---------- DOM ---------- */
RW.h = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  let value;
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const sk in v) { if (v[sk] == null) continue; if (sk.startsWith('--')) el.style.setProperty(sk, String(v[sk])); else el.style[sk] = v[sk]; } }
    else if (k === 'value') value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (typeof v === 'boolean' || typeof v === 'number' && k in el && k !== 'width' && k !== 'height') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  if (value !== undefined) el.value = value;
  return el;
};
const ICONS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none"/>',
  rec: '<circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none"/>',
  start: '<path d="M6 5v14M19 5l-10 7 10 7z"/>',
  loop: '<path d="M4 11V9a3 3 0 0 1 3-3h11M15 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H6M9 21l-3-3 3-3"/>',
  metro: '<path d="M9 3h6l4 18H5zM12 17l5-9M7.5 15h9"/>',
  undo: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  piano: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/><path d="M7.5 4h3v9h-3zM13.5 4h3v9h-3z" fill="currentColor"/>',
  drum: '<ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9M7 3l4 6M17 3l-4 6"/>',
  wave: '<path d="M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  sliders: '<path d="M6 4v16M12 4v16M18 4v16"/><rect x="4" y="13" width="4" height="3" rx="1" fill="currentColor"/><rect x="10" y="7" width="4" height="3" rx="1" fill="currentColor"/><rect x="16" y="11" width="4" height="3" rx="1" fill="currentColor"/>',
  fx: '<path d="M5 20 9 4h6M7 12h5M14 12l6 8M20 12l-6 8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  more: '<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>',
  keys: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3zM6 7h4M14 7h4"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  pencil: '<path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3"/>',
  pointer: '<path d="M6 3l13 8-6 1.5-3 6.5z"/>',
  eraser: '<path d="M8 20h12M4.5 15.5l9-9 5 5-8 8.5H8z"/>',
  power: '<path d="M12 3v8M6.3 7.3a8 8 0 1 0 11.4 0"/>',
  glide: '<path d="M3 18h5l8-12h5"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/>',
  split: '<path d="M12 3v18M8 7H4v10h4M16 7h4v10h-4"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7"/>',
  follow: '<path d="M4 12h14M12 6l6 6-6 6M20 5v14"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  save: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8 3v5h7V3M8 21v-7h8v7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  auto: '<path d="M3 17l5-6 4 3 4-7 5 5"/><circle cx="8" cy="11" r="1.4" fill="currentColor"/><circle cx="16" cy="7" r="1.4" fill="currentColor"/>',
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 3 15.5-3.5 1z"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  midi: '<circle cx="12" cy="12" r="8.5"/><circle cx="8" cy="11" r="1" fill="currentColor"/><circle cx="16" cy="11" r="1" fill="currentColor"/><circle cx="10" cy="15" r="1" fill="currentColor"/><circle cx="14" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="8" r="1" fill="currentColor"/>',
};
RW.ic = (name, cls) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return t.content.firstChild;
};
RW.btn = (icon, title, onclick, cls = '') => {
  const b = RW.h('button', { class: 'ibtn ' + cls, title, 'aria-label': title, type: 'button', onclick });
  b.append(RW.ic(icon));
  return b;
};
// Canvases need real colours, and the tokens are var()/color-mix() expressions: read each one back through a hidden element.
const colours = new Map();
let probe = null;
RW.css = name => {
  let v = colours.get(name);
  if (v) return v;
  if (!probe) { probe = document.createElement('i'); probe.style.display = 'none'; document.documentElement.append(probe); }
  probe.style.color = `var(${name})`;
  v = getComputedStyle(probe).color;
  if (document.body) colours.set(name, v);
  return v;
};
RW.clearColours = () => colours.clear();
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// A short "pop" when something is switched on (a drum step, a toggle); skipped when reduced motion is asked for.
RW.pop = (el, from = 0.8) => { if (!calm.matches && el.animate) el.animate([{ transform: `scale(${from})` }, { transform: 'scale(1)' }], { duration: 180, easing: 'cubic-bezier(.22,.8,.3,1)' }); };

/* ---------- event bus ---------- */
RW.bus = {
  m: {},
  on(e, f) { (this.m[e] || (this.m[e] = [])).push(f); return () => this.off(e, f); },
  off(e, f) { const a = this.m[e]; if (a) this.m[e] = a.filter(x => x !== f); },
  emit(e, d, d2) { (this.m[e] || []).slice().forEach(f => { try { f(d, d2); } catch (err) { console.error(err); } }); },
};

/* ---------- toasts, dialogs, menus ---------- */
RW.toast = (msg, kind = '') => {
  let box = document.querySelector('.toasts');
  if (!box) { box = RW.h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(box); }
  const t = RW.h('div', { class: 'toast ' + kind }, msg);
  box.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, kind === 'err' ? 6000 : 2800);
};
RW.dialog = ({ title, body, actions, wide, onClose, cls }) => {
  const back = RW.h('div', { class: 'modal-back' });
  let closed = false;
  const close = (v) => { if (closed) return; closed = true; back.remove(); window.removeEventListener('keydown', onKey, true); onClose && onClose(v); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const foot = RW.h('div', { class: 'modal-foot' });
  (actions || [{ label: 'Close' }]).forEach(a => foot.append(RW.h('button', {
    class: 'btn ' + (a.primary ? 'primary' : '') + (a.danger ? ' danger' : ''), type: 'button',
    onclick: async () => { if (a.action) { const r = await a.action(); if (r === false) return; } close(a.value); },
  }, a.label)));
  const box = RW.h('div', { class: 'modal' + (wide ? ' wide' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    RW.h('div', { class: 'modal-head' }, RW.h('h2', null, title), RW.btn('close', 'Close', () => close())),
    RW.h('div', { class: 'modal-body' }, body), foot);
  back.append(box);
  back.addEventListener('pointerdown', e => { if (e.target === back) close(); });
  window.addEventListener('keydown', onKey, true); // on the window, so it runs before one's own Esc handler
  document.body.append(back);
  const f = box.querySelector('input,select,textarea,button.primary');
  if (f) setTimeout(() => f.focus(), 30);
  return { close, el: box };
};
RW.confirm = (title, text, ok = 'OK', danger = false) => new Promise(res => {
  RW.dialog({ title, body: RW.h('p', { class: 'muted-p' }, text), onClose: v => res(!!v),
    actions: [{ label: 'Cancel', value: false }, { label: ok, primary: !danger, danger, value: true }] });
});
RW.ask = (title, label, value = '') => new Promise(res => {
  const inp = RW.h('input', { class: 'field', value, id: 'rw-ask-input', 'aria-label': label });
  let result = null;
  const d = RW.dialog({ title, body: RW.h('label', { class: 'stack' }, RW.h('span', { class: 'lbl' }, label), inp), onClose: () => res(result),
    actions: [{ label: 'Cancel' }, { label: 'OK', primary: true, action: () => { result = inp.value; } }] });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { result = inp.value; d.close(); } });
});
let openMenu = null;
RW.closeMenu = () => { if (openMenu) { openMenu.remove(); openMenu = null; } };
RW.menu = (x, y, items, opts = {}) => {
  RW.closeMenu();
  const m = RW.h('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (!it) continue;
    if (it.sep) { m.append(RW.h('div', { class: 'menu-sep' })); continue; }
    if (it.head) { m.append(RW.h('div', { class: 'menu-head' }, it.head)); continue; }
    const b = RW.h('button', { class: 'menu-item' + (it.checked ? ' checked' : ''), role: 'menuitem', type: 'button', disabled: !!it.disabled,
      onclick: e => { e.stopPropagation(); RW.closeMenu(); it.action && it.action(); } },
      it.icon ? RW.ic(it.icon) : RW.h('span', { class: 'ic-sp' }), RW.h('span', { class: 'mi-label' }, it.label), it.kbd ? RW.h('kbd', null, it.kbd) : null);
    m.append(b);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  const W = innerWidth, H = innerHeight;
  m.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
  m.style.top = Math.max(4, y + r.height > H - 4 ? Math.max(4, (opts.above ?? y) - r.height) : y) + 'px';
  openMenu = m;
  const first = m.querySelector('.menu-item:not([disabled])');
  if (first && opts.focus) first.focus();
  return m;
};
RW.menuAt = (anchor, items) => { const r = anchor.getBoundingClientRect(); return RW.menu(r.left, r.bottom + 4, items, { above: r.top - 4, focus: true }); };
document.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target)) RW.closeMenu(); }, true);
document.addEventListener('keydown', e => {
  if (!openMenu) return;
  if (e.key === 'Escape') { RW.closeMenu(); e.stopPropagation(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const items = [...openMenu.querySelectorAll('.menu-item:not([disabled])')];
    const i = items.indexOf(document.activeElement);
    const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    n && n.focus(); e.preventDefault(); e.stopPropagation();
  }
}, true);

/* ---------- knob & select helpers ---------- */
RW.knob = o => {
  const min = o.min, max = o.max, log = o.curve === 'log';
  const toN = v => log ? Math.log(Math.max(v, min) / min) / Math.log(max / min) : (v - min) / (max - min);
  const fromN = n => {
    n = RW.clamp(n, 0, 1);
    let v = log ? min * Math.pow(max / min, n) : min + n * (max - min);
    if (o.step) v = Math.round(v / o.step) * o.step;
    return RW.clamp(+v.toFixed(6), min, max);
  };
  const fmt = o.fmt || (v => {
    const a = Math.abs(v);
    const s = a >= 1000 ? (v / 1000).toFixed(a >= 10000 ? 0 : 1) + 'k' : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
    return s + (o.unit ? ' ' + o.unit : '');
  });
  let value = o.value ?? o.def ?? min;
  const size = o.size || 34;
  const el = RW.h('div', { class: 'knob' + (o.cls ? ' ' + o.cls : ''), tabindex: 0, role: 'slider', 'aria-label': o.label || 'Value', 'aria-valuemin': min, 'aria-valuemax': max });
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  const track = document.createElementNS(svgNS, 'path'); track.setAttribute('class', 'k-track');
  const arc = document.createElementNS(svgNS, 'path'); arc.setAttribute('class', 'k-arc');
  const dot = document.createElementNS(svgNS, 'line'); dot.setAttribute('class', 'k-dot');
  svg.append(track, arc, dot);
  const val = RW.h('div', { class: 'k-val' });
  el.append(svg, val);
  if (o.label) el.append(RW.h('div', { class: 'k-lbl' }, o.label));
  const pt = a => [20 + 15 * Math.cos(a), 20 + 15 * Math.sin(a)];
  const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
  const arcPath = (a, b) => { if (b < a) [a, b] = [b, a]; const [x0, y0] = pt(a), [x1, y1] = pt(b); return `M${x0} ${y0}A15 15 0 ${b - a > Math.PI ? 1 : 0} 1 ${x1} ${y1}`; };
  track.setAttribute('d', arcPath(A0, A1));
  const draw = () => {
    const n = toN(value), a = A0 + n * (A1 - A0);
    const from = o.bipolar ? A0 + toN(o.center ?? 0) * (A1 - A0) : A0;
    arc.setAttribute('d', Math.abs(a - from) < 0.001 ? '' : arcPath(from, a));
    const [x, y] = [20 + 9 * Math.cos(a), 20 + 9 * Math.sin(a)], [x2, y2] = [20 + 15 * Math.cos(a), 20 + 15 * Math.sin(a)];
    dot.setAttribute('x1', x); dot.setAttribute('y1', y); dot.setAttribute('x2', x2); dot.setAttribute('y2', y2);
    val.textContent = fmt(value);
    el.setAttribute('aria-valuenow', value); el.setAttribute('aria-valuetext', fmt(value));
  };
  const setV = (v, final) => { v = RW.clamp(v, min, max); if (v === value && !final) return; value = v; draw(); o.onInput && o.onInput(v); if (final) o.onChange && o.onChange(v); };
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); el.focus(); el.setPointerCapture(e.pointerId);
    o.onStart && o.onStart();
    const y0 = e.clientY; const n0 = toN(value);
    const mv = ev => setV(fromN(n0 + (y0 - ev.clientY) / (ev.shiftKey ? 700 : 170)));
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); o.onChange && o.onChange(value); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  // Wheel: the step follows how far the wheel (or trackpad) moved, and one burst of scrolling is one undo step.
  let lastWheel = 0, wheelN = 0;
  el.addEventListener('wheel', e => {
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheel > 450) { o.onStart && o.onStart(); wheelN = toN(value); }
    lastWheel = now;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    wheelN = RW.clamp(wheelN + RW.clamp(-dy / 100, -1.5, 1.5) * (e.shiftKey ? 0.005 : 0.025), 0, 1); // kept unrounded so small trackpad steps add up
    setV(fromN(wheelN), true);
  }, { passive: false });
  el.addEventListener('dblclick', () => { o.onStart && o.onStart(); setV(o.def ?? min, true); });
  el.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation(); o.onStart && o.onStart();
    setV(fromN(toN(value) + d * (e.shiftKey ? 0.1 : 0.02)), true);
  });
  el.set = v => { value = v; draw(); };
  draw();
  return el;
};
RW.select = (opts, value, onchange, attrs = {}) => {
  const s = RW.h('select', Object.assign({ class: 'dd', onchange: () => onchange(s.value) }, attrs));
  for (const o of opts) {
    if (o && o.group) { const g = RW.h('optgroup', { label: o.group }); o.items.forEach(i => g.append(RW.h('option', { value: i.value ?? i }, i.label ?? i))); s.append(g); }
    else s.append(RW.h('option', { value: o.value ?? o }, o.label ?? o));
  }
  s.value = value;
  return s;
};
RW.toggle = (label, on, onchange, title) => {
  const b = RW.h('button', { class: 'tog' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', title: title || label,
    onclick: () => { on = !on; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); onchange(on); } }, label);
  return b;
};
RW.pickFiles = (accept, multiple = true) => new Promise(res => {
  const i = RW.h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
  i.addEventListener('change', () => { res([...i.files]); i.remove(); });
  document.body.append(i); i.click();
  setTimeout(() => { if (!i.files || !i.files.length) { /* stays until change */ } }, 0);
});

/* ---------- files: zip, wav, saving ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
RW.crc32 = d => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
RW.zip = files => {
  const enc = new TextEncoder(); const parts = [], central = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name); const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const crc = RW.crc32(data), sz = data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true);
    lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
    parts.push(lh.buffer, nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true);
    ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(ch.buffer, nm);
    off += 30 + nm.length + sz;
  }
  const cdSize = central.reduce((s, b) => s + b.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
};
RW.unzip = async ab => {
  const dv = new DataView(ab);
  let e = ab.byteLength - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This file is not a zip archive.');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const out = [], dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(ab, p + 46, nl));
    p += 46 + nl + xl + cl;
    if (name.endsWith('/') || name.startsWith('__MACOSX')) continue;
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    const raw = new Uint8Array(ab, start, csize);
    let data = null;
    if (method === 0) data = raw.slice();
    else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      data = new Uint8Array(await new Response(s).arrayBuffer());
    }
    if (data) out.push({ name, data });
  }
  return out;
};
RW.encodeWav = (buf, bits = 16) => {
  const nc = buf.numberOfChannels, sr = buf.sampleRate, len = buf.length;
  const bps = bits / 8, fmt = bits === 32 ? 3 : 1;
  const dataLen = len * nc * bps;
  const ab = new ArrayBuffer(44 + dataLen), dv = new DataView(ab);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + dataLen, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, fmt, true); dv.setUint16(22, nc, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * nc * bps, true); dv.setUint16(32, nc * bps, true); dv.setUint16(34, bits, true);
  ws(36, 'data'); dv.setUint32(40, dataLen, true);
  const chs = []; for (let c = 0; c < nc; c++) chs.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < nc; c++) {
    const s = RW.clamp(chs[c][i], -1, 1);
    if (bits === 16) { dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    else if (bits === 24) { const v = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff); dv.setUint8(o, v & 255); dv.setUint8(o + 1, (v >> 8) & 255); dv.setUint8(o + 2, (v >> 16) & 255); o += 3; }
    else { dv.setFloat32(o, s, true); o += 4; }
  }
  return ab;
};
let dlCap;
RW.initDownloads = () => {
  if (dlCap !== undefined) return dlCap;
  // Only remember the answer once the host bridge exists; outside claude.ai this stays null and files download normally.
  if (!(window.claude && typeof window.claude.use === 'function')) return Promise.resolve(null);
  dlCap = window.claude.use('downloads').catch(() => null);
  return dlCap;
};
// Saves a file. Inside the hosted viewer only some extensions are allowed, so others are wrapped in a .zip.
RW.saveFile = async (filename, data) => {
  const blob = data instanceof Blob ? data : new Blob([data]);
  const dl = await RW.initDownloads();
  if (dl) {
    const ok = ['json', 'zip', 'txt', 'csv', 'webm', 'md'];
    let name = filename, payload = blob;
    const ext = (filename.split('.').pop() || '').toLowerCase();
    if (!ok.includes(ext)) { payload = RW.zip([{ name: filename, data: new Uint8Array(await blob.arrayBuffer()) }]); name = filename.replace(/\.[^.]+$/, '') + '.zip'; }
    try { await dl.save({ filename: name, data: payload }); RW.toast('Saved ' + name); }
    catch (e) { if (e && e.code === 'declined') return; RW.toast('Could not save the file: ' + (e && e.message || e), 'err'); }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = RW.h('a', { href: url, download: filename, style: { display: 'none' } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
  RW.toast('Saved ' + filename);
};
RW.readFile = f => f.arrayBuffer();
RW.safeName = s => (s || 'untitled').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 80) || 'untitled';
RW.ls = {
  get(k, d) { try { const v = localStorage.getItem('rw.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('rw.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
})();
