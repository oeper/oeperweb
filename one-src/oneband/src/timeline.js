/* oneBand — arrangement view: ruler, track headers, regions, automation lanes */
(() => {
'use strict';
const RW = window.RW;
const h = RW.h;
let HEAD_W = 248;
const ROW_H = 76, AUTO_H = 62, RULER_H = 30;

const A = RW.arrange = {
  el: null, scroll: null, inner: null,
  ppb() { return RW.state.zoom; },
  snap(b, s = RW.state.snap) { return s > 0 ? Math.round(b / s) * s : b; },
  floorSnap(b, s = RW.state.snap) { return s > 0 ? Math.floor(b / s + 1e-9) * s : b; },
  width() { const P = RW.project, bpb = RW.bpb(P); const vis = this.scroll ? this.scroll.clientWidth / this.ppb() : 0; return Math.ceil(Math.max(RW.songEnd(P) + bpb * 16, vis + bpb * 4, bpb * 48, P.loop.end + bpb * 4) / bpb) * bpb; },
};

A.mount = (el) => {
  A.el = el;
  el.innerHTML = '';
  A.scroll = h('div', { class: 'arr-scroll', id: 'arr-scroll' });
  el.append(A.scroll);
  A.scroll.addEventListener('scroll', () => { A.drawRuler(); A.positionPlayhead(); A.drawAutos(); });
  // Ctrl/⌘ + wheel (or a trackpad pinch) zooms around the pointer. Wheel events can arrive many times per frame,
  // so they are summed and applied once per frame, scaled by how far the wheel actually moved.
  let zq = null;
  A.scroll.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) { A.userScrolled(); return; }
    e.preventDefault();
    const r = A.scroll.getBoundingClientRect(), px = e.clientX - r.left - HEAD_W;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const f = Math.exp(-RW.clamp(dy, -160, 160) * 0.0022);
    if (zq) { zq.f *= f; return; }
    zq = { f, beat: (px + A.scroll.scrollLeft) / A.ppb(), px };
    requestAnimationFrame(() => { const q = zq; zq = null; A.setZoom(A.ppb() * q.f, q.beat, q.px); });
  }, { passive: false });
  // a press on the scrollbars counts as the user taking over the view (follow-playhead pauses briefly)
  A.scroll.addEventListener('pointerdown', e => { if (e.target === A.scroll) A.userScrolled(); });
  // file drops onto the timeline
  A.scroll.addEventListener('dragover', e => { if ([...e.dataTransfer.types].some(t => t === 'Files' || t === 'text/rw-asset')) { e.preventDefault(); A.scroll.classList.add('dropping'); } });
  A.scroll.addEventListener('dragleave', () => A.scroll.classList.remove('dropping'));
  A.scroll.addEventListener('drop', e => { e.preventDefault(); A.scroll.classList.remove('dropping'); A.handleDrop(e); });
  new ResizeObserver(() => { A.drawRuler(); A.drawAutos(); }).observe(A.scroll);
  // the playhead line can be grabbed anywhere in the lanes (region trim handles and buttons still win)
  A.scroll.addEventListener('pointerdown', e => { if (e.button === 0 && A.nearPlayhead(e.target, e.clientX, e.clientY, e.pointerType === 'mouse' ? 5 : 12)) A.dragPlayhead(e); }, true);
  A.scroll.addEventListener('pointermove', e => A.scroll.classList.toggle('near-ph', !e.buttons && A.nearPlayhead(e.target, e.clientX, e.clientY, 5)));
  A.scroll.addEventListener('pointerleave', () => A.scroll.classList.remove('near-ph'));
  A.scroll.addEventListener('touchstart', e => { const t = e.touches[0]; if (e.touches.length === 1 && A.nearPlayhead(e.target, t.clientX, t.clientY, 12)) e.preventDefault(); }, { passive: false });
  A.render();
};
A.setZoom = (z, anchorBeat, anchorPx) => {
  z = RW.clamp(z, 4, 240);
  if (!A.scroll || Math.abs(z - RW.state.zoom) < 1e-6) return;
  if (anchorBeat == null) { // buttons and keys: keep the playhead where it is if it's on screen, else the left edge
    const old = A.ppb(), sl = A.scroll.scrollLeft, vw = A.scroll.clientWidth - HEAD_W;
    const ph = RW.engine && RW.engine.playing ? RW.engine.position : RW.state.playhead, x = ph * old - sl;
    if (x >= 0 && x <= vw) { anchorBeat = ph; anchorPx = x; } else { anchorBeat = sl / old; anchorPx = 0; }
  }
  RW.state.zoom = z;
  A.render({ left: Math.max(0, anchorBeat * z - anchorPx) });
  RW.bus.emit('zoom');
};
A.userScrolled = () => { A.userScrollAt = performance.now(); A.glide = null; };

