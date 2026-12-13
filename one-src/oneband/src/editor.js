/* oneBand — region editors: piano roll, drum step grid, audio region editor */
(() => {
'use strict';
const RW = window.RW;
const h = RW.h;
const KW = 58;
const SNAPS = [['1/1', 4], ['1/2', 2], ['1/4', 1], ['1/8', 0.5], ['1/16', 0.25], ['1/32', 0.125], ['1/8 T', 1 / 3], ['1/16 T', 1 / 6], ['Off', 0]];
const E = RW.editor = {
  pr: { ppb: 80, rowH: 14, tool: 'pointer', snap: 0.25, len: 'last', lastLen: 0.25, chord: 'off', lock: false, vel: 0.8 },
  sel: new Set(), clip: null, stepRes: 0.25, drumView: 'steps', lastRegion: null,
};
E.target = () => { const id = RW.state.editRegion; const f = id && RW.regionById(id); return f || null; };
E.mount = el => { E.el = el; E.render(); };
E.onSelect = () => { const t = E.target(); const id = t && t.region.id; if (id !== E.lastRegion) { E.sel.clear(); } E.render(); };
E.render = () => {
  if (!E.el) return;
  const f = E.target();
  const was = E.prEls;
  if (was && was.scroller.isConnected) E.prScroll = { id: was.r.id, l: was.scroller.scrollLeft, t: was.scroller.scrollTop };
  E.prEls = null; E.stepEls = null;
  if (!f) { E.lastRegion = null; E.el.replaceChildren(E.emptyState()); return; }
  const first = E.lastRegion !== f.region.id;
  E.lastRegion = f.region.id;
  if (!f.region.notes) { E.el.replaceChildren(E.audioEditor(f.track, f.region)); return; }
  if (f.track.kind === 'drums' && E.drumView === 'steps') {
    const old = E.el.querySelector('.steps-scroll'), keep = old && E.lastStep === f.region.id ? old.scrollLeft : 0;
    E.el.replaceChildren(E.stepEditor(f.track, f.region));
    E.lastStep = f.region.id;
    const sc = E.el.querySelector('.steps-scroll'); if (sc && keep) sc.scrollLeft = keep;
    return;
  }
  E.el.replaceChildren(E.pianoRoll(f.track, f.region, first));
  if (E.prMount) E.prMount(); // size, scroll and paint in this frame, so a re-render doesn't flash or jump
};
E.emptyState = () => {
  const tr = RW.track(RW.state.selTrack);
  return h('div', { class: 'empty-state' },
    h('div', { class: 'es-title' }, 'Nothing open in the editor'),
    h('p', null, 'Double-click an empty spot on an instrument or drum lane to make a region, or double-click a region to edit its notes or audio.'),
    tr && tr.kind !== 'audio' ? h('button', { class: 'btn primary', type: 'button', onclick: () => {
      const bpb = RW.bpb(); const start = Math.floor(RW.state.playhead / bpb) * bpb;
      const r = { id: RW.uid('r_'), name: tr.name, start, length: bpb * 2, clipLen: bpb * 2, notes: [] };
      RW.commit(() => { tr.regions.push(r); RW.state.selRegions = new Set([r.id]); RW.state.editRegion = r.id; });
    } }, RW.ic('plus'), `New 2-bar region on “${tr.name}”`) : null);
};

/* ===================== Piano roll ===================== */
E.defaultLen = () => { const pr = E.pr; return pr.len === 'last' ? pr.lastLen : +pr.len || pr.snap || 0.25; };
E.pianoRoll = (tr, r, first) => {
  const pr = E.pr, P = RW.project;
  const snapSel = RW.select(SNAPS.map(([l, v]) => ({ label: l, value: v })), pr.snap, v => { pr.snap = +v; draw(); }, { 'aria-label': 'Snap', title: 'Grid snap' });
  const lenSel = RW.select([{ label: 'Last used', value: 'last' }, ...SNAPS.slice(0, 8).map(([l, v]) => ({ label: l, value: v }))], pr.len, v => { pr.len = v; }, { 'aria-label': 'Note length', title: 'Length of new notes' });
  const chordSel = RW.select(Object.keys(RW.CHORDS).map(k => ({ label: k === 'off' ? 'Single notes' : k, value: k })), pr.chord, v => { pr.chord = v; }, { 'aria-label': 'Chord stamp', title: 'Chord stamp: draw whole chords with one click' });
  const keySel = RW.select(RW.NOTE_NAMES.map((n, i) => ({ label: n, value: i })), P.key, v => RW.commit(() => { P.key = +v; }, 'meta'), { 'aria-label': 'Key', title: 'Key' });
  const scaleSel = RW.select(Object.keys(RW.SCALES), P.scale, v => RW.commit(() => { P.scale = v; }, 'meta'), { 'aria-label': 'Scale', title: 'Scale (highlighted rows)' });
  const toolBtn = (t, icon, title) => h('button', { class: 'seg' + (pr.tool === t ? ' on' : ''), type: 'button', title, 'aria-pressed': pr.tool === t ? 'true' : 'false', onclick: e => { pr.tool = t; e.currentTarget.parentNode.querySelectorAll('.seg').forEach(b => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); }); scroller.dataset.tool = t; } }, RW.ic(icon));
  const velKnob = RW.knob({ label: 'Velocity', min: 0.05, max: 1, value: pr.vel, def: 0.8, size: 26, fmt: v => Math.round(v * 127),
    onStart: () => { if (E.sel.size) RW.begin(); }, onInput: v => { pr.vel = v; if (E.sel.size) { E.sel.forEach(n => { n.v = v; }); draw(); E.notesChanged(true); } } });
  const bar = h('div', { class: 'ed-bar' },
    h('div', { class: 'ed-title', style: { '--c': tr.color } }, h('span', { class: 'dot' }), h('input', { class: 'ed-name', value: r.name || tr.name, 'aria-label': 'Region name', onchange: e => RW.commit(() => { r.name = e.target.value; }, 'regions') })),
    tr.kind === 'drums' ? h('div', { class: 'segs' }, h('button', { class: 'seg', type: 'button', onclick: () => { E.drumView = 'steps'; E.render(); } }, 'Steps'), h('button', { class: 'seg on', type: 'button' }, 'Piano roll')) : null,
    h('div', { class: 'segs', role: 'group', 'aria-label': 'Tool' }, toolBtn('pointer', 'pointer', 'Select & move (V)'), toolBtn('draw', 'pencil', 'Draw notes (B)'), toolBtn('erase', 'eraser', 'Erase (E)')),
    h('label', { class: 'fld' }, h('span', null, 'Snap'), snapSel),
    h('label', { class: 'fld' }, h('span', null, 'Length'), lenSel),
    h('label', { class: 'fld' }, h('span', null, 'Chord'), chordSel),
    h('label', { class: 'fld' }, h('span', null, 'Scale'), keySel, scaleSel),
    RW.toggle('Lock to scale', pr.lock, v => { pr.lock = v; }, 'New and moved notes stay in the scale'),
    h('div', { class: 'ed-sep' }),
    h('button', { class: 'btn small', type: 'button', title: 'Slide: selected notes glide from the previous note (portamento)', onclick: () => E.toggleGlide() }, RW.ic('glide'), 'Glide'),
    h('button', { class: 'btn small', type: 'button', title: 'Chance that each selected note plays', onclick: e => E.probMenu(e.currentTarget) }, RW.ic('dice'), 'Chance'),
    velKnob,
    h('button', { class: 'btn small', type: 'button', onclick: e => E.toolsMenu(e.currentTarget) }, RW.ic('sparkle'), 'Tools'),
    h('div', { class: 'ed-sep' }),
    h('label', { class: 'fld' }, h('span', null, 'Length (bars)'), h('input', { class: 'num', type: 'number', min: 0.25, step: 0.25, value: +(r.clipLen / RW.bpb()).toFixed(3), 'aria-label': 'Region content length in bars',
      onchange: e => { const v = Math.max(0.0625, +e.target.value * RW.bpb()); RW.commit(() => { const looped = r.length > r.clipLen + 1e-6; r.clipLen = v; if (!looped) r.length = v; }, 'regions'); } })),
    RW.btn('zoomOut', 'Zoom out', () => { pr.ppb = Math.max(12, pr.ppb / 1.25); draw(); }), RW.btn('zoomIn', 'Zoom in', () => { pr.ppb = Math.min(600, pr.ppb * 1.25); draw(); }));
  const keys = h('canvas', { class: 'pr-keys', 'aria-label': 'Piano keys: click to hear a note' });
  const cv = h('canvas', { class: 'pr-cv' });
  const spacer = h('div', { class: 'pr-spacer' });
  const scroller = h('div', { class: 'pr-scroll', tabindex: 0, 'aria-label': 'Piano roll grid', dataset: { tool: pr.tool } }, cv, spacer);
  const velCv = h('canvas', { class: 'vel-cv' });
  const ph = h('div', { class: 'pr-ph', hidden: true }); // playhead: moved with a transform, so playback doesn't repaint the grid
  const root = h('div', { class: 'ed pr' }, bar,
    h('div', { class: 'pr-main' }, keys, scroller, ph),
    h('div', { class: 'pr-vel' }, h('div', { class: 'vel-lbl' }, 'Velocity'), velCv));
  E.prEls = { tr, r, cv, keys, scroller, spacer, velCv, ph };
  const size = () => { spacer.style.width = KW * 0 + (Math.max(r.length, r.clipLen) + 8) * pr.ppb + 'px'; spacer.style.height = 128 * pr.rowH + 'px'; };
  const draw = () => { size(); E.drawPR(); };
  E.drawNow = draw;
  let painting = false; // one repaint per frame however many scroll events arrive
  scroller.addEventListener('scroll', () => {
    E.prScroll = { id: r.id, l: scroller.scrollLeft, t: scroller.scrollTop };
    if (painting) return; painting = true;
    requestAnimationFrame(() => { painting = false; E.drawPR(); E.frame(); });
  });
  new ResizeObserver(() => E.drawPR()).observe(scroller);
  let zq = null;
  scroller.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) { E.userScrollAt = performance.now(); return; }
    e.preventDefault();
    const rr = scroller.getBoundingClientRect(), px = e.clientX - rr.left;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const f = Math.exp(-RW.clamp(dy, -160, 160) * 0.0022);
    if (zq) { zq.f *= f; return; }
    zq = { f, b: (px + scroller.scrollLeft) / pr.ppb, px };
    requestAnimationFrame(() => { const q = zq; zq = null; pr.ppb = RW.clamp(pr.ppb * q.f, 12, 600); size(); scroller.scrollLeft = q.b * pr.ppb - q.px; E.drawPR(); });
  }, { passive: false });
  scroller.addEventListener('pointerdown', e => E.prDown(e));
  scroller.addEventListener('contextmenu', e => e.preventDefault());
  scroller.addEventListener('pointermove', e => E.prHover(e));
  keys.addEventListener('pointerdown', e => { const rr = keys.getBoundingClientRect(); const p = 127 - Math.floor((e.clientY - rr.top + scroller.scrollTop) / pr.rowH); RW.engine.preview(tr.id, p, 0.85, 0.45); });
  velCv.addEventListener('pointerdown', e => E.velDown(e));
  // Called by E.render once the roll is in the page. A re-render of the same region (after an undo, a tempo
  // change, a mute…) keeps the view where it was; it used to jump to the top of the keyboard.
  E.prMount = () => {
    E.prMount = null;
    size();
    const keep = E.prScroll && E.prScroll.id === r.id ? E.prScroll : null;
    if (keep && !first) { scroller.scrollTop = keep.t; scroller.scrollLeft = keep.l; }
    else {
      const ps = r.notes.map(n => n.p); const mid = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 60;
      scroller.scrollTop = (127 - mid) * pr.rowH - scroller.clientHeight / 2;
      scroller.scrollLeft = 0;
    }
    E.prScroll = { id: r.id, l: scroller.scrollLeft, t: scroller.scrollTop };
    E.drawPR(); E.frame();
  };
  return root;
};
E.colors = () => ({ white: RW.css('--pr-white'), black: RW.css('--pr-black'), line: RW.css('--line'), strong: RW.css('--line-strong'), out: RW.css('--pr-out'), root: RW.css('--pr-root'), fg: RW.css('--fg'), accent: RW.css('--accent'), muted: RW.css('--muted'), panel: RW.css('--panel') });
E.drawPR = () => {
  const els = E.prEls; if (!els) return;
  const { tr, r, cv, keys, scroller, velCv } = els, pr = E.pr, P = RW.project;
  const W = scroller.clientWidth, H = scroller.clientHeight; if (!W || !H) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const C = E.colors();
  fitCanvas(cv, W, H, dpr, true);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalAlpha = 1; g.setLineDash([]);
  g.fillStyle = C.panel; g.fillRect(0, 0, W, H);
  const sl = scroller.scrollLeft, st = scroller.scrollTop, ppb = pr.ppb, rh = pr.rowH;
  const pTop = Math.ceil(127 - st / rh), pBot = Math.floor(127 - (st + H) / rh);
  const highlight = P.scale !== 'chromatic';
  for (let p = pTop; p >= Math.max(0, pBot); p--) {
    const y = (127 - p) * rh - st;
    g.fillStyle = RW.isBlack(p) ? C.black : C.white; g.fillRect(0, y, W, rh);
    if (highlight && !RW.inScale(p, P.key, P.scale)) { g.fillStyle = C.out; g.fillRect(0, y, W, rh); }
    if ((((p - P.key) % 12) + 12) % 12 === 0) { g.fillStyle = C.root; g.fillRect(0, y, W, rh); }
    if (p % 12 === 0) { g.fillStyle = C.strong; g.fillRect(0, y + rh - 1, W, 1); }
  }
  const bpb = RW.bpb(), b0 = Math.floor(sl / ppb), b1 = Math.ceil((sl + W) / ppb);
  const sub = pr.snap && pr.snap * ppb >= 7 ? pr.snap : (ppb >= 28 ? 0.25 : 1);
  for (let b = Math.floor(b0 / sub) * sub; b <= b1; b += sub) {
    const x = Math.round(b * ppb - sl) + 0.5;
    const isBar = Math.abs(b / bpb - Math.round(b / bpb)) < 1e-6, isBeat = Math.abs(b - Math.round(b)) < 1e-6;
    g.fillStyle = isBar ? C.strong : C.line; g.globalAlpha = isBar || isBeat ? 1 : 0.45;
    g.fillRect(x - 0.5, 0, 1, H);
  }
  g.globalAlpha = 1;
  // outside content
  const cEnd = r.clipLen * ppb - sl;
  g.fillStyle = C.panel; g.globalAlpha = 0.55; g.fillRect(Math.max(0, cEnd), 0, W, H); g.globalAlpha = 1;
  g.fillStyle = C.accent; g.fillRect(Math.round(cEnd), 0, 2, H);
  // ghost repetitions
  const reps = Math.ceil(r.length / r.clipLen - 1e-9);
  g.fillStyle = tr.color;
  for (let k = 1; k < reps && k < 64; k++) {
    g.globalAlpha = 0.18;
    for (const n of r.notes) { if (n.t >= r.clipLen) continue; const x = (k * r.clipLen + n.t) * ppb - sl; if (x > W) break; const y = (127 - n.p) * rh - st; if (y < -rh || y > H) continue; g.fillRect(x, y + 1, Math.max(2, n.d * ppb - 1), rh - 2); }
  }
  g.globalAlpha = 1;
  // notes
  const sorted = r.notes.slice().sort((a, b) => a.t - b.t);
  g.font = '600 9.5px "Google Sans", sans-serif'; g.textBaseline = 'middle';
  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i];
    const x = n.t * ppb - sl, w = Math.max(3, n.d * ppb - 1), y = (127 - n.p) * rh - st;
    if (x > W || x + w < 0 || y > H || y + rh < 0) { if (!n.g) continue; }
    const sel = E.sel.has(n);
    const prob = n.pr != null && n.pr < 1;
    if (n.g) { // glide connector from the previous note
      let prev = null; for (let j = i - 1; j >= 0; j--) if (sorted[j].t < n.t - 1e-6) { prev = sorted[j]; break; }
      if (prev) {
        const px = (prev.t + prev.d) * ppb - sl, py = (127 - prev.p) * rh - st + rh / 2;
        g.strokeStyle = sel ? C.accent : tr.color; g.lineWidth = 2; g.setLineDash([4, 3]);
        g.beginPath(); g.moveTo(Math.min(px, x), py); g.lineTo(x + Math.min(w, 10), y + rh / 2); g.stroke(); g.setLineDash([]);
      }
    }
    if (x > W || x + w < 0 || y > H || y + rh < 0) continue;
    g.globalAlpha = (0.38 + 0.62 * (n.v ?? 0.8)) * (prob ? 0.45 + 0.55 * n.pr : 1);
    g.fillStyle = tr.color;
    roundRect(g, x, y + 1, w, rh - 2, 2.5); g.fill();
    g.globalAlpha = 1;
    if (sel) { g.strokeStyle = C.fg; g.lineWidth = 1.5; roundRect(g, x + 0.5, y + 1.5, w - 1, rh - 3, 2.5); g.stroke(); }
    if (prob) { g.strokeStyle = tr.color; g.setLineDash([3, 2]); g.lineWidth = 1; roundRect(g, x + 0.5, y + 1.5, w - 1, rh - 3, 2.5); g.stroke(); g.setLineDash([]); }
    if (n.g) { g.fillStyle = '#000'; g.globalAlpha = 0.45; g.beginPath(); g.moveTo(x + 1, y + rh - 2); g.lineTo(x + Math.min(9, w), y + 2); g.lineTo(x + 1, y + 2); g.fill(); g.globalAlpha = 1; }
    if (w > 30 && rh >= 11) { g.fillStyle = '#10131a'; g.globalAlpha = 0.75; g.fillText(RW.noteName(n.p) + (prob ? ' ' + Math.round(n.pr * 100) + '%' : ''), x + (n.g ? 11 : 4), y + rh / 2 + 0.5); g.globalAlpha = 1; }
  }
  // rubber band
  if (E.band) { g.strokeStyle = C.accent; g.fillStyle = C.accent; g.globalAlpha = 0.12; g.fillRect(E.band.x, E.band.y, E.band.w, E.band.h); g.globalAlpha = 1; g.strokeRect(E.band.x + 0.5, E.band.y + 0.5, E.band.w, E.band.h); }
  // keys
  const kh = keys.clientHeight || H;
  fitCanvas(keys, KW, kh, dpr);
  const k = keys.getContext('2d'); k.setTransform(dpr, 0, 0, dpr, 0, 0);
  k.clearRect(0, 0, KW, kh);
  k.font = '600 9px "Roboto Mono", monospace'; k.textBaseline = 'middle';
  for (let p = pTop; p >= Math.max(0, pBot); p--) {
    const y = (127 - p) * rh - st, black = RW.isBlack(p);
    k.fillStyle = black ? '#23262d' : '#eef0f3'; k.fillRect(0, y, black ? KW * 0.62 : KW, rh);
    if (black) { k.fillStyle = '#eef0f3'; k.fillRect(KW * 0.62, y, KW * 0.38, rh); }
    k.fillStyle = '#9aa1ad'; k.fillRect(0, y + rh - 0.5, KW, 0.5);
    if (p % 12 === 0) { k.fillStyle = '#4a5160'; k.fillText(RW.noteName(p), KW - 26, y + rh / 2); }
  }
  E.drawVel();
};
// Resizing a canvas reallocates it, so only do it when the size really changed.
function fitCanvas(c, w, hh, dpr, css) {
  const bw = Math.max(1, Math.round(w * dpr)), bh = Math.max(1, Math.round(hh * dpr));
  if (c.width !== bw) c.width = bw;
  if (c.height !== bh) c.height = bh;
  if (css) { const sw = w + 'px', sh = hh + 'px'; if (c.style.width !== sw) c.style.width = sw; if (c.style.height !== sh) c.style.height = sh; }
}
function roundRect(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
E.drawVel = () => {
  const els = E.prEls; if (!els) return;
  const { tr, r, velCv, scroller } = els;
  const W = velCv.clientWidth, H = velCv.clientHeight; if (!W) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  fitCanvas(velCv, W, H, dpr);
  const g = velCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const sl = scroller.scrollLeft, ppb = E.pr.ppb;
  for (const n of r.notes) {
    const x = n.t * ppb - sl; if (x < -4 || x > W) continue;
    const vh = (n.v ?? 0.8) * (H - 6);
    g.fillStyle = tr.color; g.globalAlpha = E.sel.has(n) ? 1 : 0.6;
    g.fillRect(x, H - vh, 2, vh); g.fillRect(x - 2, H - vh - 1, 6, 3);
  }
  g.globalAlpha = 1;
};
E.toBP = e => { const { scroller } = E.prEls; const rr = scroller.getBoundingClientRect(); const px = e.clientX - rr.left, py = e.clientY - rr.top; return { px, py, b: (px + scroller.scrollLeft) / E.pr.ppb, p: 127 - Math.floor((py + scroller.scrollTop) / E.pr.rowH) }; };
E.hit = (q) => {
  const { r, scroller } = E.prEls, ppb = E.pr.ppb, rh = E.pr.rowH, sl = scroller.scrollLeft, st = scroller.scrollTop;
  for (let i = r.notes.length - 1; i >= 0; i--) {
    const n = r.notes[i]; const x0 = n.t * ppb - sl, x1 = (n.t + n.d) * ppb - sl, y0 = (127 - n.p) * rh - st;
    if (q.px >= x0 && q.px <= x1 + 2 && q.py >= y0 && q.py < y0 + rh) {
      const w = x1 - x0;
      return { n, edge: x1 - q.px < Math.min(7, w / 3) ? 'r' : (q.px - x0 < Math.min(5, w / 4) && w > 16 ? 'l' : null) };
    }
  }
  return null;
};
E.snapB = (b, s = E.pr.snap) => s ? Math.round(b / s) * s : b;
E.floorB = (b, s = E.pr.snap) => s ? Math.floor(b / s + 1e-9) * s : b;
E.lockP = (p, dir) => { const P = RW.project; return E.pr.lock ? RW.snapToScale(p, P.key, P.scale, dir) : p; };
// A note stretched past the end of its region's content used to be cut there (and restarted on every loop
// pass, so a long note sounded repeated). Grow the content to the next bar so the note plays in full.
E.fitClip = r => {
  if (!r || !r.notes || !r.notes.length) return false;
  let end = 0;
  for (const n of r.notes) end = Math.max(end, n.t + n.d);
  if (end <= r.clipLen + 1e-6) return false;
  const bpb = RW.bpb(), looped = r.length > r.clipLen + 1e-6;
  r.clipLen = Math.ceil(end / bpb - 1e-9) * bpb;
  r.length = looped ? Math.max(r.length, r.clipLen) : r.clipLen;
  const lenIn = document.querySelector('input[aria-label="Region content length in bars"]');
  if (lenIn) lenIn.value = +(r.clipLen / bpb).toFixed(3);
  return true;
};
E.notesChanged = (live) => {
  const els = E.prEls || E.stepEls;
  const grew = !!E.prEls && E.fitClip(els.r);
  if (grew && E.drawNow) E.drawNow();
  if (els) RW.arrange.redrawRegion(els.r.id);
  if (grew) RW.changed('regions', 'editor');
  else if (!live) RW.changed('notes', 'editor');
};
E.prHover = e => {
  if (e.buttons) return;
  const q = E.toBP(e), hit = E.hit(q), sc = E.prEls.scroller;
  sc.style.cursor = hit ? (hit.edge ? 'ew-resize' : 'grab') : '';
};
E.prDown = e => {
  const els = E.prEls; if (!els) return;
  const { tr, r, scroller } = els, pr = E.pr;
  RW.state.focus = 'editor';
  scroller.focus({ preventScroll: true });
  const q = E.toBP(e);
  if (q.px > scroller.clientWidth || q.py > scroller.clientHeight) { E.userScrollAt = performance.now(); return; } // scrollbars
  e.preventDefault();
  E.busy = true;
  window.addEventListener('pointerup', () => { E.busy = false; }, { once: true });
  let hit = E.hit(q);
  let began = false; const begin = () => { if (!began) { RW.begin(); began = true; } };
  const erase = e.button === 2 || pr.tool === 'erase';
  if (erase) {
    const del = qq => { const hh = E.hit(qq); if (hh) { begin(); r.notes.splice(r.notes.indexOf(hh.n), 1); E.sel.delete(hh.n); E.drawPR(); } };
    del(q);
    const mv = ev => del(E.toBP(ev));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (began) E.notesChanged(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    return;
  }
  let mode, anchor;
  if (!hit && (pr.tool === 'draw' || e.detail >= 2)) {
    begin();
    const t = Math.max(0, E.floorB(q.b)), d = E.defaultLen();
    const root = E.lockP(q.p, 0);
    const ps = RW.chordNotes(root, pr.chord, RW.project.key, RW.project.scale).filter(p => p >= 0 && p <= 127);
    if (!e.shiftKey) E.sel.clear();
    const made = ps.map(p => ({ p, t, d, v: pr.vel }));
    r.notes.push(...made); made.forEach(n => E.sel.add(n));
    ps.forEach((p, i) => setTimeout(() => RW.engine.preview(tr.id, p, pr.vel, 0.3), i * 8));
    anchor = made[0]; mode = 'create';
    if (t + d > r.clipLen && r.length <= r.clipLen + 1e-6) { /* grow region to fit */ const bpb = RW.bpb(); r.clipLen = Math.ceil((t + d) / bpb) * bpb; r.length = r.clipLen; }
  } else if (hit) {
    if (e.shiftKey && !hit.edge) { if (E.sel.has(hit.n)) E.sel.delete(hit.n); else E.sel.add(hit.n); E.drawPR(); return; }
    if (!E.sel.has(hit.n)) { E.sel.clear(); E.sel.add(hit.n); }
    anchor = hit.n; mode = hit.edge === 'r' ? 'resize' : hit.edge === 'l' ? 'resizeL' : 'move';
    if (mode === 'move') RW.engine.preview(tr.id, hit.n.p, hit.n.v, 0.25);
  } else {
    if (!e.shiftKey) E.sel.clear();
    mode = 'band';
  }
  E.drawPR();
  const orig = new Map([...E.sel].map(n => [n, { t: n.t, d: n.d, p: n.p }]));
  const a0 = anchor ? { t: anchor.t, d: anchor.d, p: anchor.p } : null;
  const startSel = new Set(E.sel);
  let dup = false, lastP = anchor ? anchor.p : null;
  const mv = ev => {
    const qq = E.toBP(ev);
    if (mode === 'band') {
      const x0 = Math.min(q.px, qq.px), y0 = Math.min(q.py, qq.py), w = Math.abs(qq.px - q.px), hh = Math.abs(qq.py - q.py);
      E.band = { x: x0, y: y0, w, h: hh };
      const ppb = pr.ppb, rh = pr.rowH, sl = scroller.scrollLeft, st = scroller.scrollTop;
      E.sel = new Set(startSel);
      for (const n of r.notes) { const nx0 = n.t * ppb - sl, nx1 = (n.t + n.d) * ppb - sl, ny = (127 - n.p) * rh - st; if (nx1 >= x0 && nx0 <= x0 + w && ny + rh >= y0 && ny <= y0 + hh) E.sel.add(n); }
      E.drawPR(); return;
    }
    begin();
    if (mode === 'move') {
      if (ev.altKey && !dup) { dup = true; for (const [n, o] of orig) r.notes.push({ ...n, t: o.t, p: o.p }); }
      const nt = Math.max(0, E.snapB(a0.t + (qq.b - q.b)));
      const dt = nt - a0.t;
      let dp = qq.p - q.p;
      for (const [n, o] of orig) { n.t = Math.max(0, o.t + dt); n.p = RW.clamp(E.lockP(o.p + dp, dp >= 0 ? 1 : -1), 0, 127); }
      if (anchor.p !== lastP) { lastP = anchor.p; RW.engine.preview(tr.id, anchor.p, anchor.v, 0.2); }
    } else if (mode === 'resize' || mode === 'create') {
      const minL = pr.snap || 1 / 32;
      const end = E.snapB(a0.t + a0.d + (qq.b - q.b));
      const nd = Math.max(minL, end - a0.t);
      for (const [n, o] of orig) n.d = Math.max(minL, o.d + (nd - a0.d));
      pr.lastLen = anchor.d;
    } else if (mode === 'resizeL') {
      const ns = Math.min(a0.t + a0.d - (pr.snap || 1 / 32), Math.max(0, E.snapB(a0.t + (qq.b - q.b))));
      const dt = ns - a0.t;
      for (const [n, o] of orig) { const nt = Math.max(0, o.t + dt); n.d = Math.max(1 / 32, o.d - (nt - o.t)); n.t = nt; }
    }
    E.drawPR(); E.notesChanged(true);
  };
  const up = () => {
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
    E.band = null; E.drawPR();
    if (mode === 'create' || mode === 'resize') pr.lastLen = anchor.d;
    if (began) E.notesChanged();
  };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
};
E.velDown = e => {
  const els = E.prEls; if (!els) return;
  const { r, velCv, scroller } = els;
  RW.begin();
  const set = ev => {
    const rr = velCv.getBoundingClientRect();
    const x = ev.clientX - rr.left, v = RW.clamp(1 - (ev.clientY - rr.top) / (rr.height - 6), 0.02, 1);
    for (const n of r.notes) {
      if (E.sel.size && !E.sel.has(n)) continue;
      const nx = n.t * E.pr.ppb - scroller.scrollLeft;
      if (Math.abs(nx - x) <= 5) n.v = +v.toFixed(3);
    }
    E.drawPR(); E.notesChanged(true);
  };
  set(e);
  const up = () => { window.removeEventListener('pointermove', set); window.removeEventListener('pointerup', up); E.notesChanged(); };
  window.addEventListener('pointermove', set); window.addEventListener('pointerup', up);
};
/* ----- note commands ----- */
E.selOrAll = () => { const els = E.prEls || E.stepEls; if (!els) return []; return E.sel.size ? [...E.sel] : els.r.notes.slice(); };
E.apply = (fn) => { const els = E.prEls || E.stepEls; if (!els) return; RW.begin(); fn(els.r); if (E.prEls) E.drawPR(); else E.render(); E.notesChanged(); };
E.toggleGlide = () => {
  if (!E.sel.size) { RW.toast('Select the notes that should slide into place, then press Glide'); return; }
  const on = ![...E.sel].every(n => n.g);
  E.apply(() => { E.sel.forEach(n => { if (on) n.g = 1; else delete n.g; }); });
  const tr = E.prEls.tr;
  if (on && tr.instrument && tr.kind !== 'drums' && !(tr.instrument.glide > 0)) RW.toast('Tip: set a Glide time in the Instrument panel to control slide speed');
};
E.probMenu = anchor => {
  RW.menuAt(anchor, [{ head: 'Chance to play (selected notes)' }, ...[100, 90, 75, 50, 33, 25, 10].map(p => ({ label: p + '%', action: () => {
    if (!E.sel.size) { RW.toast('Select notes first'); return; }
    E.apply(() => E.sel.forEach(n => { if (p === 100) delete n.pr; else n.pr = p / 100; }));
  } }))]);
};
E.toolsMenu = anchor => {
  const sn = () => E.pr.snap || 0.25;
  RW.menuAt(anchor, [
    { label: 'Quantize to grid', kbd: 'Q', action: () => E.quantize() },
    { label: 'Quantize 50% (keep feel)', action: () => E.quantize(0.5) },
    { label: 'Legato (fill gaps)', action: () => E.apply(() => { const ns = E.selOrAll().sort((a, b) => a.t - b.t); for (const n of ns) { const nx = ns.find(m => m.t > n.t + 1e-6); if (nx) n.d = nx.t - n.t; } }) },
    { label: 'Humanize timing & velocity', action: () => E.apply(() => E.selOrAll().forEach(n => { n.t = Math.max(0, n.t + (Math.random() - 0.5) * 0.04); n.v = RW.clamp((n.v ?? 0.8) + (Math.random() - 0.5) * 0.18, 0.05, 1); })) },
    { label: 'Strum chords', action: () => E.strum(0.04) },
    { label: 'Arpeggiate…', action: () => E.arpDialog() },
    { sep: true },
    { label: 'Transpose up an octave', action: () => E.apply(() => E.selOrAll().forEach(n => { n.p = Math.min(127, n.p + 12); })) },
    { label: 'Transpose down an octave', action: () => E.apply(() => E.selOrAll().forEach(n => { n.p = Math.max(0, n.p - 12); })) },
    { label: 'Fold into scale', action: () => E.apply(() => E.selOrAll().forEach(n => { n.p = RW.snapToScale(n.p, RW.project.key, RW.project.scale, 0); })) },
    { label: 'Reverse', action: () => E.apply(r => { const ns = E.selOrAll(); const s = Math.min(...ns.map(n => n.t)), e = Math.max(...ns.map(n => n.t + n.d)); ns.forEach(n => { n.t = s + (e - (n.t + n.d) - s); }); }) },
    { label: 'Double speed', action: () => E.apply(() => { const ns = E.selOrAll(); const s = Math.min(...ns.map(n => n.t)); ns.forEach(n => { n.t = s + (n.t - s) / 2; n.d /= 2; }); }) },
    { label: 'Half speed', action: () => E.apply(r => { const ns = E.selOrAll(); const s = Math.min(...ns.map(n => n.t)); ns.forEach(n => { n.t = s + (n.t - s) * 2; n.d *= 2; }); const end = Math.max(...r.notes.map(n => n.t + n.d)); if (end > r.clipLen && r.length <= r.clipLen + 1e-6) { const bpb = RW.bpb(); r.clipLen = r.length = Math.ceil(end / bpb) * bpb; } }) },
    { label: 'Set velocity of selection…', action: () => E.velDialog() },
    { sep: true },
    { label: 'Select all', kbd: 'Ctrl+A', action: () => { E.sel = new Set(E.prEls.r.notes); E.drawPR(); } },
    { label: 'Delete selected', kbd: 'Del', action: () => E.deleteSel() },
  ].map(x => x));
  void sn;
};
E.quantize = (strength = 1) => E.apply(() => { const s = E.pr.snap || 0.25; E.selOrAll().forEach(n => { const q = Math.round(n.t / s) * s; n.t = Math.max(0, n.t + (q - n.t) * strength); if (strength === 1) n.d = Math.max(s, Math.round(n.d / s) * s); }); });
E.strum = amt => E.apply(() => {
  const ns = E.selOrAll().sort((a, b) => a.t - b.t || a.p - b.p);
  const groups = []; for (const n of ns) { const g = groups.find(g => Math.abs(g[0].t - n.t) < 1 / 32); if (g) g.push(n); else groups.push([n]); }
  for (const g of groups) g.sort((a, b) => a.p - b.p).forEach((n, i) => { const end = n.t + n.d; n.t += i * amt; n.d = Math.max(1 / 32, end - n.t); });
});
E.velDialog = () => {
  const inp = h('input', { type: 'range', min: 1, max: 127, value: 100, id: 'vel-set', 'aria-label': 'Velocity' }); const out = h('output', null, '100');
  inp.oninput = () => { out.textContent = inp.value; };
  RW.dialog({ title: 'Set velocity', body: h('div', { class: 'stack' }, h('label', { class: 'lbl', for: 'vel-set' }, 'Velocity (1–127)'), h('div', { class: 'row' }, inp, out)),
    actions: [{ label: 'Cancel' }, { label: 'Apply', primary: true, action: () => E.apply(() => E.selOrAll().forEach(n => { n.v = inp.value / 127; })) }] });
};
E.arpDialog = () => {
  const st = { pattern: 'up', rate: '1/16', oct: 1, gate: 0.8 };
  const body = h('div', { class: 'form-grid' },
    h('label', null, 'Pattern'), RW.select(['up', 'down', 'up-down', 'random', 'as drawn'], st.pattern, v => { st.pattern = v; }),
    h('label', null, 'Rate'), RW.select(['1/4', '1/8', '1/8t', '1/16', '1/16t', '1/32'], st.rate, v => { st.rate = v; }),
    h('label', null, 'Octaves'), RW.select(['1', '2', '3'], '1', v => { st.oct = +v; }),
    h('label', null, 'Gate'), RW.select([{ label: 'Short (40%)', value: 0.4 }, { label: 'Normal (80%)', value: 0.8 }, { label: 'Legato (100%)', value: 1 }], 0.8, v => { st.gate = +v; }));
  RW.dialog({ title: 'Arpeggiate chords', body: h('div', null, h('p', { class: 'muted-p' }, 'Turns each chord in the selection (or the whole region) into a pattern of single notes.'), body),
    actions: [{ label: 'Cancel' }, { label: 'Arpeggiate', primary: true, action: () => E.apply(r => {
      const ns = E.selOrAll().sort((a, b) => a.t - b.t);
      const groups = []; for (const n of ns) { const g = groups.find(g => Math.abs(g.t - n.t) < 1 / 32); if (g) g.notes.push(n); else groups.push({ t: n.t, notes: [n] }); }
      const step = RW.DIVS[st.rate] || 0.25;
      const out = [];
      for (const g of groups) {
        const end = Math.max(...g.notes.map(n => n.t + n.d));
        let seq = [];
        const base = st.pattern === 'as drawn' ? g.notes.map(n => n.p) : g.notes.map(n => n.p).sort((a, b) => a - b);
        for (let o = 0; o < st.oct; o++) seq.push(...base.map(p => p + 12 * o));
        if (st.pattern === 'down') seq.reverse();
        if (st.pattern === 'up-down' && seq.length > 2) seq = seq.concat(seq.slice(1, -1).reverse());
        const v = g.notes[0].v ?? 0.8;
        let i = 0;
        for (let t = g.t; t < end - 1e-6; t += step, i++) {
          const p = st.pattern === 'random' ? seq[Math.floor(Math.random() * seq.length)] : seq[i % seq.length];
          out.push({ p: Math.min(127, p), t, d: Math.min(step * st.gate, end - t), v });
        }
        g.notes.forEach(n => r.notes.splice(r.notes.indexOf(n), 1));
      }
      r.notes.push(...out); E.sel = new Set(out);
    }) }] });
};
E.deleteSel = () => { if (!E.sel.size) return false; E.apply(r => { r.notes = r.notes.filter(n => !E.sel.has(n)); E.sel.clear(); }); return true; };
E.key = e => {
  const els = E.prEls || E.stepEls; if (!els) return false;
  const mod = e.ctrlKey || e.metaKey, k = e.key;
  if (k === 'Delete' || k === 'Backspace') return E.deleteSel();
  if (mod && k.toLowerCase() === 'a') { E.sel = new Set(els.r.notes); E.prEls ? E.drawPR() : E.render(); return true; }
  if (mod && k.toLowerCase() === 'c') { if (!E.sel.size) return false; const s0 = Math.min(...[...E.sel].map(n => n.t)); E.clip = [...E.sel].map(n => ({ ...n, t: n.t - s0 })); RW.toast(`Copied ${E.sel.size} note${E.sel.size > 1 ? 's' : ''}`); return true; }
  if (mod && k.toLowerCase() === 'x') { if (!E.sel.size) return false; E.key({ key: 'c', ctrlKey: true }); return E.deleteSel(); }
  if (mod && k.toLowerCase() === 'v') {
    if (!E.clip) return false;
    const at = RW.state.playhead >= els.r.start && RW.state.playhead < els.r.start + els.r.length ? (RW.state.playhead - els.r.start) % els.r.clipLen : (E.sel.size ? Math.max(...[...E.sel].map(n => n.t + n.d)) : 0);
    E.apply(r => { const add = E.clip.map(n => ({ ...n, t: E.floorB(at) + n.t })); r.notes.push(...add); E.sel = new Set(add); });
    return true;
  }
  if (mod && k.toLowerCase() === 'd') { if (!E.sel.size) return false; E.apply(r => { const ns = [...E.sel]; const s = Math.min(...ns.map(n => n.t)), en = Math.max(...ns.map(n => n.t + n.d)); const add = ns.map(n => ({ ...n, t: n.t + (en - s) })); r.notes.push(...add); E.sel = new Set(add); }); return true; }
  if (!mod && E.prEls) {
    if (k === 'ArrowUp' || k === 'ArrowDown') { if (!E.sel.size) return false; const d = (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1); E.apply(() => E.sel.forEach(n => { n.p = RW.clamp(E.pr.lock && !e.shiftKey ? RW.snapToScale(n.p + d, RW.project.key, RW.project.scale, d) : n.p + d, 0, 127); })); const f = [...E.sel][0]; RW.engine.preview(els.tr.id, f.p, f.v, 0.2); return true; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { if (!E.sel.size) return false; const s = e.shiftKey ? RW.bpb() : (E.pr.snap || 0.25); const d = (k === 'ArrowRight' ? 1 : -1) * s; E.apply(() => E.sel.forEach(n => { n.t = Math.max(0, n.t + d); })); return true; }
    if (k === 'q' || k === 'Q') { E.quantize(); return true; }
    if (k === 'g' || k === 'G') { E.toggleGlide(); return true; }
    if (k === 'v' || k === 'V') { E.pr.tool = 'pointer'; E.render(); return true; }
    if (k === 'b' || k === 'B') { E.pr.tool = 'draw'; E.render(); return true; }
    if (k === 'e' || k === 'E') { E.pr.tool = 'erase'; E.render(); return true; }
  }
  return false;
};

/* ===================== Drum step grid ===================== */
const PATTERNS = {
  'Four on the floor': { 36: 'x...x...x...x...', 39: '....x.......x...', 42: '..x...x...x...x.', 46: '..............x.' },
  'Boom bap': { 36: 'x......x..x.....', 38: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.' },
  'Trap': { 36: 'x.....x...x.....', 38: '........x.......', 42: 'x.xxx.x.x.xxx.xx', 46: '.......o........' },
  'Rock': { 36: 'x.......x.x.....', 38: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.', 49: 'x...............' },
  'Breakbeat': { 36: 'x.........x.....', 38: '....x..o.o..x..o', 42: 'x.x.x.x.x.x.x.x.' },
  'Reggaeton': { 36: 'x...x...x...x...', 38: '...x..x....x..x.', 42: 'x.x.x.x.x.x.x.x.' },
  'Drum & bass': { 36: 'x.........x.....', 38: '....x.......x...', 42: 'xoxoxoxoxoxoxoxo' },
  'Bossa': { 36: 'x..x..x.x..x..x.', 37: 'x..x...x..x..x..', 42: 'x.x.x.x.x.x.x.x.' },
  'Lo-fi shuffle': { 36: 'x......x.x......', 38: '....x.......x...', 42: 'x.oxx.ox x.oxx.o'.replace(' ', '.'), 70: '..x...x...x...x.' },
};
E.stepEditor = (tr, r) => {
  const def = RW.normalizeDef(tr.instrument);
  const pads = (def.pads || []).slice();
  const res = E.stepRes;
  const steps = Math.max(1, Math.round(r.clipLen / res));
  const findNote = (p, i) => r.notes.find(n => n.p === p && n.t >= i * res - 1e-6 && n.t < (i + 0.5) * res);
  const bar = h('div', { class: 'ed-bar' },
    h('div', { class: 'ed-title', style: { '--c': tr.color } }, h('span', { class: 'dot' }), h('input', { class: 'ed-name', value: r.name || tr.name, 'aria-label': 'Region name', onchange: e => RW.commit(() => { r.name = e.target.value; }, 'regions') })),
    h('div', { class: 'segs' }, h('button', { class: 'seg on', type: 'button' }, 'Steps'), h('button', { class: 'seg', type: 'button', onclick: () => { E.drumView = 'piano'; E.render(); } }, 'Piano roll')),
    h('label', { class: 'fld' }, h('span', null, 'Steps'), RW.select([{ label: '1/8', value: 0.5 }, { label: '1/16', value: 0.25 }, { label: '1/16 T', value: 1 / 6 }, { label: '1/32', value: 0.125 }], res, v => { E.stepRes = +v; E.render(); }, { 'aria-label': 'Step size' })),
    h('label', { class: 'fld' }, h('span', null, 'Bars'), h('input', { class: 'num', type: 'number', min: 0.25, step: 0.25, value: +(r.clipLen / RW.bpb()).toFixed(3), 'aria-label': 'Pattern length in bars',
      onchange: e => { const v = Math.max(0.25, +e.target.value) * RW.bpb(); RW.commit(() => { const looped = r.length > r.clipLen + 1e-6; r.clipLen = v; if (!looped) r.length = v; }, 'regions'); } })),
    h('button', { class: 'btn small', type: 'button', onclick: ev => RW.menuAt(ev.currentTarget, [{ head: 'Start from a pattern' }, ...Object.keys(PATTERNS).map(name => ({ label: name, action: () => E.applyPattern(r, PATTERNS[name]) }))]) }, RW.ic('grid'), 'Patterns'),
    h('label', { class: 'fld' }, h('span', null, 'Swing'), RW.knob({ min: 0, max: 1, value: RW.project.swing, def: 0, size: 26, fmt: v => Math.round(50 + v * 25) + '%', onStart: () => RW.begin(), onInput: v => { RW.project.swing = v; RW.changed('meta', 'editor'); } })),
    h('button', { class: 'btn small', type: 'button', onclick: () => E.apply(rr => { rr.notes = []; }) }, RW.ic('trash'), 'Clear'),
    h('span', { class: 'hint' }, 'Click to add hits · Shift-click for accents · drag to paint'));
  const grid = h('div', { class: 'steps', style: { '--steps': steps }, role: 'grid', 'aria-label': 'Drum steps' });
  const beatSteps = Math.max(1, Math.round(1 / res));
  for (const pad of pads) {
    const row = h('div', { class: 'st-row', role: 'row' });
    row.append(h('button', { class: 'st-pad', type: 'button', title: 'Play ' + pad.name, onclick: () => RW.engine.preview(tr.id, pad.pitch, 0.9, 0.4) }, h('span', null, pad.name), h('small', null, pad.assetId ? RW.assets.name(pad.assetId) : pad.sample || RW.noteName(pad.pitch))));
    for (let i = 0; i < steps; i++) {
      const n = findNote(pad.pitch, i);
      const c = h('button', { class: 'cell' + (n ? ' on' : '') + (Math.floor(i / beatSteps) % 2 ? ' alt' : '') + (i % beatSteps === 0 ? ' beat' : ''), type: 'button', role: 'gridcell',
        'aria-label': `${pad.name} step ${i + 1}${n ? ' on' : ''}`, 'aria-pressed': n ? 'true' : 'false', dataset: { p: pad.pitch, i }, style: n ? { '--v': n.v ?? 0.8 } : null });
      row.append(c);
    }
    grid.append(row);
  }
  let paint = null;
  const toggle = (cell, ev) => {
    const p = +cell.dataset.p, i = +cell.dataset.i;
    const n = findNote(p, i);
    if (paint == null) paint = ev.shiftKey && n ? 'accent' : n ? 'off' : 'on';
    if (paint === 'accent' && n) { n.v = n.v >= 0.95 ? 0.5 : n.v >= 0.75 ? 1 : 0.8; }
    else if (paint === 'off' && n) r.notes.splice(r.notes.indexOf(n), 1);
    else if (paint === 'on' && !n) { r.notes.push({ p, t: i * res, d: res, v: ev.shiftKey ? 1 : 0.8 }); RW.engine.preview(tr.id, p, 0.85, 0.2); }
    const nn = findNote(p, i);
    if (nn && !n) RW.pop(cell);
    cell.classList.toggle('on', !!nn); cell.setAttribute('aria-pressed', nn ? 'true' : 'false');
    if (nn) cell.style.setProperty('--v', nn.v); else cell.style.removeProperty('--v');
    RW.arrange.redrawRegion(r.id);
  };
  grid.addEventListener('pointerdown', ev => {
    const cell = ev.target.closest('.cell'); if (!cell || ev.button !== 0) return;
    ev.preventDefault(); RW.state.focus = 'editor'; RW.begin(); paint = null; toggle(cell, ev);
    let last = cell;
    const mv = e2 => { const el = document.elementFromPoint(e2.clientX, e2.clientY); const c2 = el && el.closest && el.closest('.cell'); if (c2 && c2 !== last && grid.contains(c2)) { last = c2; toggle(c2, e2); } };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); paint = null; RW.changed('notes', 'editor'); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  const head = h('div', { class: 'st-head' }, h('div', { class: 'st-corner' }), ...Array.from({ length: steps }, (_, i) => h('div', { class: 'st-num' + (i % beatSteps === 0 ? ' beat' : '') }, i % beatSteps === 0 ? String(Math.floor(i / beatSteps) + 1) : '')));
  const ph = h('div', { class: 'st-playhead' });
  const wrap = h('div', { class: 'steps-wrap', style: { '--steps': steps } }, head, grid, ph);
  E.stepEls = { tr, r, ph, steps };
  return h('div', { class: 'ed st' }, bar, h('div', { class: 'steps-scroll' }, wrap));
};
E.applyPattern = (r, pat) => E.apply(rr => {
  const res = 0.25, bpb = RW.bpb();
  rr.notes = [];
  const len = Math.max(rr.clipLen, bpb);
  for (let off = 0; off < len - 1e-6; off += 4) for (const p in pat) [...pat[p]].forEach((ch, i) => { if (ch === '.' || off + i * res >= len) return; rr.notes.push({ p: +p, t: off + i * res, d: res, v: ch === 'X' ? 1 : ch === 'o' ? 0.5 : 0.85 }); });
  E.stepRes = 0.25;
});
E.frame = () => {
  if (E.prEls) {
    const { r, scroller, ph } = E.prEls, ppb = E.pr.ppb;
    const playing = RW.engine && RW.engine.playing, pos = playing ? RW.engine.position : RW.state.playhead;
    const inside = pos >= r.start && pos < r.start + r.length;
    const W = scroller.clientWidth;
    if (!inside || !W) { if (!ph.hidden) ph.hidden = true; }
    else {
      const local = (pos - r.start) % r.clipLen;
      // follow the playhead inside the roll while playing, unless the user is working in it
      if (playing && RW.state.follow && !E.busy && performance.now() - (E.userScrollAt ?? -1e9) > 1500) {
        const x = local * ppb - scroller.scrollLeft;
        if (x > W * 0.85) scroller.scrollLeft += x - W * 0.85;
        else if (x < 0) scroller.scrollLeft = Math.max(0, local * ppb - W * 0.1);
      }
      const x = local * ppb - scroller.scrollLeft;
      ph.hidden = x < -1 || x > W;
      ph.style.transform = `translateX(${KW + x}px)`;
    }
  }
  if (E.stepEls) {
    const { r, ph, steps } = E.stepEls;
    const pos = RW.engine.playing ? RW.engine.position : RW.state.playhead;
    if (pos >= r.start && pos < r.start + r.length) { const local = (pos - r.start) % r.clipLen; ph.hidden = false; ph.style.setProperty('--x', local / r.clipLen); }
    else ph.hidden = true;
    void steps;
  }
};

/* ===================== Audio region editor ===================== */
E.audioEditor = (tr, r) => {
  const cv = h('canvas', { class: 'au-cv' });
  const k = (label, key, min, max, def, o = {}) => RW.knob(Object.assign({ label, min, max, value: r[key] ?? def, def, size: 34, onStart: () => RW.begin(), onInput: v => { r[key] = v; RW.changed('regions', 'editor'); draw(); } }, o));
  const info = h('div', { class: 'au-info' });
  const buf = RW.assets.resolved.get(r.asset);
  const draw = () => {
    const w = cv.clientWidth, hh = cv.clientHeight; if (!w) return;
    const dpr = Math.min(2, devicePixelRatio || 1); cv.width = w * dpr; cv.height = hh * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
    const b = RW.assets.resolved.get(r.asset); if (!b) return;
    const pk = RW.assets.peaksFor(r.asset, b);
    const spb = RW.spb(), rate = Math.pow(2, (r.pitch || 0) / 12);
    const total = b.duration;
    const x0 = (r.offset || 0) / total * w, x1 = Math.min(w, ((r.offset || 0) + r.clipLen * spb * rate) / total * w);
    g.fillStyle = RW.css('--accent'); g.globalAlpha = 0.12; g.fillRect(x0, 0, x1 - x0, hh); g.globalAlpha = 1;
    g.strokeStyle = tr.color; g.beginPath();
    for (let x = 0; x < w; x++) { const sec = x / w * total; const i = Math.floor((r.reverse ? total - sec : sec) * pk.rate); const v = Math.min(1, (pk.data[i] || 0) * (r.gain ?? 1)) * (hh / 2 - 4); g.moveTo(x + 0.5, hh / 2 - v); g.lineTo(x + 0.5, hh / 2 + v + 0.5); }
    g.stroke();
    g.fillStyle = RW.css('--accent'); g.fillRect(x0, 0, 2, hh); g.fillRect(x1 - 2, 0, 2, hh);
  };
  const detect = () => {
    const b = RW.assets.resolved.get(r.asset); if (!b) return;
    const d = RW.DSP.detectPitch(b);
    info.textContent = `${RW.assets.name(r.asset)} · ${b.duration.toFixed(2)} s · ${b.sampleRate} Hz` + (d ? ` · sounds like ${RW.noteName(d.note)} ${d.cents >= 0 ? '+' : ''}${d.cents}¢` : '');
  };
  const root = h('div', { class: 'ed au' },
    h('div', { class: 'ed-bar' },
      h('div', { class: 'ed-title', style: { '--c': tr.color } }, h('span', { class: 'dot' }), h('input', { class: 'ed-name', value: r.name || RW.assets.name(r.asset), 'aria-label': 'Region name', onchange: e => RW.commit(() => { r.name = e.target.value; }, 'regions') })),
      RW.toggle('Reverse', !!r.reverse, v => RW.commit(() => { r.reverse = v; }, 'regions'), 'Play this region backwards'),
      h('button', { class: 'btn small', type: 'button', onclick: () => RW.arrange.normalize(r) }, 'Normalize'),
      h('button', { class: 'btn small', type: 'button', title: 'Build a playable instrument from this sound', onclick: () => RW.ui.samplerFromAssets([r.asset], tr.name + ' sampler') }, RW.ic('piano'), 'Make instrument'),
      h('button', { class: 'btn small', type: 'button', title: 'Chop this sound at its hits and map the slices to keys', onclick: () => RW.ui.sliceDialog(r.asset) }, RW.ic('split'), 'Slice to keys'),
      info),
    h('div', { class: 'au-main' },
      h('div', { class: 'au-knobs' },
        k('Gain', 'gain', 0, 4, 1, { fmt: v => RW.fmtDb(v) + ' dB' }),
        k('Pitch', 'pitch', -24, 24, 0, { step: 1, bipolar: true, fmt: v => (v > 0 ? '+' : '') + v + ' st' }),
        k('Fade in', 'fadeIn', 0, 8, 0, { fmt: v => v.toFixed(2) + ' beats' }),
        k('Fade out', 'fadeOut', 0, 8, 0, { fmt: v => v.toFixed(2) + ' beats' })),
      cv));
  requestAnimationFrame(() => { draw(); detect(); });
  if (!buf) RW.assets.getBuffer(r.asset).then(() => { draw(); detect(); }).catch(() => { info.textContent = 'This sample is missing from this browser.'; });
  new ResizeObserver(draw).observe(cv);
  return root;
};
})();
