// The side panel, like the Claude app: toolbar buttons at the top right open panes (tasks, terminal, changes, browser, files ...) as tabs in a
// panel beside the chat. The panel can be resized by dragging its edge, maximized over the chat, and closed; tabs close one by one.
// What is open, which tab is in front and the width are remembered.
import { el, esc, emit } from './desk.js';
import { showMenu } from './shelf.js';

const KEY = 'epic-panes';
const st = Object.assign({ open: [], active: null, width: 480, max: false }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const saveSt = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
const defs = new Map();       // id -> { id, icon, title, toolbar, create(box) -> api }
const live = new Map();       // id -> { box, api }
let panel, tabs, body, grip, bar;

/** a pane type. create(box) builds it into box and may return { show(), hide(), destroy(), focus(opts) } */
export function register(def) { defs.set(def.id, def); }

export function mount() {
  panel = document.getElementById('panes'); tabs = document.getElementById('paneTabs'); body = document.getElementById('paneBody');
  grip = document.getElementById('paneGrip'); bar = document.getElementById('paneBar');
  for (const d of defs.values()) {
    if (!d.toolbar) continue;
    const b = el('button', 'icon-btn tb', `<span class="ms">${d.icon}</span>`); b.title = d.title + (d.keys ? ` (${d.keys})` : ''); b.dataset.pane = d.id;
    b.addEventListener('click', () => toggle(d.id));
    bar.appendChild(b);
  }
  const more = el('button', 'icon-btn tb', '<span class="ms">more_horiz</span>'); more.title = 'More';
  more.addEventListener('click', () => showMenu(more, null, [
    ...[...defs.values()].filter(d => !d.toolbar).map(d => ({ icon: d.icon, label: d.title, fn: () => open(d.id) })),
    { icon: st.max ? 'close_fullscreen' : 'open_in_full', label: st.max ? 'Restore the panel' : 'Maximize the panel', fn: () => setMax(!st.max) },
    { icon: 'right_panel_close', label: 'Close all panes', fn: () => [...st.open].forEach(close) },
  ]));
  bar.appendChild(more);
  document.getElementById('paneMax').addEventListener('click', () => setMax(!st.max));
  document.getElementById('paneClose').addEventListener('click', () => { if (st.active) close(st.active); });
  // resize by dragging the panel's left edge
  grip.addEventListener('pointerdown', e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); document.body.classList.add('resizing');
    const move = ev => { st.width = Math.round(Math.max(300, Math.min(innerWidth - 380, innerWidth - ev.clientX))); panel.style.width = st.width + 'px'; changed(); };
    const up = () => { grip.removeEventListener('pointermove', move); document.body.classList.remove('resizing'); saveSt(); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', up, { once: true });
  });
  grip.addEventListener('dblclick', () => { st.width = 480; panel.style.width = '480px'; saveSt(); changed(); });
  addEventListener('resize', changed);
  new ResizeObserver(changed).observe(body);
  st.open = st.open.filter(id => defs.has(id));
  if (!st.open.includes(st.active)) st.active = st.open[0] || null;
  if (st.active) ensure(st.active);
  render();
}

function ensure(id) {
  if (live.has(id)) return live.get(id);
  const d = defs.get(id);
  const box = el('div', 'pane'); box.dataset.pane = id; body.appendChild(box);
  const rec = { box, api: {} };
  live.set(id, rec);
  try { rec.api = d.create(box) || {}; } catch (e) { console.error(e); box.textContent = 'This pane failed to load: ' + e.message; }
  return rec;
}

function render() {
  const on = st.open.length > 0;
  panel.hidden = !on; grip.hidden = !on || st.max;
  document.body.classList.toggle('panes-open', on);
  document.body.classList.toggle('panes-max', on && st.max);
  panel.style.width = st.max ? '' : st.width + 'px';
  tabs.innerHTML = '';
  for (const id of st.open) {
    const d = defs.get(id);
    const t = el('div', 'ptab' + (id === st.active ? ' on' : ''), `<span class="ms">${d.icon}</span><span class="nm">${esc(d.title)}</span><button class="x" title="Close"><span class="ms">close</span></button>`);
    t.addEventListener('click', e => { if (e.target.closest('.x')) close(id); else activate(id); });
    t.addEventListener('auxclick', e => { if (e.button === 1) close(id); });
    tabs.appendChild(t);
  }
  for (const [id, r] of live) {
    const show = id === st.active;
    if (r.box.hidden === show) { r.box.hidden = !show; try { (show ? r.api.show : r.api.hide)?.(); } catch {} }
  }
  // the toolbar sits at the top right: in the chat's top bar, or in the panel's head while the panel is open (as in the Claude app)
  const head = panel.querySelector('.pane-head'), top = document.getElementById('top');
  if (on && bar.parentElement !== head) head.insertBefore(bar, tabs.nextSibling);
  else if (!on && bar.parentElement !== top) top.appendChild(bar);
  bar.querySelectorAll('[data-pane]').forEach(b => b.classList.toggle('on', st.open.includes(b.dataset.pane) && b.dataset.pane === st.active));
  document.getElementById('paneMax').querySelector('.ms').textContent = st.max ? 'close_fullscreen' : 'open_in_full';
  saveSt(); changed();
}

let raf = 0;
function changed() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; emit('layout'); }); }

export function open(id, opts) {
  if (!defs.has(id)) return null;
  if (!st.open.includes(id)) st.open.push(id);
  st.active = id;
  const r = ensure(id);
  render();
  if (opts) { try { r.api.focus?.(opts); } catch (e) { console.error(e); } }
  return r.api;
}
export function activate(id) { if (st.open.includes(id)) { st.active = id; ensure(id); render(); } }
export function close(id) {
  const i = st.open.indexOf(id); if (i < 0) return;
  st.open.splice(i, 1);
  const r = live.get(id);
  if (r) { try { r.api.destroy?.(); } catch {} r.box.remove(); live.delete(id); }
  if (st.active === id) st.active = st.open[Math.min(i, st.open.length - 1)] || null;
  if (st.active) ensure(st.active);
  if (!st.open.length) st.max = false;
  render();
}
/** the toolbar buttons: open it, bring it to the front, or close it when it is already in front */
export function toggle(id) { if (st.active === id && st.open.includes(id)) close(id); else open(id); }
export function setMax(on) { st.max = !!on && st.open.length > 0; render(); }
export const isShowing = id => st.active === id && st.open.includes(id) && !panel.hidden;
export const api = id => (live.get(id) || {}).api || null;