/* ---------- full render ---------- */
A.render = (opts = {}) => {
  if (!A.scroll) return;
  const P = RW.project, s = RW.state, ppb = A.ppb(), bpb = RW.bpb(P);
  HEAD_W = innerWidth < 720 ? 150 : 248;
  const W = A.width() * ppb;
  const keepL = opts.left ?? A.scroll.scrollLeft, keepT = A.scroll.scrollTop;
  A.pending = []; // region canvases to paint once the new rows are in the page
  const inner = h('div', { class: 'arr-inner', style: { width: HEAD_W + W + 'px', '--beat-px': ppb + 'px', '--bar-px': ppb * bpb + 'px', '--head-w': HEAD_W + 'px' } });
  // ruler
  const corner = h('div', { class: 'arr-corner' },
    h('button', { class: 'btn small primary add-track', type: 'button', onclick: () => RW.ui.addTrackDialog() }, RW.ic('plus'), 'Add track'),
    h('span', { class: 'track-count' }, P.tracks.length + (P.tracks.length === 1 ? ' track' : ' tracks')));
  A.rulerCv = h('canvas', { class: 'ruler', 'aria-label': 'Timeline ruler: click or drag to move the playhead, drag across the top half to set the loop' });
  A.handleEl = h('div', { class: 'ph-handle', title: 'Drag to move the playhead', onpointerdown: e => { if (e.button === 0) A.dragPlayhead(e); } });
  const rulerLane = h('div', { class: 'ruler-lane', style: { width: W + 'px' } }, A.rulerCv, A.handleEl);
  inner.append(h('div', { class: 'arr-row ruler-row', style: { height: RULER_H + 'px' } }, corner, rulerLane));
  A.bindRuler(A.rulerCv);
  // tracks
  A.rows = [];
  A.autoDraws = new Map();
  P.tracks.forEach((tr, i) => {
    const row = h('div', { class: 'arr-row track-row' + (s.selTrack === tr.id ? ' sel' : ''), dataset: { id: tr.id }, style: { height: ROW_H + 'px', '--c': tr.color } });
    row.append(A.trackHead(tr, i), A.trackLane(tr, W));
    inner.append(row);
    A.rows.push({ id: tr.id, el: row, kind: tr.kind });
    if (tr.showAuto) inner.append(A.autoRow(tr, W));
  });
  const empty = h('div', { class: 'arr-row empty-row' },
    h('div', { class: 'arr-head empty-head' }, h('span', null, 'Drop audio, MIDI, SoundFont or sample-pack .zip files anywhere on the timeline')),
    h('div', { class: 'arr-lane empty-lane', style: { width: W + 'px' }, ondblclick: () => RW.ui.addTrackDialog() }));
  inner.append(empty);
  // overlays
  A.loopShade = h('div', { class: 'loop-shade' });
  A.playheadEl = h('div', { class: 'playhead' });
  inner.append(A.loopShade, A.playheadEl);
  A.scroll.replaceChildren(inner);
  A.inner = inner;
  A.scroll.scrollLeft = keepL; A.scroll.scrollTop = keepT;
  // Paint the region previews in this same frame. (They used to be painted one frame later, so every
  // rebuild flashed empty regions.) Sizes are read first, then drawn, so layout runs only once.
  const list = A.pending; A.pending = null;
  const sized = list.map(([cv, tr, r]) => [cv, tr, r, cv.clientWidth, cv.clientHeight]);
  for (const [cv, tr, r, w, hh] of sized) A.drawRegion(cv, tr, r, w, hh);
  A.positionLoop(); A.positionPlayhead(); A.drawRuler(); A.drawAutos();
};
// Selection only changes classes; rebuilding the timeline here used to replace the fader or knob under the
// pointer mid-drag and flash the regions.
A.syncSel = () => {
  if (!A.inner) return;
  const s = RW.state;
  for (const x of A.inner.querySelectorAll('.region')) { x.classList.toggle('sel', s.selRegions.has(x.dataset.id)); x.classList.toggle('editing', x.dataset.id === s.editRegion); }
  for (const x of A.inner.querySelectorAll('.track-row')) x.classList.toggle('sel', x.dataset.id === s.selTrack);
};
A.drawAutos = () => { if (A.autoDraws) for (const d of A.autoDraws.values()) d(); };

/* ---------- track header ---------- */
const KIND_ICON = { inst: 'piano', drums: 'drum', audio: 'wave' };
A.trackHead = (tr, i) => {
  const s = RW.state;
  const sel = () => { if (s.selTrack !== tr.id) { s.selTrack = tr.id; RW.bus.emit('select'); } };
  const name = h('input', { class: 'th-name', value: tr.name, 'aria-label': 'Track name', spellcheck: 'false',
    onchange: () => RW.commit(() => { tr.name = name.value.trim() || tr.name; }, 'tracks'), onkeydown: e => { if (e.key === 'Enter') name.blur(); } });
  const tb = (label, key, title, cls) => h('button', { class: 'tb ' + cls + (tr[key] ? ' on' : ''), type: 'button', title, 'aria-pressed': tr[key] ? 'true' : 'false',
    onclick: e => { e.stopPropagation(); RW.commit(() => { tr[key] = !tr[key]; if (key === 'arm' && tr.arm) RW.project.tracks.forEach(t => { if (t !== tr && !e.shiftKey) t.arm = false; }); }, 'tracks'); } }, label);
  const vol = h('input', { type: 'range', class: 'th-vol', min: 0, max: 1, step: 0.001, value: RW.gainToFader(tr.volume), 'aria-label': tr.name + ' volume', title: 'Volume ' + RW.fmtDb(tr.volume) + ' dB',
    oninput: () => { tr.volume = RW.faderToGain(+vol.value); vol.title = 'Volume ' + RW.fmtDb(tr.volume) + ' dB'; RW.changed('param', 'arrange'); },
    onpointerdown: () => RW.begin(), ondblclick: () => { RW.begin(); tr.volume = 1; vol.value = 0.8; RW.changed('param'); } });
  const pan = RW.knob({ min: -1, max: 1, value: tr.pan, def: 0, bipolar: true, size: 22, label: '', cls: 'mini', fmt: v => Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100),
    onStart: () => RW.begin(), onInput: v => { tr.pan = v; RW.changed('param', 'arrange'); } });
  pan.setAttribute('aria-label', tr.name + ' pan');
  const instLabel = tr.kind === 'audio' ? 'Audio' : (tr.instrument && tr.instrument.name) || 'Instrument';
  const head = h('div', { class: 'arr-head th', onpointerdown: sel },
    h('button', { class: 'th-color', type: 'button', title: 'Track color', 'aria-label': 'Track color', onclick: e => A.colorMenu(e, tr) }),
    h('div', { class: 'th-main' },
      h('div', { class: 'th-top' },
        h('button', { class: 'th-icon', type: 'button', title: tr.kind === 'audio' ? 'Effects' : 'Change instrument', onclick: () => { sel(); RW.ui.showDock(tr.kind === 'audio' ? 'fx' : 'instrument'); } }, RW.ic(KIND_ICON[tr.kind] || 'piano')),
        h('div', { class: 'th-names' }, name, h('div', { class: 'th-sub', title: instLabel }, instLabel)),
        RW.btn('more', 'Track options', e => A.trackMenu(e, tr, i), 'th-more')),
      h('div', { class: 'th-ctl' },
        tb('M', 'mute', 'Mute', 'm'), tb('S', 'solo', 'Solo', 's'), tb(tr.kind === 'audio' ? '●' : '●', 'arm', tr.kind === 'audio' ? 'Arm for recording (microphone)' : 'Arm for recording (keyboard / MIDI)', 'r'),
        h('button', { class: 'tb a' + (tr.showAuto ? ' on' : ''), type: 'button', title: 'Show automation', 'aria-pressed': tr.showAuto ? 'true' : 'false', onclick: () => RW.commit(() => { tr.showAuto = !tr.showAuto; }, 'tracks') }, RW.ic('auto')),
        vol, pan)));
  return head;
};
A.colorMenu = (e, tr) => {
  const r = e.currentTarget.getBoundingClientRect();
  const m = RW.menu(r.right + 4, r.top, [{ head: 'Track color' }]);
  const grid = h('div', { class: 'swatches' });
  RW.TRACK_COLORS.forEach(c => grid.append(h('button', { class: 'swatch', type: 'button', style: { background: c }, 'aria-label': 'Color ' + c, onclick: () => { RW.closeMenu(); RW.commit(() => { tr.color = c; }, 'tracks'); } })));
  m.append(grid);
};
A.trackMenu = (e, tr, i) => {
  const P = RW.project;
  RW.menuAt(e.currentTarget, [
    { label: 'Rename…', icon: 'pencil', action: async () => { const n = await RW.ask('Rename track', 'Name', tr.name); if (n) RW.commit(() => { tr.name = n; }, 'tracks'); } },
    { label: 'Duplicate track', icon: 'copy', action: () => RW.commit(() => { const c = RW.clone(tr); c.id = RW.uid('t_'); c.name = tr.name + ' copy'; c.regions.forEach(r => { r.id = RW.uid('r_'); }); c.fx.forEach(f => { f.id = RW.uid('fx_'); }); P.tracks.splice(i + 1, 0, c); }) },
    tr.kind !== 'audio' ? { label: 'Bounce to audio', icon: 'wave', action: () => RW.ui.bounceTrack(tr) } : null,
    { label: 'Export as stem (WAV)', icon: 'download', action: () => RW.ui.exportStem(tr) },
    { sep: true },
    { label: 'Move up', icon: 'chevron', disabled: i === 0, action: () => RW.commit(() => { P.tracks.splice(i - 1, 0, P.tracks.splice(i, 1)[0]); }) },
    { label: 'Move down', icon: 'chevron', disabled: i === P.tracks.length - 1, action: () => RW.commit(() => { P.tracks.splice(i + 1, 0, P.tracks.splice(i, 1)[0]); }) },
    { sep: true },
    { label: 'Delete track', icon: 'trash', action: async () => { if (tr.regions.length && !(await RW.confirm('Delete track?', `“${tr.name}” and its ${tr.regions.length} region(s) will be removed. You can undo this.`, 'Delete', true))) return; RW.commit(() => { P.tracks.splice(i, 1); RW.ensureSelection(); }); } },
  ]);
};

/* ---------- lane & regions ---------- */
A.trackLane = (tr, W) => {
  const lane = h('div', { class: 'arr-lane', dataset: { id: tr.id }, style: { width: W + 'px' } });
  lane.addEventListener('pointerdown', e => {
    if (e.target !== lane || e.button !== 0) return;
    RW.state.focus = 'arrange';
    if (RW.state.selTrack !== tr.id) { RW.state.selTrack = tr.id; }
    if (!e.shiftKey) RW.state.selRegions.clear();
    const x = e.clientX - lane.getBoundingClientRect().left;
    RW.ui.seek(Math.max(0, A.snap(x / A.ppb())));
    RW.bus.emit('select');
  });
  lane.addEventListener('dblclick', e => {
    if (e.target !== lane || tr.kind === 'audio') return;
    const x = e.clientX - lane.getBoundingClientRect().left;
    const bpb = RW.bpb();
    const start = Math.floor(x / A.ppb() / bpb) * bpb;
    const r = { id: RW.uid('r_'), name: tr.name, start, length: bpb, clipLen: bpb, notes: [] };
    RW.commit(() => { tr.regions.push(r); RW.state.selRegions = new Set([r.id]); RW.state.editRegion = r.id; });
    RW.ui.showDock('editor');
  });
  for (const r of tr.regions) lane.append(A.regionEl(tr, r));
  return lane;
};
A.regionEl = (tr, r) => {
  const s = RW.state, ppb = A.ppb();
  const el = h('div', { class: 'region' + (s.selRegions.has(r.id) ? ' sel' : '') + (r.notes ? ' midi' : ' audio') + (r.mute ? ' muted' : '') + (s.editRegion === r.id ? ' editing' : ''),
    dataset: { id: r.id }, style: { left: r.start * ppb + 'px', width: Math.max(4, r.length * ppb) + 'px' }, tabindex: 0, 'aria-label': `Region ${r.name || ''} at bar ${Math.floor(r.start / RW.bpb()) + 1}` });
  el.append(h('div', { class: 'rg-name' }, (r.length > r.clipLen + 1e-6 ? '⟳ ' : '') + (r.name || (r.notes ? 'MIDI' : RW.assets.name(r.asset)))));
  const cv = h('canvas', { class: 'rg-cv' });
  el.append(cv, h('div', { class: 'rg-h l', title: 'Trim start' }), h('div', { class: 'rg-h r', title: 'Trim end' }), h('div', { class: 'rg-h loop', title: 'Drag to loop' }, RW.ic('loop')));
  if (A.pending) A.pending.push([cv, tr, r]); else requestAnimationFrame(() => A.drawRegion(cv, tr, r));
  el.addEventListener('pointerdown', e => A.regionDown(e, tr, r, el));
  el.addEventListener('dblclick', e => { e.stopPropagation(); s.editRegion = r.id; s.selRegions = new Set([r.id]); s.selTrack = tr.id; RW.bus.emit('select'); RW.ui.showDock('editor'); });
  el.addEventListener('contextmenu', e => { e.preventDefault(); if (!s.selRegions.has(r.id)) { s.selRegions = new Set([r.id]); A.syncSel(); } A.regionMenu(e.clientX, e.clientY, tr, r); });
  return el;
};
A.drawRegion = (cv, tr, r, w = cv.clientWidth, hh = cv.clientHeight) => {
  if (!w || !hh) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const scale = Math.min(1, 12000 / (w * dpr));
  cv.width = Math.max(1, Math.floor(w * dpr * scale)); cv.height = Math.floor(hh * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr * scale, 0, 0, dpr, 0, 0);
  const ppb = w / r.length, clip = r.clipLen || r.length;
  g.strokeStyle = tr.color; g.fillStyle = tr.color;
  const reps = Math.ceil(r.length / clip - 1e-9);
  for (let k = 1; k < reps; k++) { const x = k * clip * ppb; g.globalAlpha = 0.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, hh); g.stroke(); g.setLineDash([]); }
  g.globalAlpha = 1;
  if (r.notes) {
    if (!r.notes.length) return;
    let lo = 127, hi = 0;
    for (const n of r.notes) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
    if (hi - lo < 12) { const m = (hi + lo) / 2; lo = m - 6; hi = m + 6; }
    const pad = 3, rowH = (hh - pad * 2) / (hi - lo + 1);
    const nh = Math.max(1.5, Math.min(5, rowH));
    for (let k = 0; k < reps; k++) {
      const off = k * clip;
      g.globalAlpha = k ? 0.55 : 1;
      for (const n of r.notes) {
        if (n.t >= clip) continue;
        const x = (off + n.t) * ppb; if (x >= w) continue;
        const nw = Math.max(1.5, Math.min(n.d, clip - n.t, r.length - off - n.t) * ppb - 1);
        const y = pad + (hi - n.p) * rowH + (rowH - nh) / 2;
        g.fillRect(x, y, nw, nh);
      }
    }
    g.globalAlpha = 1;
    return;
  }
  const buf = RW.assets.resolved.get(r.asset);
  if (!buf) { RW.assets.getBuffer(r.asset).then(() => A.drawRegion(cv, tr, r)).catch(() => { g.fillStyle = RW.css('--rec'); g.font = '11px sans-serif'; g.fillText('Missing sample', 6, hh / 2 + 4); }); return; }
  const pk = RW.assets.peaksFor(r.asset, buf);
  const spb = RW.spb(), rate = Math.pow(2, (r.pitch || 0) / 12), mid = hh / 2;
  const G = (r.gain ?? 1);
  g.beginPath();
  for (let x = 0; x < w; x += 1) {
    const b = x / ppb; const within = b % clip;
    let sec = (r.offset || 0) + within * spb * rate;
    if (r.reverse) sec = buf.duration - sec;
    const i = Math.floor(sec * pk.rate);
    const v = i >= 0 && i < pk.data.length ? pk.data[i] : 0;
    const fade = (r.fadeIn ? Math.min(1, b / r.fadeIn) : 1) * (r.fadeOut ? Math.min(1, (r.length - b) / r.fadeOut) : 1);
    const a = Math.min(1, v * G * fade) * (mid - 2);
    g.moveTo(x + 0.5, mid - a); g.lineTo(x + 0.5, mid + a + 0.5);
  }
  g.lineWidth = 1; g.stroke();
};
A.redrawRegion = (id) => {
  if (!A.inner) return;
  const el = A.inner.querySelector(`.region[data-id="${id}"]`);
  const f = RW.regionById(id);
  if (el && f) A.drawRegion(el.querySelector('canvas'), f.track, f.region);
};
A.regionMenu = (x, y, tr, r) => {
  const sel = A.selected();
  RW.menu(x, y, [
    { label: 'Open in editor', icon: 'pencil', action: () => { RW.state.editRegion = r.id; RW.ui.showDock('editor'); RW.bus.emit('select'); } },
    { label: 'Rename…', icon: 'pencil', action: async () => { const n = await RW.ask('Rename region', 'Name', r.name || ''); if (n != null) RW.commit(() => { r.name = n; }, 'regions'); } },
    { label: 'Duplicate', icon: 'copy', kbd: 'Ctrl+D', action: () => A.duplicate() },
    { label: 'Split at playhead', icon: 'split', kbd: 'S', action: () => A.splitAtPlayhead() },
    { label: r.length > r.clipLen + 1e-6 ? 'Stop looping' : 'Loop 4×', icon: 'loop', action: () => RW.commit(() => { if (r.length > r.clipLen + 1e-6) r.length = r.clipLen; else r.length = r.clipLen * 4; }, 'regions') },
    { label: r.mute ? 'Unmute region' : 'Mute region', icon: 'speaker', action: () => RW.commit(() => { sel.forEach(x => { x.region.mute = !r.mute; }); }, 'regions') },
    r.notes ? { label: 'Bounce region to audio', icon: 'wave', action: () => RW.ui.bounceTrack(tr, r) } : null,
    !r.notes ? { label: r.reverse ? 'Un-reverse' : 'Reverse', icon: 'left', action: () => RW.commit(() => { r.reverse = !r.reverse; }, 'regions') } : null,
    !r.notes ? { label: 'Normalize', icon: 'sliders', action: () => A.normalize(r) } : null,
    { sep: true },
    { label: 'Delete', icon: 'trash', kbd: 'Del', action: () => A.deleteSelected() },
  ]);
};
A.normalize = async r => {
  const buf = await RW.assets.getBuffer(r.asset);
  let m = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; } }
  if (m > 0) RW.commit(() => { r.gain = Math.min(8, 0.95 / m); }, 'regions');
};

/* ---------- region dragging ---------- */
A.selected = () => [...RW.state.selRegions].map(id => RW.regionById(id)).filter(Boolean);
A.rowIndexAt = clientY => {
  for (let i = 0; i < A.rows.length; i++) { const r = A.rows[i].el.getBoundingClientRect(); if (clientY >= r.top && clientY < r.bottom) return i; }
  return -1;
};
const compatible = (tr, r) => (r.notes ? tr.kind !== 'audio' : tr.kind === 'audio');
A.regionDown = (e, tr, r, el) => {
  if (e.button !== 0) return;
  e.stopPropagation();
  const s = RW.state;
  s.focus = 'arrange';
  s.selTrack = tr.id;
  if (e.shiftKey) { if (s.selRegions.has(r.id)) s.selRegions.delete(r.id); else s.selRegions.add(r.id); }
  else if (!s.selRegions.has(r.id)) s.selRegions = new Set([r.id]);
  if (r.notes || s.editRegion) s.editRegion = r.id;
  A.syncSel();
  RW.bus.emit('select', 'arrange');
  const cls = e.target.classList;
  const mode = cls.contains('l') ? 'trimL' : cls.contains('r') ? 'trimR' : (cls.contains('loop') || e.target.closest('.rg-h.loop')) ? 'loop' : 'move';
  const x0 = e.clientX, y0 = e.clientY, ppb = A.ppb(), spb = RW.spb();
  const row0 = A.rowIndexAt(y0);
  let items = A.selected().map(f => ({ f, start: f.region.start, length: f.region.length, clipLen: f.region.clipLen, offset: f.region.offset || 0, notes: f.region.notes ? RW.clone(f.region.notes) : null, ti: RW.project.tracks.indexOf(f.track) }));
  if (mode !== 'move') items = items.filter(it => it.f.region === r);
  let started = false;
  const maxAudioLen = (reg, offset) => { const b = RW.assets.resolved.get(reg.asset); return b ? (b.duration - offset) / Math.pow(2, (reg.pitch || 0) / 12) / spb : Infinity; };
  const move = ev => {
    const dx = ev.clientX - x0;
    if (!started) { if (Math.abs(dx) < 3 && Math.abs(ev.clientY - y0) < 3) return; started = true; A.dragging = true; RW.begin();
      if (ev.altKey && mode === 'move') { // duplicate then drag the copies
        const copies = items.map(it => { const c = RW.clone(it.f.region); c.id = RW.uid('r_'); it.f.track.regions.push(c); return c; });
        s.selRegions = new Set(copies.map(c => c.id));
        items = items.map((it, i) => ({ ...it, f: { track: it.f.track, region: copies[i] } }));
        A.render();
      }
    }
    const db = dx / ppb;
    if (mode === 'move') {
      const prim = items.find(it => it.f.region.id === r.id) || items[0];
      const ns = Math.max(0, A.snap(prim.start + db));
      const delta = ns - prim.start;
      const rowNow = A.rowIndexAt(ev.clientY);
      const dRow = rowNow >= 0 && row0 >= 0 ? rowNow - row0 : 0;
      for (const it of items) {
        it.f.region.start = Math.max(0, it.start + delta);
        const target = RW.project.tracks[RW.clamp(it.ti + dRow, 0, RW.project.tracks.length - 1)];
        if (target && target !== it.f.track && compatible(target, it.f.region)) {
          it.f.track.regions.splice(it.f.track.regions.indexOf(it.f.region), 1);
          target.regions.push(it.f.region); it.f.track = target;
        } else if (target === RW.project.tracks[it.ti] && it.f.track !== target && compatible(target, it.f.region)) {
          it.f.track.regions.splice(it.f.track.regions.indexOf(it.f.region), 1); target.regions.push(it.f.region); it.f.track = target;
        }
        const rel = A.inner.querySelector(`.region[data-id="${it.f.region.id}"]`);
        if (rel) {
          rel.style.left = it.f.region.start * ppb + 'px';
          const laneEl = A.inner.querySelector(`.arr-lane[data-id="${it.f.track.id}"]`);
          if (laneEl && rel.parentNode !== laneEl) laneEl.append(rel);
        }
      }
    } else {
      const it = items[0], reg = it.f.region;
      const minLen = Math.max(0.0625, RW.state.snap || 0.0625);
      if (mode === 'trimR') {
        let end = A.snap(it.start + it.length + db);
        let len = Math.max(minLen, end - it.start);
        const looped = it.length > it.clipLen + 1e-6;
        if (!reg.notes) len = Math.min(len, looped ? Infinity : maxAudioLen(reg, it.offset));
        reg.length = len;
        if (!looped) reg.clipLen = len;
      } else if (mode === 'loop') {
        reg.length = Math.max(Math.min(it.clipLen, minLen), A.snap(it.start + it.length + db) - it.start);
      } else if (mode === 'trimL') {
        let ns = A.snap(it.start + db);
        ns = RW.clamp(ns, 0, it.start + it.length - minLen);
        let delta = ns - it.start;
        if (!reg.notes) delta = Math.max(delta, -it.offset / (spb * Math.pow(2, (reg.pitch || 0) / 12)));
        reg.start = it.start + delta; reg.length = it.length - delta; reg.clipLen = Math.max(minLen, it.clipLen - delta);
        if (reg.notes) reg.notes = it.notes.map(n => ({ ...n, t: n.t - delta })).filter(n => n.t + n.d > 0).map(n => (n.t < 0 ? { ...n, d: n.d + n.t, t: 0 } : n));
        else reg.offset = it.offset + delta * spb * Math.pow(2, (reg.pitch || 0) / 12);
      }
      el.style.left = reg.start * ppb + 'px'; el.style.width = Math.max(4, reg.length * ppb) + 'px';
      A.drawRegion(el.querySelector('canvas'), it.f.track, reg);
    }
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    A.dragging = false;
    if (started) RW.changed('regions');
    else if (!e.shiftKey && mode === 'move' && e.detail < 2) { /* plain click: select only */ }
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
};

/* ---------- region commands ---------- */
A.deleteSelected = () => {
  const sel = A.selected(); if (!sel.length) return;
  RW.commit(() => { for (const f of sel) f.track.regions.splice(f.track.regions.indexOf(f.region), 1); RW.state.selRegions.clear(); RW.ensureSelection(); }, 'regions');
};
A.duplicate = () => {
  const sel = A.selected(); if (!sel.length) return;
  const end = Math.max(...sel.map(f => f.region.start + f.region.length)), start = Math.min(...sel.map(f => f.region.start));
  const bpb = RW.bpb(); const shift = Math.ceil((end - start) / bpb - 1e-9) * bpb || bpb;
  RW.commit(() => {
    const ids = [];
    for (const f of sel) { const c = RW.clone(f.region); c.id = RW.uid('r_'); c.start = f.region.start + shift; f.track.regions.push(c); ids.push(c.id); }
    RW.state.selRegions = new Set(ids);
  }, 'regions');
};
A.splitAtPlayhead = () => {
  const b = RW.state.playhead;
  let sel = A.selected();
  if (!sel.length) { const tr = RW.track(RW.state.selTrack); if (tr) sel = tr.regions.filter(r => r.start < b && r.start + r.length > b).map(region => ({ track: tr, region })); }
  sel = sel.filter(f => f.region.start < b - 1e-6 && f.region.start + f.region.length > b + 1e-6);
  if (!sel.length) { RW.toast('Move the playhead over a region to split it'); return; }
  RW.commit(() => {
    for (const { track, region: r } of sel) {
      const cut = b - r.start; const c = RW.clone(r); c.id = RW.uid('r_');
      const spb = RW.spb(), rate = Math.pow(2, (r.pitch || 0) / 12);
      const looped = r.length > r.clipLen + 1e-6;
      c.start = b; c.length = r.length - cut;
      if (r.notes) {
        if (looped) { // flatten the loop into real notes for the right part
          const notes = [];
          for (let k = 0; k * r.clipLen < r.length; k++) for (const n of r.notes) { if (n.t >= r.clipLen) continue; const t = k * r.clipLen + n.t; if (t < r.length) notes.push({ ...n, t, d: Math.min(n.d, r.length - t) }); }
          c.notes = notes.filter(n => n.t >= cut).map(n => ({ ...n, t: n.t - cut }));
          r.notes = notes.filter(n => n.t < cut).map(n => ({ ...n, d: Math.min(n.d, cut - n.t) }));
          r.clipLen = cut; c.clipLen = c.length;
        } else {
          c.notes = r.notes.filter(n => n.t >= cut).map(n => ({ ...n, t: n.t - cut }));
          r.notes = r.notes.filter(n => n.t < cut).map(n => ({ ...n, d: Math.min(n.d, cut - n.t) }));
          c.clipLen = Math.max(0.0625, r.clipLen - cut); r.clipLen = cut;
        }
      } else if (looped) {
        c.offset = (r.offset || 0) + ((cut % r.clipLen) * spb * rate); c.clipLen = r.clipLen; // phase-shifted loop
        c.length = r.length - cut; r.clipLen = Math.min(r.clipLen, cut);
      } else {
        c.offset = (r.offset || 0) + cut * spb * rate; c.clipLen = c.length; r.clipLen = cut;
        c.fadeIn = 0; r.fadeOut = 0;
      }
      r.length = cut;
      track.regions.push(c);
    }
  }, 'regions');
};
A.clipboard = null;
A.copy = () => { const sel = A.selected(); if (!sel.length) return false; const s0 = Math.min(...sel.map(f => f.region.start)); A.clipboard = sel.map(f => ({ trackId: f.track.id, region: Object.assign(RW.clone(f.region), { start: f.region.start - s0 }) })); RW.toast(`Copied ${sel.length} region${sel.length > 1 ? 's' : ''}`); return true; };
A.paste = () => {
  if (!A.clipboard) return;
  const at = RW.state.playhead; const ids = [];
  RW.commit(() => {
    for (const c of A.clipboard) {
      let tr = RW.track(c.trackId);
      const sel = RW.track(RW.state.selTrack);
      if (A.clipboard.length === 1 && sel && compatible(sel, c.region)) tr = sel;
      if (!tr || !compatible(tr, c.region)) continue;
      const r = RW.clone(c.region); r.id = RW.uid('r_'); r.start = at + c.region.start; tr.regions.push(r); ids.push(r.id);
    }
    RW.state.selRegions = new Set(ids);
  }, 'regions');
};

/* ---------- automation lane ---------- */
A.autoParams = tr => {
  const list = [{ value: 'vol', label: 'Volume' }, { value: 'pan', label: 'Pan' }];
  for (const f of tr.fx || []) {
    const T = RW.FX_TYPES[f.type]; if (!T) continue;
    const probe = T.params.filter(p => !p.options);
    for (const p of probe) list.push({ value: `fx:${f.id}:${p.id}`, label: `${T.name}: ${p.name}` });
  }
  return list;
};
A.paramDef = (tr, param) => {
  if (param === 'vol') return { min: 0, max: 1, fmt: v => RW.fmtDb(RW.faderToGain(v)) + ' dB', def: RW.gainToFader(tr.volume) };
  if (param === 'pan') return { min: 0, max: 1, fmt: v => { const p = v * 2 - 1; return Math.abs(p) < 0.01 ? 'C' : (p < 0 ? 'L' : 'R') + Math.round(Math.abs(p) * 100); }, def: (tr.pan + 1) / 2 };
  const [, fxId, pid] = param.split(':');
  const f = (tr.fx || []).find(x => x.id === fxId); if (!f) return null;
  const pd = RW.FX_TYPES[f.type].params.find(p => p.id === pid); if (!pd) return null;
  return { fmt: v => { const x = RW.normToParam(pd, v); return (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2)) + (pd.unit ? ' ' + pd.unit : ''); }, def: RW.paramToNorm(pd, f.params[pid]) };
};
A.autoRow = (tr, W) => {
  const view = tr.autoView || 'vol';
  let lane = (tr.auto || []).find(l => l.param === view);
  const opts = A.autoParams(tr);
  const head = h('div', { class: 'arr-head auto-head' },
    RW.ic('auto'),
    RW.select(opts, view, v => RW.commit(() => { tr.autoView = v; }, 'tracks'), { 'aria-label': 'Automation parameter' }),
    RW.btn('trash', 'Clear this automation', () => RW.commit(() => { tr.auto = (tr.auto || []).filter(l => l.param !== view); RW.engine.refreshAutomation(); }, 'auto')));
  const cv = h('canvas', { class: 'auto-cv' });
  const laneEl = h('div', { class: 'arr-lane auto-lane', style: { width: W + 'px' } }, cv);
  const row = h('div', { class: 'arr-row auto-row', style: { height: AUTO_H + 'px', '--c': tr.color } }, head, laneEl);
  const pd = A.paramDef(tr, view);
  const draw = () => {
    const w = laneEl.clientWidth || W, hh = AUTO_H;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vis = Math.min(w, 16000);
    const sl = A.scroll ? A.scroll.scrollLeft : 0;
    cv.style.left = sl + 'px'; cv.style.width = Math.min(vis, (A.scroll ? A.scroll.clientWidth : vis)) + 'px';
    const cw = cv.clientWidth || 600;
    cv.width = cw * dpr; cv.height = hh * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, hh);
    const ppb = A.ppb(), y = v => 4 + (1 - v) * (hh - 8);
    const pts = lane && lane.pts.length ? lane.pts : null;
    g.strokeStyle = tr.color; g.fillStyle = tr.color; g.lineWidth = 1.5;
    g.beginPath();
    if (!pts) { const yy = y(pd ? pd.def : 0.5); g.setLineDash([4, 4]); g.globalAlpha = 0.6; g.moveTo(0, yy); g.lineTo(cw, yy); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      g.fillStyle = RW.css('--muted'); g.font = '11px "Google Sans", sans-serif'; g.fillText('Click to add automation points', 8 + 0, hh / 2 - 6); return; }
    g.moveTo(0, y(RW.autoValue(pts, sl / ppb)));
    for (const p of pts) g.lineTo(p.t * ppb - sl, y(p.v));
    g.lineTo(cw, y(pts[pts.length - 1].v));
    g.stroke();
    g.globalAlpha = 0.14; g.lineTo(cw, hh); g.lineTo(0, hh); g.fill(); g.globalAlpha = 1;
    for (const p of pts) { const x = p.t * ppb - sl; if (x < -6 || x > cw + 6) continue; g.beginPath(); g.arc(x, y(p.v), 3.5, 0, Math.PI * 2); g.fill(); }
  };
  A.autoDraws = A.autoDraws || new Map();
  A.autoDraws.set(tr.id, draw);
  requestAnimationFrame(draw);
  const toPt = e => { const r = laneEl.getBoundingClientRect(); return { t: Math.max(0, (e.clientX - r.left) / A.ppb()), v: RW.clamp(1 - (e.clientY - r.top - 4) / (AUTO_H - 8), 0, 1) }; };
  laneEl.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !pd) return;
    e.preventDefault();
    RW.begin();
    if (!lane) { lane = { param: view, pts: [] }; tr.auto = tr.auto || []; tr.auto.push(lane); }
    const p0 = toPt(e), ppb = A.ppb();
    let hit = lane.pts.find(p => Math.abs(p.t * ppb - p0.t * ppb) < 7 && Math.abs(p.v - p0.v) * (AUTO_H - 8) < 8);
    if (!hit) { hit = { t: A.snap(p0.t, RW.state.snap / 4 || 0), v: p0.v }; lane.pts.push(hit); lane.pts.sort((a, b) => a.t - b.t); }
    const tip = h('div', { class: 'auto-tip' }); document.body.append(tip);
    const show = ev => { tip.textContent = pd.fmt(hit.v); tip.style.left = ev.clientX + 12 + 'px'; tip.style.top = ev.clientY - 24 + 'px'; };
    show(e); draw();
    const mv = ev => { const p = toPt(ev); hit.t = ev.shiftKey ? p.t : A.snap(p.t, RW.state.snap / 4 || 0); hit.v = p.v; lane.pts.sort((a, b) => a.t - b.t); draw(); show(ev); RW.engine.refreshAutomation(); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); tip.remove(); RW.changed('auto', 'arrange'); RW.engine.refreshAutomation(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  laneEl.addEventListener('dblclick', e => {
    if (!lane) return;
    const p0 = toPt(e), ppb = A.ppb();
    const i = lane.pts.findIndex(p => Math.abs(p.t * ppb - p0.t * ppb) < 8);
    if (i >= 0) RW.commit(() => { lane.pts.splice(i, 1); RW.engine.refreshAutomation(); }, 'auto');
  });
  return row;
};

/* ---------- ruler, loop, playhead ---------- */
A.drawRuler = () => {
  const cv = A.rulerCv; if (!cv || !A.scroll) return;
  const vw = Math.max(1, A.scroll.clientWidth - HEAD_W);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = vw + 'px';
  cv.width = vw * dpr; cv.height = RULER_H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const P = RW.project, ppb = A.ppb(), bpb = RW.bpb(P), sl = A.scroll.scrollLeft;
  g.fillStyle = RW.css('--panel'); g.fillRect(0, 0, vw, RULER_H);
  // loop brace
  const L = P.loop;
  const lx0 = L.start * ppb - sl, lx1 = L.end * ppb - sl;
  g.fillStyle = L.on ? RW.css('--loop') : RW.css('--loop-off');
  g.fillRect(lx0, 2, lx1 - lx0, 10);
  const barPx = ppb * bpb;
  const every = barPx < 26 ? Math.ceil(26 / barPx / 2) * 2 : 1;
  const first = Math.floor(sl / barPx);
  g.font = '600 11px "Roboto Mono", ui-monospace, monospace';
  for (let bar = first; bar * barPx - sl < vw; bar++) {
    const x = bar * barPx - sl;
    g.fillStyle = RW.css('--line-strong');
    g.fillRect(Math.round(x), bar % every ? 22 : 14, 1, RULER_H);
    if (bar % every === 0) { g.fillStyle = RW.css('--muted'); g.fillText(String(bar + 1), x + 4, 26); }
    if (barPx / bpb > 14) for (let b = 1; b < bpb; b++) { g.fillStyle = RW.css('--line'); g.fillRect(Math.round(x + b * ppb), 24, 1, 6); }
  }
  g.fillStyle = RW.css('--line'); g.fillRect(0, RULER_H - 1, vw, 1);
};
A.bindRuler = cv => {
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const r = cv.getBoundingClientRect();
    const toBeat = ev => Math.max(0, (ev.clientX - r.left + A.scroll.scrollLeft) / A.ppb());
    const P = RW.project;
    if (e.clientY - r.top < 13) { // loop brace
      const bpb = RW.bpb(); const snap = RW.state.snap || 1;
      const b0 = toBeat(e), L = P.loop, ppb = A.ppb();
      const nearS = Math.abs(b0 - L.start) * ppb < 8, nearE = Math.abs(b0 - L.end) * ppb < 8, inside = b0 > L.start && b0 < L.end;
      RW.begin();
      const orig = { ...L };
      const mode = nearS ? 's' : nearE ? 'e' : inside ? 'm' : 'n';
      const anchor = A.snap(b0, snap);
      const mv = ev => {
        const b = toBeat(ev);
        if (mode === 's') L.start = Math.min(A.snap(b, snap), L.end - snap);
        else if (mode === 'e') L.end = Math.max(A.snap(b, snap), L.start + snap);
        else if (mode === 'm') { const d = A.snap(b - b0, snap); L.start = Math.max(0, orig.start + d); L.end = L.start + (orig.end - orig.start); }
        else { const c = A.snap(b, snap); L.start = Math.min(anchor, c); L.end = Math.max(anchor, c); if (L.end - L.start < snap) L.end = L.start + snap; L.on = true; }
        A.positionLoop(); A.drawRuler();
      };
      const up = ev => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        if (mode === 'n' && Math.abs(ev.clientX - e.clientX) < 3) { L.start = orig.start; L.end = orig.end; L.on = !orig.on; }
        if (mode === 'n' && L.end - L.start < snap) { L.end = L.start + bpb; }
        RW.changed('meta');
      };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      return;
    }
    RW.ui.seek(A.snap(toBeat(e)));
    const mv = ev => RW.ui.seek(Math.max(0, A.snap(toBeat(ev))), true);
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (RW.engine.playing) RW.ui.seek(RW.state.playhead); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
};
A.positionLoop = () => {
  if (!A.loopShade) return;
  const L = RW.project.loop, ppb = A.ppb();
  A.loopShade.style.left = HEAD_W + L.start * ppb + 'px';
  A.loopShade.style.width = Math.max(0, (L.end - L.start) * ppb) + 'px';
  A.loopShade.hidden = !L.on;
};
A.playheadBeat = () => Math.max(0, A.scrubBeat ?? (RW.engine && RW.engine.playing ? RW.engine.position : RW.state.playhead));
A.positionPlayhead = (beat) => {
  if (!A.playheadEl) return;
  const x = Math.max(0, A.scrubBeat ?? beat ?? A.playheadBeat()) * A.ppb();
  A.playheadEl.style.transform = `translateX(${HEAD_W + x}px)`;
  A.playheadEl.style.visibility = x < A.scroll.scrollLeft - 1 ? 'hidden' : ''; // scrolled under the track headers
  if (A.handleEl) A.handleEl.style.transform = `translateX(${x}px)`;
};
A.nearPlayhead = (target, cx, cy, slop) => {
  if (!A.playheadEl || RW.state.recording || target.closest('.rg-h, .ruler-row, .auto-row, button, input, select, .knob')) return false;
  const sc = A.scroll, r = sc.getBoundingClientRect(), x = cx - r.left, at = A.playheadBeat() * A.ppb() - sc.scrollLeft;
  if (at < -1 || x > sc.clientWidth || cy - r.top > sc.clientHeight) return false; // off screen, or on a scrollbar
  return Math.abs(x - HEAD_W - at) <= slop;
};
// Drag the playhead: it snaps like a ruler click, scrolls the song at the edges, and playback resumes from where it's dropped.
A.dragPlayhead = e => {
  if (RW.state.recording) return;
  e.preventDefault(); e.stopPropagation();
  const sc = A.scroll, id = e.pointerId, x0 = e.clientX;
  const beatAt = cx => (cx - sc.getBoundingClientRect().left - HEAD_W + sc.scrollLeft) / A.ppb();
  const grab = beatAt(x0) - A.playheadBeat(); // so it doesn't jump when grabbed off-centre
  let x = x0, moved = false, raf = 0;
  const apply = () => { A.scrubBeat = Math.max(0, A.snap(beatAt(x) - grab)); RW.ui.seek(A.scrubBeat, true); };
  const edge = () => {
    const r = sc.getBoundingClientRect(), lo = r.left + HEAD_W + 28, hi = r.left + sc.clientWidth - 28;
    const v = x > hi ? x - hi : x < lo && sc.scrollLeft > 0 ? x - lo : 0;
    if (v && moved) { sc.scrollLeft += RW.clamp(v, -60, 60) * 0.4; apply(); }
    raf = requestAnimationFrame(edge);
  };
  const mv = ev => { if (ev.pointerId !== id) return; x = ev.clientX; if (Math.abs(x - x0) > 2) moved = true; if (moved) apply(); };
  const up = ev => {
    if (ev.pointerId !== id) return;
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    cancelAnimationFrame(raf);
    const b = A.scrubBeat;
    A.scrubBeat = null; A.dragging = false; sc.classList.remove('scrubbing');
    if (b != null && RW.engine.playing) RW.ui.seek(b);
  };
  A.dragging = true; sc.classList.add('scrubbing');
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  raf = requestAnimationFrame(edge);
};
// Follow the playhead like a tape: once it reaches 70% of the view the song scrolls under it continuously
// (no page jumps); when it jumps back (loop, seek) the view glides there. Pauses for a moment after the
// user scrolls or while they drag something.
A.follow = (beat) => {
  if (!RW.state.follow || !A.scroll || A.dragging) return;
  const now = performance.now();
  if (now - (A.userScrollAt ?? -1e9) < 1500) return;
  const sc = A.scroll, x = beat * A.ppb(), sl = sc.scrollLeft, vw = sc.clientWidth - HEAD_W;
  if (vw < 80) return;
  const max = sc.scrollWidth - sc.clientWidth;
  if (A.glide) {
    const g = A.glide, k = Math.min(1, (now - g.t0) / 260), e = 1 - Math.pow(1 - k, 3);
    sc.scrollLeft = g.from + (g.to - g.from) * e;
    if (k >= 1) A.glide = null;
    return;
  }
  const lead = vw * 0.7;
  if (x < sl || x > sl + vw * 1.5) A.glide = { from: sl, to: RW.clamp(x - vw * 0.12, 0, max), t0: now };
  else if (x > sl + lead && sl < max) sc.scrollLeft = Math.min(max, x - lead);
};

/* ---------- drops ---------- */
A.handleDrop = async e => {
  const laneEl = e.target.closest && e.target.closest('.arr-lane');
  const r = A.inner.getBoundingClientRect();
  const beat = Math.max(0, A.floorSnap((e.clientX - r.left - HEAD_W) / A.ppb()));
  const trackId = laneEl && laneEl.dataset.id;
  const assetId = e.dataTransfer.getData('text/rw-asset');
  if (assetId) { RW.ui.placeAudio(assetId, beat, trackId); return; }
  const files = await RW.filesFromDrop(e.dataTransfer);
  if (files.length) RW.ui.importFiles(files, { beat, trackId });
};
})();
