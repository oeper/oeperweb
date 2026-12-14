/* oneBand — app shell: top bar, transport, dock, dialogs, import/export, recording, input */
(() => {
'use strict';
const RW = window.RW;
const h = RW.h;
const ui = RW.ui = {};

RW.state = Object.assign({
  selTrack: null, selRegions: new Set(), editRegion: null, playhead: 0, zoom: 26, snap: 1, dock: 'editor', dockOpen: true, dockH: Math.round(Math.min(520, Math.max(300, innerHeight * 0.48))),
  follow: true, fxTarget: null, typing: false, octave: 4, vel: 0.85, recording: false, focus: 'arrange', sustain: false,
}, RW.ls.get('ui', {}));
RW.state.selRegions = new Set();
RW.state.dockH = Math.round(Math.min(Math.max(160, innerHeight - 180), Math.max(160, RW.state.dockH)));
const saveUi = () => { const s = RW.state; RW.ls.set('ui', { zoom: s.zoom, snap: s.snap, snapBar: !!s.snapBar, dock: s.dock, dockOpen: s.dockOpen, dockH: s.dockH, follow: s.follow, octave: s.octave }); };

/* ---------- project factories ---------- */
RW.newTrack = (kind, def, name) => {
  const P = RW.project;
  const n = P.tracks.length;
  return { id: RW.uid('t_'), name: name || (kind === 'audio' ? 'Audio ' + (P.tracks.filter(t => t.kind === 'audio').length + 1) : (def && def.name) || 'Track'), kind,
    color: RW.TRACK_COLORS[n % RW.TRACK_COLORS.length], volume: 0.8, pan: 0, mute: false, solo: false, arm: false,
    instrument: kind === 'audio' ? null : def, fx: [], regions: [], auto: [], autoView: 'vol', showAuto: false };
};
RW.emptyProject = (name = 'Untitled song') => ({ v: 1, id: RW.uid('p_'), name, bpm: 120, sig: [4, 4], key: 0, scale: 'major', tuning: { a4: 440, edo: 12 }, swing: 0, swingGrid: 0.25,
  loop: { on: false, start: 0, end: 16 }, metronome: false, countIn: true, masterVol: 0.8, masterFx: [], limiter: true, tracks: [] });
RW.demoProject = () => {
  const P = RW.emptyProject('Night Drive (demo)');
  P.starter = true; // until edited, it follows the starting SoundFont
  Object.assign(P, { bpm: 92, key: 9, scale: 'minor', swing: 0.22, loop: { on: true, start: 0, end: 32 } });
  RW.project = P;
  const add = (kind, def, name) => { const t = RW.newTrack(kind, def, name); P.tracks.push(t); return t; };
  // drums
  const dr = add('drums', RW.makeDef('drums', 'Electro Kit'), 'Drums');
  const dn = [];
  [[0, 0.95], [1.5, 0.8], [2.5, 0.9]].forEach(([t, v]) => dn.push({ p: 36, t, d: 0.25, v }));
  [1, 3].forEach(t => { dn.push({ p: 39, t, d: 0.25, v: 0.85 }); dn.push({ p: 38, t, d: 0.25, v: 0.6 }); });
  for (let t = 0; t < 3.5; t += 0.5) dn.push({ p: 42, t, d: 0.25, v: t % 1 ? 0.45 : 0.62 });
  dn.push({ p: 42, t: 2.75, d: 0.25, v: 0.35 }, { p: 46, t: 3.5, d: 0.5, v: 0.6 });
  dr.regions.push({ id: RW.uid('r_'), name: 'Beat', start: 0, length: 32, clipLen: 4, notes: dn });
  dr.volume = 0.75;
  // 808 with slides
  const bass = add('inst', RW.makeDef('builtin', '808 Bass'), '808 Glide');
  bass.regions.push({ id: RW.uid('r_'), name: '808 slides', start: 0, length: 32, clipLen: 8, notes: [
    { p: 33, t: 0, d: 1.5, v: 0.9 }, { p: 33, t: 1.5, d: 0.5, v: 0.7 }, { p: 45, t: 2, d: 0.5, v: 0.8, g: 1 }, { p: 33, t: 2.5, d: 1.5, v: 0.85, g: 1 },
    { p: 29, t: 4, d: 1.5, v: 0.9 }, { p: 29, t: 5.5, d: 0.5, v: 0.7 }, { p: 36, t: 6, d: 1, v: 0.85, g: 1 }, { p: 31, t: 7, d: 1, v: 0.85, g: 1 }] });
  bass.volume = 0.7;
  bass.fx.push(RW.newFx('distortion', { mode: 'tape', drive: 0.25, mix: 0.6, out: -3 }));
  // keys with a filter sweep automation
  const keys = add('inst', RW.makeDef('builtin', 'Grand Piano'), 'Keys');
  const ch = [[57, 60, 64], [53, 57, 60], [52, 55, 60], [55, 59, 62]];
  const kn = []; ch.forEach((c, i) => c.forEach((p, j) => kn.push({ p, t: i * 4 + j * 0.02, d: 3.8, v: 0.6 })));
  keys.regions.push({ id: RW.uid('r_'), name: 'Am F C G', start: 0, length: 32, clipLen: 16, notes: kn });
  const filt = RW.newFx('filter', { type: 'lowpass', cutoff: 900, q: 1 });
  keys.fx.push(filt, RW.newFx('reverb', { size: 2.6, mix: 0.24 }));
  keys.auto.push({ param: `fx:${filt.id}:cutoff`, pts: [{ t: 0, v: 0.38 }, { t: 16, v: 0.62 }, { t: 30, v: 0.9 }, { t: 32, v: 0.4 }] });
  keys.autoView = `fx:${filt.id}:cutoff`; keys.showAuto = true; keys.volume = 0.7;
  // lead melody with glides
  const lead = add('inst', RW.makeDef('synth', 'Saw Lead'), 'Lead');
  lead.regions.push({ id: RW.uid('r_'), name: 'Hook', start: 16, length: 16, clipLen: 16, notes: [
    { p: 76, t: 0, d: 1, v: 0.8 }, { p: 79, t: 1, d: 0.5, v: 0.7 }, { p: 81, t: 1.5, d: 1.5, v: 0.85, g: 1 }, { p: 79, t: 3, d: 0.5, v: 0.7 }, { p: 76, t: 3.5, d: 0.5, v: 0.7 },
    { p: 74, t: 4, d: 1, v: 0.8 }, { p: 72, t: 5, d: 1, v: 0.75, g: 1 }, { p: 69, t: 6, d: 2, v: 0.8 },
    { p: 72, t: 8, d: 0.75, v: 0.8 }, { p: 74, t: 8.75, d: 0.25, v: 0.6, g: 1 }, { p: 76, t: 9, d: 1.5, v: 0.85 }, { p: 79, t: 10.5, d: 0.5, v: 0.75, g: 1 },
    { p: 81, t: 11, d: 1, v: 0.85 }, { p: 79, t: 12, d: 0.5, v: 0.7 }, { p: 76, t: 12.5, d: 1.5, v: 0.8, g: 1 }, { p: 74, t: 14, d: 1, v: 0.75 }, { p: 76, t: 15, d: 1, v: 0.8, g: 1 }] });
  lead.fx.push(RW.newFx('delay', { sync: '1/8d', feedback: 0.35, mix: 0.2, tone: 4000 }), RW.newFx('reverb', { size: 2.2, mix: 0.2 }));
  lead.volume = 0.5;
  add('audio', null, 'Vocals');
  return P;
};

/* ---------- top bar ---------- */
ui.buildTopbar = () => {
  const P = () => RW.project;
  const name = h('input', { id: 'docTitle', 'aria-label': 'Song name', spellcheck: 'false', autocomplete: 'off', onchange: e => RW.commit(() => { P().name = e.target.value.trim() || 'Untitled song'; }, 'meta'), onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } });
  const playBtn = h('button', { class: 'tp play', type: 'button', title: 'Play / pause (Space)', 'aria-label': 'Play', onclick: () => ui.togglePlay() }, RW.ic('play'));
  const recBtn = h('button', { class: 'tp rec', type: 'button', title: 'Record (R)', 'aria-label': 'Record', onclick: () => ui.toggleRecord() }, RW.ic('rec'));
  const loopBtn = h('button', { class: 'tp tg', type: 'button', title: 'Loop (L)', 'aria-label': 'Loop', onclick: () => ui.toggleLoop() }, RW.ic('loop'));
  const metBtn = h('button', { class: 'tp tg', type: 'button', title: 'Metronome (K)', 'aria-label': 'Metronome', onclick: () => RW.commit(() => { P().metronome = !P().metronome; }, 'meta') }, RW.ic('metro'));
  const pos = h('div', { class: 'lcd-pos', 'aria-label': 'Position in bars and beats' }, '1.1.1');
  const clock = h('div', { class: 'lcd-clock' }, '0:00.00');
  const bpm = h('input', { class: 'bpm', type: 'number', min: 20, max: 300, step: 1, id: 'bpm', 'aria-label': 'Tempo in BPM', onchange: e => ui.setBpm(+e.target.value) });
  const sig = RW.select(['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '12/8'], '4/4', v => RW.commit(() => { P().sig = v.split('/').map(Number); }, 'meta'), { 'aria-label': 'Time signature', class: 'dd compact' });
  const key = RW.select(RW.NOTE_NAMES.map((n, i) => ({ label: n, value: i })), 0, v => RW.commit(() => { P().key = +v; }, 'meta'), { 'aria-label': 'Key', class: 'dd compact ks' });
  const scale = RW.select(Object.keys(RW.SCALES), 'major', v => RW.commit(() => { P().scale = v; }, 'meta'), { 'aria-label': 'Scale', class: 'dd compact ks' });
  const snap = RW.select([{ label: 'Snap: bar', value: 'bar' }, { label: 'Snap: beat', value: 1 }, { label: 'Snap: 1/8', value: 0.5 }, { label: 'Snap: 1/16', value: 0.25 }, { label: 'Snap: off', value: 0 }], RW.state.snapBar ? 'bar' : RW.state.snap,
    v => { RW.state.snap = v === 'bar' ? RW.bpb() : +v; RW.state.snapBar = v === 'bar'; saveUi(); }, { 'aria-label': 'Timeline snap', class: 'dd compact' });
  const followBtn = h('button', { class: 'tp tg small' + (RW.state.follow ? ' on' : ''), type: 'button', title: 'Follow the playhead', 'aria-label': 'Follow playhead', 'aria-pressed': String(RW.state.follow), onclick: e => { RW.state.follow = !RW.state.follow; e.currentTarget.classList.toggle('on', RW.state.follow); e.currentTarget.setAttribute('aria-pressed', String(RW.state.follow)); saveUi(); } }, RW.ic('follow'));
  const typeBtn = h('button', { class: 'tp tg small', type: 'button', title: 'Play notes with your computer keyboard (A–L row)', 'aria-label': 'Computer keyboard as piano', onclick: () => { RW.state.typing = !RW.state.typing; RW.bus.emit('typing'); } }, RW.ic('keys'));
  const saved = h('span', { class: 'savestate', 'aria-live': 'polite' }, 'Saved');
  const ms = n => h('span', { class: 'ms', 'aria-hidden': 'true' }, n);
  const tbtn = (icon, title, onclick, data) => h('button', { class: 'tb-btn', type: 'button', title, 'aria-label': title, dataset: data || {}, onclick }, ms(icon));
  const title = h('header', { class: 'titlebar' },
    h('div', { class: 'logo', 'aria-hidden': 'true' }, ms('graphic_eq')),
    h('span', { class: 'appname' }, 'oneBand'),
    h('div', { class: 'qat' },
      tbtn('save', 'Save (Ctrl+S)', () => { RW.saveProject(); RW.toast('Saved in this browser'); }, { act: 'save' }),
      tbtn('undo', 'Undo (Ctrl+Z)', () => RW.history.doUndo()),
      tbtn('redo', 'Redo (Ctrl+Shift+Z)', () => RW.history.doRedo())),
    h('div', { class: 'docname' }, name, saved),
    tbtn('apps', 'Apps and Home', e => ONE.appSwitcher(e.currentTarget), { act: 'apps' }),
    tbtn('palette', 'App color', e => ONE.seedMenu(e.currentTarget), { act: 'seed' }),
    tbtn('keyboard', 'Keyboard shortcuts', () => ui.shortcuts(), { act: 'shortcuts' }));
  const tools = h('div', { class: 'toolbar' },
    h('div', { class: 'tb-left' },
      h('button', { class: 'tab file', type: 'button', onclick: () => ONE.backstage.show('home') }, 'File'),
      h('button', { class: 'tab', type: 'button', 'aria-haspopup': 'menu', onclick: e => ui.editMenu(e.currentTarget) }, 'Edit', RW.ic('chevron'))),
    h('div', { class: 'tb-center' },
      h('div', { class: 'transport' },
        h('button', { class: 'tp', type: 'button', title: 'Go to start (Home)', 'aria-label': 'Go to start', onclick: () => ui.seek(0) }, RW.ic('start')),
        playBtn,
        h('button', { class: 'tp', type: 'button', title: 'Stop and return', 'aria-label': 'Stop', onclick: () => ui.stop() }, RW.ic('stop')),
        recBtn, loopBtn, metBtn),
      h('div', { class: 'lcd' }, h('div', { class: 'lcd-main' }, pos, clock),
        h('label', { class: 'lcd-bpm' }, bpm, h('span', null, 'BPM')), sig, key, scale)),
    h('div', { class: 'tb-right' }, snap,
      RW.btn('zoomOut', 'Zoom out (−)', () => RW.arrange.setZoom(RW.state.zoom / 1.3)), RW.btn('zoomIn', 'Zoom in (+)', () => RW.arrange.setZoom(RW.state.zoom * 1.3)),
      followBtn, typeBtn,
      RW.btn('gear', 'Settings', () => ui.settings())));
  ui.tb = { name, playBtn, recBtn, loopBtn, metBtn, pos, clock, bpm, sig, key, scale, typeBtn, saved, snap };
  return [title, tools];
};
ui.updateTopbar = () => {
  const t = ui.tb; if (!t) return;
  const P = RW.project;
  if (document.activeElement !== t.name) t.name.value = P.name;
  if (document.activeElement !== t.bpm) t.bpm.value = P.bpm;
  t.sig.value = P.sig.join('/'); t.key.value = P.key; t.scale.value = P.scale;
  t.loopBtn.classList.toggle('on', P.loop.on); t.loopBtn.setAttribute('aria-pressed', String(P.loop.on));
  t.metBtn.classList.toggle('on', !!P.metronome); t.metBtn.setAttribute('aria-pressed', String(!!P.metronome));
  t.typeBtn.classList.toggle('on', RW.state.typing); t.typeBtn.setAttribute('aria-pressed', String(RW.state.typing));
  const playing = RW.engine.playing;
  t.playBtn.replaceChildren(RW.ic(playing ? 'pause' : 'play')); t.playBtn.classList.toggle('on', playing); t.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  t.recBtn.classList.toggle('on', RW.state.recording);
  if (RW.state.snapBar) RW.state.snap = RW.bpb();
  document.title = (P.name || 'Untitled') + ' · oneBand';
};
ui.setBpm = v => {
  v = RW.clamp(Math.round(v) || 120, 20, 300);
  const P = RW.project; if (v === P.bpm) return;
  const k = P.bpm / v;
  RW.commit(() => { for (const t of P.tracks) for (const r of t.regions) if (r.asset) { r.length *= k; r.clipLen *= k; } P.bpm = v; }, 'meta');
};
/* ---------- default song ----------
   The song oneBand opens with. Reloading the page stays on the song that was open: only a new visit starts with the default. */
const visit = { get seen() { try { return !!sessionStorage.getItem('rw.seen'); } catch { return false; } }, mark() { try { sessionStorage.setItem('rw.seen', '1'); } catch { /* storage unavailable */ } } };
ui.defaultSong = () => RW.ls.get('defaultSong', null); // { id, name, open }
ui.setDefaultSong = (id, name) => {
  RW.ls.set('defaultSong', id ? { id, name, open: true } : null);
  RW.toast(id ? `“${name}” is your default song now. oneBand opens with it.` : 'No default song. oneBand opens with the last song you worked on.');
};
// A copy to work on, so the default itself stays as it is.
ui.copyOfDefault = async () => {
  const ds = ui.defaultSong(), r = ds && await RW.idb.get('projects', ds.id);
  if (!r) { RW.toast('The default song is no longer in this browser', 'err'); return; }
  await RW.saveProject();
  const P = JSON.parse((ds.id === RW.project.id ? await RW.idb.get('projects', ds.id) : r).data);
  P.id = RW.uid('p_'); P.name += ' (copy)';
  RW.setProject(P); await RW.saveProject();
};
ui.songFromMidi = async file => {
  try { if (!RW.DSP.readMidi(await file.arrayBuffer()).tracks.length) throw new Error('That MIDI file has no notes'); } catch (e) { RW.toast(e.message, 'err'); return; }
  await RW.saveProject();
  RW.setProject(RW.emptyProject(file.name.replace(/\.(mid|midi)$/i, '').replace(/[_\s]+/g, ' ').trim() || 'MIDI song'));
  await ui.importMidi(file);
  const P = RW.project, bpb = RW.bpb(P);
  P.loop = { on: false, start: 0, end: Math.max(bpb * 4, Math.ceil(RW.songEnd(P) / bpb) * bpb) };
  if (P.tracks[0]) { RW.state.selTrack = P.tracks[0].id; RW.state.editRegion = P.tracks[0].regions[0].id; }
  RW.history.clear(); RW.changed('all'); ui.seek(0);
  await RW.saveProject();
};
ui.editMenu = a => RW.menuAt(a, [
  { label: 'Undo', icon: 'undo', kbd: 'Ctrl+Z', disabled: !RW.history.undo.length, action: () => RW.history.doUndo() },
  { label: 'Redo', icon: 'redo', kbd: 'Ctrl+Shift+Z', disabled: !RW.history.redo.length, action: () => RW.history.doRedo() },
  { sep: true },
  { label: 'Copy regions', icon: 'copy', kbd: 'Ctrl+C', action: () => RW.arrange.copy() },
  { label: 'Paste at playhead', icon: 'copy', kbd: 'Ctrl+V', action: () => RW.arrange.paste() },
  { label: 'Duplicate regions', icon: 'copy', kbd: 'Ctrl+D', action: () => RW.arrange.duplicate() },
  { label: 'Split at playhead', icon: 'split', kbd: 'S', action: () => RW.arrange.splitAtPlayhead() },
  { label: 'Delete regions', icon: 'trash', kbd: 'Del', action: () => RW.arrange.deleteSelected() },
  { sep: true },
  { label: 'Add track…', icon: 'plus', action: () => ui.addTrackDialog() },
  { label: 'Settings…', icon: 'gear', action: () => ui.settings() },
  { label: 'Keyboard shortcuts', icon: 'keys', action: () => ui.shortcuts() },
]);

/* ---------- dock ---------- */
const TABS = [['editor', 'Editor', 'pencil'], ['mixer', 'Mixer', 'sliders'], ['instrument', 'Instrument', 'piano'], ['fx', 'Effects', 'fx'], ['sounds', 'Sounds', 'library'], ['keys', 'Keyboard', 'keys']];
const MODS = { editor: () => RW.editor, mixer: () => RW.mixer, instrument: () => RW.instPanel, fx: () => RW.fxPanel, sounds: () => RW.soundsPanel, keys: () => RW.kbdPanel };
ui.buildDock = () => {
  const tabs = h('div', { class: 'dock-tabs', role: 'tablist' }, ...TABS.map(([id, label, icon]) => h('button', { class: 'dtab', type: 'button', role: 'tab', dataset: { id }, onclick: () => { if (RW.state.dock === id && RW.state.dockOpen) { RW.state.dockOpen = false; ui.renderDock(); } else ui.showDock(id); } }, RW.ic(icon), h('span', null, label))));
  const grip = h('div', { class: 'dock-grip', title: 'Drag to resize', role: 'separator', 'aria-orientation': 'horizontal' });
  grip.addEventListener('pointerdown', e => {
    e.preventDefault(); const y0 = e.clientY, h0 = RW.state.dockH;
    const mv = ev => { RW.state.dockH = RW.clamp(h0 + (y0 - ev.clientY), 160, innerHeight - 180); ui.dock.style.setProperty('--dock-h', RW.state.dockH + 'px'); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); saveUi(); ui.renderDock(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  const body = h('div', { class: 'dock-body' });
  const collapse = RW.btn('chevron', 'Hide panel', () => { RW.state.dockOpen = !RW.state.dockOpen; ui.renderDock(); }, 'dock-collapse');
  ui.dock = h('section', { class: 'dock', style: { '--dock-h': RW.state.dockH + 'px' } }, grip, h('div', { class: 'dock-bar' }, tabs, collapse), body);
  ui.dockBody = body;
  return ui.dock;
};
ui.showDock = id => { RW.state.dock = id; RW.state.dockOpen = true; saveUi(); ui.renderDock(); };
ui.renderDock = () => {
  const s = RW.state;
  ui.dock.classList.toggle('closed', !s.dockOpen);
  ui.dock.querySelectorAll('.dtab').forEach(b => { const on = b.dataset.id === s.dock && s.dockOpen; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  if (!s.dockOpen) { ui.dockBody.replaceChildren(); return; }
  const host = h('div', { class: 'dock-panel' });
  ui.dockBody.replaceChildren(host);
  if (s.dock !== 'editor') RW.editor.prEls = RW.editor.stepEls = null;
  if (s.dock !== 'mixer') RW.mixer.meters = null;
  for (const k in MODS) { const m = MODS[k](); if (k !== s.dock) m.el = null; }
  MODS[s.dock]().mount(host);
};
ui.panelRender = (id) => { if (RW.state.dockOpen && RW.state.dock === id) MODS[id]().render(); };

/* ---------- transport ---------- */
ui.play = () => { RW.audioCtx().resume(); RW.state.playStart = RW.state.playhead; RW.engine.play(RW.state.playhead); ui.updateTopbar(); };
ui.pause = () => { const pos = RW.engine.position; if (RW.state.recording) RW.rec.stop(); RW.engine.stop(); RW.state.playhead = Math.max(0, pos); RW.arrange.positionPlayhead(); ui.updateTopbar(); };
ui.togglePlay = () => (RW.engine.playing ? ui.pause() : ui.play());
ui.stop = () => {
  const was = RW.engine.playing;
  if (RW.state.recording) RW.rec.stop();
  RW.engine.stop();
  RW.state.playhead = was ? Math.max(0, RW.state.playStart || 0) : 0;
  RW.arrange.positionPlayhead(); ui.updateTopbar();
  if (!was) RW.arrange.scroll.scrollLeft = 0;
};
ui.seek = (b, scrub) => {
  RW.state.playhead = Math.max(0, b);
  if (RW.engine.playing && !scrub) { RW.engine.play(RW.state.playhead); RW.state.playStart = RW.state.playhead; }
  RW.arrange.positionPlayhead(RW.state.playhead);
  if (!RW.engine.playing) RW.engine.refreshAutomation();
};
ui.toggleLoop = () => RW.commit(() => { const L = RW.project.loop; L.on = !L.on; if (L.on && L.end - L.start < 1) { const bpb = RW.bpb(); L.start = Math.floor(RW.state.playhead / bpb) * bpb; L.end = L.start + bpb * 4; } }, 'meta');
ui.toggleRecord = () => (RW.state.recording ? ui.pause() : RW.rec.start());

/* ---------- live input (on-screen keys, computer keys, MIDI) ---------- */
RW.live = {
  held: new Map(),
  target() { const P = RW.project; const armed = P.tracks.find(t => t.arm && t.kind !== 'audio'); if (armed) return armed; const t = RW.track(RW.state.selTrack); return t && t.kind !== 'audio' ? t : null; },
  on(key, pitch, vel) {
    if (this.held.has(key)) this.off(key);
    const tr = this.target(); if (!tr) { if (!this.warned) { RW.toast('Select an instrument or drum track to play it'); this.warned = true; } return; }
    const hd = RW.engine.liveOn(tr.id, pitch, vel);
    this.held.set(key, { hd, rn: RW.rec.midiOn(pitch, vel), pitch });
    RW.kbdPanel.highlight(pitch, true);
  },
  off(key) { const x = this.held.get(key); if (!x) return; this.held.delete(key); RW.engine.liveOff(x.hd); RW.rec.midiOff(x.rn); RW.kbdPanel.highlight(x.pitch, false); },
  allOff() { for (const k of [...this.held.keys()]) this.off(k); },
  keyMap() { return { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 }; },
};
RW.midi = {
  status: 'Use a USB MIDI keyboard in Chrome or Edge', connected: false,
  async init() {
    if (!navigator.requestMIDIAccess) { this.status = 'This browser has no MIDI keyboard support (try Chrome or Edge)'; RW.toast(this.status, 'err'); return; }
    try {
      const acc = await navigator.requestMIDIAccess();
      const bind = () => { let n = 0; acc.inputs.forEach(inp => { inp.onmidimessage = m => this.msg(m); n++; }); this.connected = n > 0; this.status = n ? `MIDI: ${n} device${n > 1 ? 's' : ''} connected` : 'MIDI: plug in a keyboard'; RW.toast(this.status); ui.panelRender('keys'); };
      acc.onstatechange = bind; bind();
    } catch (e) { this.status = 'MIDI access was blocked here'; RW.toast(this.status + '. Download the standalone file to use a MIDI keyboard.', 'err'); }
  },
  msg(m) {
    const [st, a, b] = m.data, type = st & 0xf0;
    if (type === 0x90 && b > 0) RW.live.on('midi' + a, a, b / 127);
    else if (type === 0x80 || type === 0x90) RW.live.off('midi' + a);
    else if (type === 0xb0 && a === 64) { const t = RW.live.target(); if (t) RW.engine.pedal(t.id, b >= 64); }
  },
};

/* ---------- recording ---------- */
RW.rec = {
  notes: [],
  async start() {
    const P = RW.project;
    let targets = P.tracks.filter(t => t.arm);
    if (!targets.length) { const t = RW.track(RW.state.selTrack); if (t) targets = [t]; }
    if (!targets.length) { RW.toast('Add a track first, then press record'); return; }
    const audioT = targets.filter(t => t.kind === 'audio');
    const midiT = targets.filter(t => t.kind !== 'audio');
    let mic = false;
    if (audioT.length) mic = await this.openMic();
    if (!mic && !midiT.length) return;
    this.audioTrack = mic ? audioT[0] : null; this.midiTrack = midiT[0] || null;
    if (this.audioTrack && P.loop.on) { P.loop.on = false; RW.toast('Loop turned off while recording audio'); RW.changed('meta'); }
    this.startBeat = RW.engine.playing ? RW.engine.position : RW.state.playhead;
    this.notes = [];
    RW.state.recording = true;
    if (!RW.engine.playing) {
      const ci = P.countIn ? RW.bpb() : 0;
      RW.state.playStart = this.startBeat;
      RW.audioCtx().resume();
      RW.engine.play(this.startBeat - ci, { countIn: ci ? this.startBeat : null });
    }
    if (this.audioTrack) this.beginCapture();
    if (this.midiTrack) RW.toast(`Recording on “${this.midiTrack.name}” — play the on-screen keys, your computer keys or a MIDI keyboard`);
    ui.updateTopbar();
  },
  midiOn(p, v) { if (!RW.state.recording || !this.midiTrack) return null; const b = RW.engine.position; const n = { p, v: +v.toFixed(3), b: Math.max(b, this.startBeat), d: null }; this.notes.push(n); return n; },
  midiOff(n) { if (!n || n.d != null) return; const b = RW.engine.position; let d = b - n.b; const L = RW.project.loop; if (d <= 0 && L.on) d = L.end - n.b; n.d = Math.max(1 / 32, d); },
  stop() {
    if (!RW.state.recording) return;
    RW.state.recording = false;
    for (const n of this.notes) if (n.d == null) this.midiOff(n);
    if (this.notes.length && this.midiTrack) {
      const tr = this.midiTrack, bpb = RW.bpb();
      const s = Math.floor(Math.min(...this.notes.map(n => n.b)) / bpb) * bpb;
      const e = Math.max(s + bpb, Math.ceil(Math.max(...this.notes.map(n => n.b + n.d)) / bpb) * bpb);
      RW.commit(() => {
        const r = { id: RW.uid('r_'), name: 'Take ' + (tr.regions.length + 1), start: s, length: e - s, clipLen: e - s, notes: this.notes.map(n => ({ p: n.p, t: +(n.b - s).toFixed(4), d: +n.d.toFixed(4), v: n.v })) };
        tr.regions.push(r); RW.state.selRegions = new Set([r.id]); RW.state.editRegion = r.id; RW.state.selTrack = tr.id;
      });
      RW.toast(`Recorded ${this.notes.length} note${this.notes.length > 1 ? 's' : ''}`);
    } else if (this.midiTrack && !this.audioTrack) RW.toast('Nothing was played, so no take was kept');
    if (this.capturing) this.finishCapture();
    ui.updateTopbar();
  },
  async openMic() {
    if (this.stream) return true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no microphone API');
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      return true;
    } catch (e) {
      RW.toast('The microphone is not available here. Open the downloaded oneBand file in Chrome, Edge or Firefox to record, or import audio files instead.', 'err');
      return false;
    }
  },
  beginCapture() {
    const ctx = RW.audioCtx();
    this.src = ctx.createMediaStreamSource(this.stream);
    this.proc = ctx.createScriptProcessor(4096, 2, 2);
    this.chunks = []; this.capturing = true;
    this.proc.onaudioprocess = e => {
      if (!this.capturing) return;
      const ib = e.inputBuffer, L = ib.getChannelData(0).slice(), R = (ib.numberOfChannels > 1 ? ib.getChannelData(1) : ib.getChannelData(0)).slice();
      this.chunks.push({ t: e.playbackTime - ib.duration, L, R });
    };
    this.mute = ctx.createGain(); this.mute.gain.value = 0;
    this.src.connect(this.proc); this.proc.connect(this.mute); this.mute.connect(ctx.destination);
  },
  async finishCapture() {
    this.capturing = false;
    try { this.src.disconnect(); this.proc.disconnect(); this.mute.disconnect(); } catch { /* */ }
    const chunks = this.chunks; this.chunks = [];
    if (!chunks.length) return;
    const ctx = RW.audioCtx(), sr = ctx.sampleRate, spb = RW.spb();
    const lat = (RW.ls.get('latency', 20)) / 1000;
    const t0 = chunks[0].t - lat;
    const a = RW.engine.anchor;
    const b0 = a.beat + (t0 - a.time) / spb;
    const skip = Math.max(0, Math.floor((this.startBeat - b0) * spb * sr));
    const total = chunks.reduce((s, c) => s + c.L.length, 0);
    const n = total - skip; if (n <= sr * 0.05) return;
    const buf = ctx.createBuffer(2, n, sr), L = buf.getChannelData(0), R = buf.getChannelData(1);
    let w = 0, i = 0;
    for (const c of chunks) for (let k = 0; k < c.L.length; k++, i++) { if (i < skip) continue; L[w] = c.L[k]; R[w] = c.R[k]; w++; }
    const id = await RW.assets.addBuffer('Recording ' + new Date().toLocaleTimeString().replace(/:/g, '.') + '.wav', buf);
    const tr = this.audioTrack;
    const start = Math.max(0, Math.max(b0, this.startBeat));
    RW.commit(() => { const len = buf.duration / spb; tr.regions.push({ id: RW.uid('r_'), name: 'Take ' + (tr.regions.length + 1), start, length: len, clipLen: len, asset: id, offset: 0, gain: 1 }); });
    RW.toast('Audio take added');
  },
};

/* ---------- dialogs ---------- */
ui.addTrackDialog = () => {
  const tile = (icon, title, desc, fn) => h('button', { class: 'tile', type: 'button', onclick: () => { d.close(); fn(); } }, RW.ic(icon), h('b', null, title), h('span', null, desc));
  const IS = RW.iset;
  const inst = tile('piano', 'Instrument', '', async () => ui.newInstrumentTrack(await IS.newDef())), drum = tile('drum', 'Drum machine', '', async () => ui.newInstrumentTrack(await IS.newDrumDef()));
  const describe = () => {
    const n = IS.newLabel(), k = IS.kitLabel();
    inst.lastChild.textContent = n ? `Starts with “${n}”. Pick any other sound after that.` : 'Synths, piano, guitar, bass, 808 — all with glide';
    drum.lastChild.textContent = k ? `Step sequencer with “${k}”` : 'Step sequencer with three kits and your own samples';
  };
  describe();
  const off = RW.bus.on('iset', describe);
  const d = RW.dialog({ title: 'Add a track', wide: true, actions: [{ label: 'Cancel' }], onClose: off, body: h('div', null, h('label', { class: 'iset-row' }, h('span', null, 'Instrument set'), IS.select()), h('div', { class: 'tiles' },
    inst, drum,
    tile('mic', 'Voice / audio', 'Record a microphone or drop in audio files', () => ui.newAudioTrack()),
    tile('library', 'SoundFont', 'Load a .sf2 or .sf3 file and choose a preset', () => ui.loadSF2(null)),
    tile('folder', 'SFZ instrument', 'Load a free SFZ library: piano, strings, choir and more', () => RW.SFZ.dialog(null)),
    tile('upload', 'Sampler', 'Turn your own audio files into a playable instrument', () => ui.buildSamplerFromFiles(null)),
    tile('sparkle', 'Find a song', 'Search the web and add a song’s parts as tracks', () => RW.find.open()),
    tile('midi', 'Import MIDI', 'Bring in a .mid file as editable tracks', async () => { const fs = await RW.pickFiles('.mid,.midi,audio/midi', false); if (fs.length) ui.importFiles(fs, {}); }),
    tile('wave', 'Import audio', 'Place sound files on new tracks', async () => { const fs = await RW.pickFiles('audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a', true); if (fs.length) ui.importFiles(fs, { beat: RW.state.playhead }); }))) });
};
ui.newInstrumentTrack = (def, name) => {
  const kind = def.kind === 'drums' ? 'drums' : 'inst';
  let tr;
  RW.commit(() => {
    tr = RW.newTrack(kind, def, name || def.name);
    if (kind === 'drums') { const bpb = RW.bpb(); const start = Math.floor(RW.state.playhead / bpb) * bpb; const r = { id: RW.uid('r_'), name: 'Beat', start, length: bpb * 4, clipLen: bpb, notes: [] }; tr.regions.push(r); RW.state.editRegion = r.id; RW.state.selRegions = new Set([r.id]); }
    RW.project.tracks.push(tr); RW.state.selTrack = tr.id;
  });
  ui.showDock(kind === 'drums' ? 'editor' : 'instrument');
  requestAnimationFrame(() => { RW.arrange.scroll.scrollTop = RW.arrange.scroll.scrollHeight; });
  return tr;
};
ui.newAudioTrack = () => { RW.commit(() => { const tr = RW.newTrack('audio'); RW.project.tracks.push(tr); RW.state.selTrack = tr.id; tr.arm = true; RW.project.tracks.forEach(t => { if (t !== tr) t.arm = false; }); }); RW.toast('Audio track ready — press record, or drop a sound file on it'); };
ui.previewChord = tr => {
  setTimeout(() => {
    const d = tr.instrument; if (!d) return;
    if (d.kind === 'drums') { [36, 42, 38, 42].forEach((p, i) => setTimeout(() => RW.engine.preview(tr.id, p, 0.85, 0.2), i * 160)); return; }
    [60, 64, 67].forEach(p => RW.engine.preview(tr.id, p, 0.75, 0.7));
  }, 120);
};
let previewSrc = null;
ui.previewAsset = async id => {
  try {
    const b = await RW.assets.getBuffer(id); const ctx = RW.audioCtx(); ctx.resume();
    if (previewSrc) { try { previewSrc.stop(); } catch { /* */ } }
    const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = 0.8; s.connect(g); g.connect(ctx.destination); s.start(); s.stop(ctx.currentTime + Math.min(b.duration, 12));
    previewSrc = s;
  } catch (e) { RW.toast(e.message, 'err'); }
};
ui.loadSF2 = async tr => {
  const fs = await RW.pickFiles('.sf2,.sf3', false); if (!fs.length) return;
  RW.toast('Reading ' + fs[0].name + '…');
  try { const id = await RW.assets.addFile(fs[0]); await RW.iset.added(id); ui.sf2PresetDialog(id, tr); } catch (e) { RW.toast(e.message, 'err'); }
};
ui.sf2PresetDialog = async (assetId, tr) => {
  let sf; try { sf = await RW.assets.getSF2(assetId); } catch (e) { RW.toast(e.message, 'err'); return; }
  if (!sf.presets.length) { RW.toast('This SoundFont has no presets', 'err'); return; }
  let chosen = tr && tr.instrument && tr.instrument.assetId === assetId ? (sf.presets.find(p => p.bank === tr.instrument.bank && p.program === tr.instrument.program) || sf.presets[0]) : sf.presets[0];
  const search = h('input', { class: 'field', placeholder: 'Search presets', 'aria-label': 'Search presets', id: 'sf2-search' });
  const list = h('div', { class: 'preset-list', role: 'listbox', 'aria-label': 'Presets' });
  // Drum kits become a track with pads, so they open in the step sequencer.
  const defOf = p => {
    const kit = RW.sfSort(sf).kits.some(k => k.index === p.index) && RW.sfDrumDef(assetId, sf, { preset: p }, tr ? tr.regions.flatMap(r => r.notes || []) : []);
    if (kit) delete kit.gm; // picked by hand: "Use in this song" leaves it alone
    return kit || RW.sf2Def(assetId, p);
  };
  const apply = () => {
    const def = defOf(chosen);
    if (tr) RW.instPanel.setDef(tr, def); else { const t = ui.newInstrumentTrack(def); ui.previewChord(t); }
  };
  const btnOf = new Map();
  const fill = () => {
    const q = search.value.toLowerCase();
    btnOf.clear();
    list.replaceChildren(...sf.presets.filter(p => !q || p.name.toLowerCase().includes(q)).map(p => btnOf.set(p, h('button', { class: 'preset' + (p === chosen ? ' on' : ''), type: 'button', role: 'option', 'aria-selected': String(p === chosen),
      onclick: () => { chosen = p; list.querySelectorAll('.preset').forEach(b => { const on = b === btnOf.get(p); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); RW.audition(defOf(p)); }, ondblclick: () => { chosen = p; apply(); d.close(); } }, h('span', { class: 'pn' }, `${p.bank}:${p.program}`), h('span', null, p.name))).get(p)));
  };
  search.oninput = fill; fill();
  const d = RW.dialog({ title: (sf.name || RW.assets.name(assetId)), body: h('div', { class: 'stack' }, h('p', { class: 'muted-p' }, `${sf.presets.length} presets. Click one to hear it, double-click to use it.`),
    h('div', { class: 'row wrap iset-top' }, RW.toggle('Default instrument set', RW.iset.id === assetId, v => RW.iset.use(v ? assetId : null), 'Use this SoundFont for new tracks and imports'), h('span', { class: 'hint' }, 'New tracks, drum machines and MIDI imports use its instruments')), search, list),
    actions: [{ label: 'Cancel' }, { label: tr ? 'Use on track' : 'Add track', primary: true, action: apply }] });
};
ui.zonesFromFiles = async files => {
  const zones = [];
  for (const f of files) {
    try {
      const id = await RW.assets.addFile(f);
      const buf = await RW.assets.getBuffer(id);
      zones.push(ui.zoneFor(id, buf, f.name));
    } catch (e) { RW.toast(e.message, 'err'); }
  }
  return zones;
};
ui.zoneFor = (id, buf, name) => {
  let root = RW.noteFromFilename(name || ''), tune = 0;
  if (root == null) { const p = RW.DSP.detectPitch(buf); if (p) { root = p.note; tune = -p.cents; } }
  if (root == null) root = 60;
  return { assetId: id, root, tune, loKey: 0, hiKey: 127, loVel: 0, hiVel: 127, gain: 1, pan: 0, loop: false, loopStart: +(buf.duration * 0.4).toFixed(4), loopEnd: +(buf.duration * 0.85).toFixed(4), offset: 0, endTime: 0, oneShot: false };
};
ui.buildSamplerFromFiles = async tr => {
  const fs = await RW.pickFiles('audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a', true); if (!fs.length) return;
  RW.toast('Building an instrument from ' + fs.length + ' file' + (fs.length > 1 ? 's' : '') + '…');
  const zones = await ui.zonesFromFiles(fs); if (!zones.length) return;
  RW.autoMap(zones);
  const def = RW.normalizeDef({ kind: 'sampler', name: fs.length === 1 ? fs[0].name.replace(/\.[^.]+$/, '') : 'My sampler', zones, amp: { a: 0.002, d: 0.2, s: 1, r: 0.3 }, gain: 0.85 });
  if (tr) RW.instPanel.setDef(tr, def); else ui.newInstrumentTrack(def);
  ui.showDock('instrument');
};
ui.samplerFromAssets = async (ids, name) => {
  const zones = [];
  for (const id of ids) { try { const b = await RW.assets.getBuffer(id); zones.push(ui.zoneFor(id, b, (RW.assets.meta.get(id) || {}).name)); } catch (e) { RW.toast(e.message, 'err'); } }
  if (!zones.length) return;
  RW.autoMap(zones);
  const tr = ui.newInstrumentTrack(RW.normalizeDef({ kind: 'sampler', name, zones, amp: { a: 0.002, d: 0.2, s: 1, r: 0.3 }, gain: 0.85 }));
  ui.showDock('instrument'); ui.previewChord(tr);
};
ui.sliceDialog = async assetId => {
  let buf; try { buf = await RW.assets.getBuffer(assetId); } catch (e) { RW.toast(e.message, 'err'); return; }
  const st = { mode: 'hits', n: 8, key: 36, region: true };
  const keyIn = h('input', { class: 'field', value: RW.noteName(st.key), id: 'slice-key', 'aria-label': 'First key' });
  const body = h('div', { class: 'form-grid' },
    h('label', null, 'Cut at'), RW.select([{ label: 'Detected hits', value: 'hits' }, { label: 'Equal slices', value: 'equal' }], st.mode, v => { st.mode = v; }),
    h('label', null, 'Slices'), RW.select(['4', '8', '12', '16', '24', '32'], '8', v => { st.n = +v; }),
    h('label', { for: 'slice-key' }, 'First key'), keyIn,
    h('label', null, 'Also add'), RW.toggle('Region that replays it', true, v => { st.region = v; }));
  RW.dialog({ title: 'Slice “' + RW.assets.name(assetId) + '” to keys', body: h('div', null, h('p', { class: 'muted-p' }, `${buf.duration.toFixed(2)} s. Each slice goes on its own key, ready to re-arrange in the piano roll.`), body),
    actions: [{ label: 'Cancel' }, { label: 'Slice', primary: true, action: () => {
      const k = RW.parseNote(keyIn.value); if (k != null) st.key = k;
      const times = st.mode === 'hits' ? RW.DSP.transients(buf, st.n) : Array.from({ length: st.n }, (_, i) => i * buf.duration / st.n);
      const zones = times.map((t, i) => ({ assetId, root: st.key + i, loKey: st.key + i, hiKey: st.key + i, loVel: 0, hiVel: 127, tune: 0, gain: 1, pan: 0, loop: false, loopStart: 0, loopEnd: 0, offset: +t.toFixed(5), endTime: +(times[i + 1] ?? buf.duration).toFixed(5), oneShot: true, fixed: true }));
      const tr = ui.newInstrumentTrack(RW.normalizeDef({ kind: 'sampler', name: RW.assets.name(assetId) + ' slices', zones, amp: { a: 0.001, d: 0.1, s: 1, r: 0.04 }, gain: 0.9 }));
      if (st.region) {
        const spb = RW.spb(), bpb = RW.bpb(), len = Math.max(bpb, Math.ceil(buf.duration / spb / bpb) * bpb);
        const start = Math.floor(RW.state.playhead / bpb) * bpb;
        RW.commit(() => { const r = { id: RW.uid('r_'), name: 'Slices', start, length: len, clipLen: len, notes: zones.map(z => ({ p: z.root, t: +(z.offset / spb).toFixed(4), d: Math.max(0.0625, +((z.endTime - z.offset) / spb).toFixed(4)), v: 0.85 })) }; tr.regions.push(r); RW.state.editRegion = r.id; });
      }
      ui.showDock('editor');
    } }] });
};
ui.placeAudio = async (assetId, beat, trackId) => {
  let buf; try { buf = await RW.assets.getBuffer(assetId); } catch (e) { RW.toast(e.message, 'err'); return; }
  const len = buf.duration / RW.spb();
  RW.commit(() => {
    let tr = trackId ? RW.track(trackId) : null;
    if (!tr || tr.kind !== 'audio') { const sel = RW.track(RW.state.selTrack); tr = !trackId && sel && sel.kind === 'audio' && !sel.regions.some(r => r.start < beat + len && r.start + r.length > beat) ? sel : null; }
    if (!tr) { tr = RW.newTrack('audio', null, RW.assets.name(assetId).slice(0, 28)); RW.project.tracks.push(tr); }
    const r = { id: RW.uid('r_'), name: RW.assets.name(assetId), start: Math.max(0, beat), length: len, clipLen: len, asset: assetId, offset: 0, gain: 1 };
    tr.regions.push(r); RW.state.selRegions = new Set([r.id]); RW.state.selTrack = tr.id;
  });
};
// A drum kit with a pad for every General MIDI drum note the part uses.
ui.drumDefFor = (notes, kit = 'Studio Kit') => {
  const def = RW.makeDef('drums', kit);
  const have = new Set(def.pads.map(p => p.pitch));
  for (const p of [...new Set(notes.map(n => n.p))]) if (!have.has(p)) { const g = RW.GM_DRUMS[p] || ['Perc ' + p, 37]; def.pads.push({ pitch: p, name: g[0], sound: g[1], gain: 1, tune: 0, pan: 0, choke: [42, 44, 46].includes(p) ? 1 : 0 }); have.add(p); }
  return def;
};
ui.importMidi = async file => {
  let data; try { data = RW.DSP.readMidi(await file.arrayBuffer()); } catch (e) { RW.toast(e.message, 'err'); return; }
  if (!data.tracks.length) { RW.toast('That MIDI file has no notes', 'err'); return; }
  const set = await RW.iset.ready(), P = RW.project;
  const base0 = file.name.replace(/\.(mid|midi)$/i, '').slice(0, 26);
  // One-track MIDI files give all their parts the same name. It says nothing about the sound, so those parts are named after their instrument.
  const shared = t => !!t.label && data.tracks.filter(x => x.label === t.label).length > 1, used = {};
  data.tracks.forEach(t => { t.label = (t.name || '').trim(); });
  for (const t of data.tracks.filter(shared)) t.byInst = true;
  data.tracks.forEach((t, i) => { if (t.byInst) { t.label = ''; return; } if (!t.name || /^track ?\d*$/i.test(t.name.trim())) t.name = data.tracks.length > 1 ? base0 + ' ' + (i + 1) : base0; });
  const empty = !P.tracks.some(t => t.regions.length);
  RW.commit(() => {
    if (empty) { P.bpm = RW.clamp(Math.round(data.bpm), 20, 300); P.sig = data.sig; }
    const bpb = RW.bpb(), base = empty ? 0 : Math.floor(RW.state.playhead / bpb) * bpb;
    let first = null;
    for (const t of data.tracks) {
      const drums = t.channel === 9;
      let def;
      if (drums) def = RW.iset.drumDef(t.notes, t.program) || ui.drumDefFor(t.notes);
      else def = RW.iset.defFor({ program: t.program, bank: t.bank, hasProgram: t.hasProgram, name: t.label });
      if (t.byInst) { const n = drums ? 'Drums' : def.name; used[n] = (used[n] || 0) + 1; t.name = used[n] > 1 ? n + ' ' + used[n] : n; }
      const tr = RW.newTrack(drums ? 'drums' : 'inst', def, t.name.slice(0, 32));
      const end = Math.max(...t.notes.map(n => n.t + n.d));
      const len = Math.max(bpb, Math.ceil(end / bpb) * bpb);
      tr.regions.push({ id: RW.uid('r_'), name: t.name.slice(0, 32), start: base, length: len, clipLen: len, notes: t.notes });
      P.tracks.push(tr);
      first = first || tr;
    }
    if (first) RW.state.selTrack = first.id;
  });
  RW.toast(`Imported ${data.tracks.length} track${data.tracks.length > 1 ? 's' : ''} from ${file.name}${set ? `, played by “${RW.iset.name()}”` : ''}`);
};
ui.importFiles = async (files, opts = {}) => {
  let beat = opts.beat ?? RW.state.playhead, placed = 0;
  // An SFZ instrument arrives as its .sfz file plus samples (often a whole folder): load it as one instrument.
  if (RW.SFZ.hasSfz(files)) { await RW.SFZ.open(files, { library: opts.library }); return; }
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      if (/\.(mid|midi)$/.test(n)) await ui.importMidi(f);
      else if (/\.zip$/.test(n)) await RW.importZip(f, { library: opts.library });
      else if (/\.sf[23]$/.test(n)) { RW.toast('Reading ' + f.name + '…'); const id = await RW.assets.addFile(f); const had = RW.iset.id; await RW.iset.added(id); if (!opts.library) ui.sf2PresetDialog(id, null); else if (RW.iset.id === had) RW.toast('Added ' + f.name); }
      else if (RW.assets.kindOf(f.name) === 'audio') {
        const id = await RW.assets.addFile(f);
        if (!opts.library) { await ui.placeAudio(id, beat, placed === 0 ? opts.trackId : null); placed++; }
        else RW.toast('Added ' + f.name);
      } else RW.toast(f.name + ' is not a file oneBand can open', 'err');
    } catch (e) { RW.toast(e.message || String(e), 'err'); }
  }
};
ui.flatNotes = tr => {
  const out = [];
  for (const r of tr.regions) {
    if (!r.notes || r.mute) continue;
    for (let k = 0; k * r.clipLen < r.length - 1e-9; k++) for (const n of r.notes) {
      if (n.t >= r.clipLen || n.mute) continue;
      const t = r.start + k * r.clipLen + n.t; if (t >= r.start + r.length) continue;
      out.push({ p: n.p, t, d: Math.min(n.d, r.start + r.length - t), v: n.v ?? 0.8 });
    }
  }
  return out;
};
const renderBusy = async (label, fn) => {
  const box = h('div', { class: 'busy-cover', role: 'status' }, h('div', { class: 'spinner' }), h('span', null, label));
  document.body.append(box);
  await new Promise(r => setTimeout(r, 30));
  try { return await fn(); } catch (e) { console.error(e); RW.toast('Export failed: ' + (e.message || e), 'err'); } finally { box.remove(); }
};
ui.exportDialog = () => {
  const P = RW.project, st = { bits: 16, range: 'song' };
  const end = RW.songEnd(P);
  RW.dialog({ title: 'Export mixdown', body: h('div', { class: 'form-grid' },
    h('label', null, 'Format'), RW.select([{ label: 'WAV 16-bit', value: 16 }, { label: 'WAV 24-bit', value: 24 }, { label: 'WAV 32-bit float', value: 32 }], 16, v => { st.bits = +v; }),
    h('label', null, 'Range'), RW.select([{ label: `Whole song (${RW.fmtClock(end * RW.spb())})`, value: 'song' }, { label: `Loop region (bars ${P.loop.start / RW.bpb() + 1}–${P.loop.end / RW.bpb()})`, value: 'loop' }], 'song', v => { st.range = v; })),
    actions: [{ label: 'Cancel' }, { label: 'Export WAV', primary: true, action: () => ui.exportMix(st.bits, st.range) }] });
};
ui.exportMix = (bits = 16, range = 'song') => renderBusy('Rendering your mix…', async () => {
  const P = RW.project;
  if (!RW.songEnd(P)) { RW.toast('There is nothing to export yet', 'err'); return; }
  const opts = range === 'loop' ? { from: P.loop.start, to: P.loop.end, tail: 0.01 } : {};
  const buf = await RW.render(P, opts);
  await RW.saveFile(RW.safeName(P.name) + '.wav', new Blob([RW.encodeWav(buf, bits)], { type: 'audio/wav' }));
});
const stemProject = () => { const P = RW.clone(RW.project); P.masterFx = []; P.masterVol = 0.8; P.limiter = false; return P; };
ui.exportStem = tr => renderBusy('Rendering “' + tr.name + '”…', async () => {
  if (!tr.regions.length) { RW.toast('That track is empty', 'err'); return; }
  const buf = await RW.render(stemProject(), { only: [tr.id], to: RW.songEnd() });
  await RW.saveFile(RW.safeName(RW.project.name + ' - ' + tr.name) + '.wav', new Blob([RW.encodeWav(buf, 24)], { type: 'audio/wav' }));
});
ui.exportStems = () => renderBusy('Rendering stems…', async () => {
  const P = RW.project, files = [], to = RW.songEnd(P);
  if (!to) { RW.toast('There is nothing to export yet', 'err'); return; }
  const SP = stemProject();
  for (const tr of P.tracks) {
    if (!tr.regions.length) continue;
    const buf = await RW.render(SP, { only: [tr.id], to });
    files.push({ name: RW.safeName(String(files.length + 1).padStart(2, '0') + ' ' + tr.name) + '.wav', data: new Uint8Array(RW.encodeWav(buf, 24)) });
  }
  await RW.saveFile(RW.safeName(P.name) + ' stems.zip', RW.zip(files));
});
ui.exportMidi = () => {
  const P = RW.project;
  const tracks = P.tracks.filter(t => t.kind !== 'audio').map(t => ({ name: t.name, drums: t.kind === 'drums', notes: ui.flatNotes(t) })).filter(t => t.notes.length);
  if (!tracks.length) { RW.toast('There are no notes to export', 'err'); return; }
  RW.saveFile(RW.safeName(P.name) + '.mid', new Blob([RW.DSP.writeMidi(P, tracks)], { type: 'audio/midi' }));
};
ui.bounceTrack = (tr, region) => renderBusy('Bouncing “' + tr.name + '” to audio…', async () => {
  const regs = region ? [region] : tr.regions;
  if (!regs.length) { RW.toast('That track is empty', 'err'); return; }
  const from = Math.min(...regs.map(r => r.start)), to = Math.max(...regs.map(r => r.start + r.length));
  const buf = await RW.render(stemProject(), { only: [tr.id], from, to, tail: 1.5 });
  const id = await RW.assets.addBuffer(tr.name + ' bounce.wav', buf);
  RW.commit(() => {
    const P = RW.project, at = RW.newTrack('audio', null, tr.name + ' (audio)');
    const len = buf.duration / RW.spb();
    at.regions.push({ id: RW.uid('r_'), name: tr.name, start: from, length: len, clipLen: len, asset: id, offset: 0, gain: 1 });
    P.tracks.splice(P.tracks.indexOf(tr) + 1, 0, at);
    if (region) region.mute = true; else tr.mute = true;
  });
  RW.toast('Bounced to a new audio track — the original is muted');
});
ui.exportInstrument = async def => {
  const enc = new TextEncoder(); const files = [{ name: 'instrument.json', data: enc.encode(JSON.stringify(def, null, 1)) }];
  const ids = RW.projectAssetIds({ tracks: [{ instrument: def, regions: [] }] }), index = {};
  for (const id of ids) { const raw = await RW.assets.getRaw(id), m = RW.assets.meta.get(id); if (!raw || !m) continue; const f = 'samples/' + id + '__' + RW.safeName(m.name); index[id] = { file: f, name: m.name, kind: m.kind }; files.push({ name: f, data: new Uint8Array(raw) }); }
  files.push({ name: 'samples.json', data: enc.encode(JSON.stringify(index)) });
  RW.saveFile(RW.safeName(def.name || 'instrument') + '.instrument.zip', RW.zip(files));
};
ui.importInstrument = async tr => {
  const fs = await RW.pickFiles('.zip', false); if (!fs.length) return;
  try {
    const entries = await RW.unzip(await fs[0].arrayBuffer()); const dec = new TextDecoder();
    const ie = entries.find(e => /instrument\.json$/.test(e.name)); if (!ie) throw new Error('That zip is not an exported oneBand instrument.');
    const idx = entries.find(e => /samples\.json$/.test(e.name)); const index = idx ? JSON.parse(dec.decode(idx.data)) : {};
    for (const id in index) { const e = entries.find(x => x.name.endsWith(index[id].file)); if (e && !RW.assets.meta.has(id)) await RW.assets.add(index[id].name, index[id].kind, e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength), id); }
    RW.instPanel.setDef(tr, RW.normalizeDef(JSON.parse(dec.decode(ie.data))));
  } catch (e) { RW.toast(e.message, 'err'); }
};
ui.settings = () => {
  const P = RW.project;
  const a4 = h('input', { class: 'field', type: 'number', min: 380, max: 480, step: 0.1, value: P.tuning.a4, id: 'set-a4' });
  const lat = h('input', { class: 'field', type: 'number', min: -500, max: 500, step: 1, value: RW.ls.get('latency', 20), id: 'set-lat' });
  const theme = RW.ls.get('theme', 'auto');
  const body = h('div', { class: 'form-grid' },
    h('label', { for: 'set-a4' }, 'Concert pitch (A4)'), h('div', { class: 'row' }, a4, h('span', { class: 'muted' }, 'Hz')),
    h('label', null, 'Tuning system'), RW.select([12, 17, 19, 22, 24, 31, 41, 53].map(n => ({ label: n === 12 ? '12-TET (standard)' : `${n}-EDO (microtonal)`, value: n })), P.tuning.edo, v => RW.commit(() => { P.tuning.edo = +v; }, 'inst')),
    h('label', null, 'Swing'), h('div', { class: 'row' }, RW.knob({ min: 0, max: 1, value: P.swing, def: 0, size: 30, fmt: v => Math.round(50 + v * 25) + '%', onStart: () => RW.begin(), onInput: v => { P.swing = v; RW.changed('meta', 'settings'); } }),
      RW.select([{ label: 'on 8th notes', value: 0.5 }, { label: 'on 16th notes', value: 0.25 }], P.swingGrid, v => RW.commit(() => { P.swingGrid = +v; }, 'meta'))),
    h('label', null, 'When oneBand opens'), (ds => RW.select([{ label: 'Last song you worked on', value: 'last' }, ...(ds ? [{ label: `Default song: ${ds.name}`, value: 'default' }] : [])], ds && ds.open ? 'default' : 'last',
      v => { if (ds) RW.ls.set('defaultSong', { ...ds, open: v === 'default' }); }, { title: ds ? '' : 'Choose a default song with the star in File › Your songs' }))(ui.defaultSong()),
    h('label', null, 'Instrument set'), h('div', { class: 'row' }, RW.iset.select(null, { class: 'dd wide' }), h('button', { class: 'btn small', type: 'button', onclick: () => RW.iset.dialog() }, 'Choose sounds')),
    h('label', null, 'Count-in before recording'), RW.toggle(P.countIn ? 'On' : 'Off', !!P.countIn, v => RW.commit(() => { P.countIn = v; }, 'meta')),
    h('label', { for: 'set-lat' }, 'Recording latency fix'), h('div', { class: 'row' }, lat, h('span', { class: 'muted' }, 'ms (raise if takes land late)')),
    h('label', null, 'Metronome volume'), h('input', { type: 'range', min: 0, max: 1.2, step: 0.01, value: RW.engine.click.gain.value, 'aria-label': 'Metronome volume', oninput: e => { RW.engine.click.gain.value = +e.target.value; RW.ls.set('metro', +e.target.value); } }),
    h('label', null, 'Theme'), RW.select([{ label: 'Match one', value: 'auto' }, { label: 'Dark', value: 'dark' }, { label: 'Light', value: 'light' }], theme, v => { RW.ls.set('theme', v); ui.applyTheme(); }),
    h('label', null, 'Master safety limiter'), RW.toggle(P.limiter !== false ? 'On' : 'Off', P.limiter !== false, v => RW.commit(() => { P.limiter = v; }, 'param')));
  RW.dialog({ title: 'Settings', body, actions: [{ label: 'Done', primary: true, action: () => {
    const v = +a4.value; if (v >= 380 && v <= 480 && v !== P.tuning.a4) RW.commit(() => { P.tuning.a4 = v; }, 'inst');
    RW.ls.set('latency', +lat.value || 0);
  } }] });
};
ui.applyTheme = () => { ONE.applySiteLook(); };
// Canvases read their colours when drawn, so redraw after the look or the app colour changes.
ui.repaint = () => { RW.clearColours(); if (!RW.arrange.scroll) return; RW.arrange.render(); ui.renderDock(); };
ui.shortcuts = () => {
  const rows = [['Space', 'Play / pause'], ['Home', 'Go to start'], ['R', 'Record'], ['L', 'Loop on/off'], ['K', 'Metronome'], ['S', 'Split at playhead'], ['Ctrl+D', 'Duplicate'], ['Ctrl+C / Ctrl+V', 'Copy / paste'], ['Delete', 'Delete selection'],
    ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'], ['+ / −', 'Zoom'], ['Ctrl+wheel', 'Zoom timeline or piano roll'], ['Piano roll: V B E', 'Select / draw / erase'], ['Piano roll: Q', 'Quantize'], ['Piano roll: G', 'Toggle glide on selected notes'],
    ['Piano roll: arrows', 'Move notes (Shift = octave / bar)'], ['Piano roll: Alt-drag', 'Copy notes'], ['Timeline: Alt-drag', 'Copy regions'], ['Computer keys', 'A W S E D F T G Y H U J K = notes, Z/X octave, C/V velocity']];
  RW.dialog({ title: 'Keyboard shortcuts', body: h('table', { class: 'kbd-table' }, h('tbody', null, ...rows.map(([k, v]) => h('tr', null, h('td', null, h('kbd', null, k)), h('td', null, v))))) });
};
// The ways to start a song, shared by the New song window and the File page. done() closes whichever is showing.
ui.newTiles = done => {
  const ds = ui.defaultSong();
  return [
    ds ? h('button', { class: 'tile', type: 'button', onclick: () => { done(); ui.copyOfDefault(); } }, RW.ic('star'), h('b', null, ds.name), h('span', null, 'A copy of your default song')) : null,
    h('button', { class: 'tile', type: 'button', onclick: async () => { done(); const def = await RW.iset.newDef(), P = RW.emptyProject(); RW.project = P; P.tracks.push(RW.newTrack('inst', def, def.kind === 'sf2' ? def.name : 'Piano')); RW.setProject(P); RW.saveProject(); } }, RW.ic('plus'), h('b', null, 'Blank song'), h('span', null, `One ${RW.iset.newLabel() ? '“' + RW.iset.newLabel() + '”' : 'piano'} track at 120 BPM`)),
    h('button', { class: 'tile', type: 'button', onclick: () => { done(); RW.setProject(RW.demoProject()); RW.saveProject(); RW.iset.forStarter(); } }, RW.ic('sparkle'), h('b', null, 'Demo song'), h('span', null, 'Drums, 808 slides, keys with automation and a gliding lead')),
    h('button', { class: 'tile', type: 'button', onclick: async () => { const fs = await RW.pickFiles('.mid,.midi,audio/midi', false); if (fs.length) { done(); ui.songFromMidi(fs[0]); } } }, RW.ic('midi'), h('b', null, 'From a MIDI file'), h('span', null, RW.iset.id ? `Played by “${RW.iset.name()}”` : 'Every part becomes an editable track')),
    h('button', { class: 'tile', type: 'button', onclick: () => { done(); RW.bandlab.open(); } }, RW.ic('wave'), h('b', null, 'From BandLab'), h('span', null, 'Rebuild a BandLab song from its downloaded tracks, MIDI and mixdown'))].filter(Boolean);
};
ui.newProject = () => {
  const body = h('div', { class: 'tiles' }, ...ui.newTiles(() => d.close()), h('button', { class: 'tile', type: 'button', onclick: () => { d.close(); RW.find.open(); } }, RW.ic('sparkle'), h('b', null, 'Find a song'), h('span', null, 'Search the web and copy it into the studio')));
  const d = RW.dialog({ title: 'New song', wide: true, body, actions: [{ label: 'Cancel' }] });
};
ui.projects = async () => {
  const list = await RW.listProjects();
  const box = h('div', { class: 'proj-list' });
  const fill = items => box.replaceChildren(...(items.length ? items : []).map(p => h('div', { class: 'proj-row' + (p.id === RW.project.id ? ' on' : '') },
    h('div', { class: 'pr-info' }, h('b', null, p.name), h('small', null, new Date(p.updated).toLocaleString())),
    (on => RW.btn('star', on ? 'Default song. Click to stop using it as the default' : 'Make default song', () => { ui.setDefaultSong(on ? null : p.id, p.name); fill(items); }, 'star' + (on ? ' on' : '')))((ui.defaultSong() || {}).id === p.id),
    p.id === RW.project.id ? h('span', { class: 'pill' }, 'Open') : h('button', { class: 'btn small', type: 'button', onclick: async () => { await RW.saveProject(); await RW.loadProjectById(p.id); d.close(); } }, 'Open'),
    RW.btn('trash', 'Delete song', async () => { if (p.id === RW.project.id) { RW.toast('You cannot delete the song that is open'); return; } if (await RW.confirm('Delete song?', `Delete “${p.name}” from this browser? This cannot be undone.`, 'Delete', true)) { await RW.idb.del('projects', p.id); RW.bus.emit('songs'); if ((ui.defaultSong() || {}).id === p.id) RW.ls.set('defaultSong', null); fill(await RW.listProjects()); } }))));
  fill(list);
  const d = RW.dialog({ title: 'Your songs', body: h('div', null, h('p', { class: 'muted-p' }, 'Songs save automatically in this browser. Export a song file to move it to another computer.'), box), actions: [{ label: 'New song', action: () => { ui.newProject(); } }, { label: 'Close', primary: true }] });
};

/* ---------- keyboard shortcuts ---------- */
document.addEventListener('keydown', e => {
  const t = e.target, tag = t.tagName;
  const field = (tag === 'INPUT' && !['range', 'checkbox', 'button', 'radio'].includes(t.type)) || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  if (field || document.querySelector('.modal-back, .menu, .scrim, .pop, .backstage:not([hidden])')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key, lk = k.length === 1 ? k.toLowerCase() : k;
  const s = RW.state;
  if (s.typing && !mod && !e.altKey) {
    const map = RW.live.keyMap();
    if (lk in map) { e.preventDefault(); if (!e.repeat) RW.live.on('k' + lk, (s.octave + 1) * 12 + map[lk], s.vel); return; }
    if (lk === 'z' || lk === 'x') { s.octave = RW.clamp(s.octave + (lk === 'x' ? 1 : -1), 0, 8); RW.toast('Octave C' + s.octave); ui.panelRender('keys'); return; }
    if (lk === 'c' || lk === 'v') { s.vel = RW.clamp(s.vel + (lk === 'v' ? 0.1 : -0.1), 0.1, 1); RW.toast('Velocity ' + Math.round(s.vel * 127)); return; }
  }
  if (k === ' ') { e.preventDefault(); ui.togglePlay(); return; }
  if (mod && lk === 'z') { e.preventDefault(); if (e.shiftKey) RW.history.doRedo(); else RW.history.doUndo(); return; }
  if (mod && lk === 'y') { e.preventDefault(); RW.history.doRedo(); return; }
  if (mod && lk === 's') { e.preventDefault(); RW.saveProject(); RW.toast('Saved in this browser'); return; }
  if (s.focus === 'editor' && s.dockOpen && s.dock === 'editor' && RW.editor.key(e)) { e.preventDefault(); return; }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); RW.arrange.deleteSelected(); return; }
  if (mod && lk === 'c') { RW.arrange.copy(); return; }
  if (mod && lk === 'x') { if (RW.arrange.copy()) RW.arrange.deleteSelected(); return; }
  if (mod && lk === 'v') { e.preventDefault(); RW.arrange.paste(); return; }
  if (mod && lk === 'd') { e.preventDefault(); RW.arrange.duplicate(); return; }
  if (mod && lk === 'a') { e.preventDefault(); s.selRegions = new Set(RW.project.tracks.flatMap(tr => tr.regions.map(r => r.id))); RW.arrange.syncSel(); return; }
  if (mod || e.altKey) return;
  if (k === 'Home' || k === 'Enter') { ui.seek(0); return; }
  if (lk === 'r') ui.toggleRecord();
  else if (lk === 'l') ui.toggleLoop();
  else if (lk === 'k') RW.commit(() => { RW.project.metronome = !RW.project.metronome; }, 'meta');
  else if (lk === 's') RW.arrange.splitAtPlayhead();
  else if (k === '+' || k === '=') RW.arrange.setZoom(s.zoom * 1.3);
  else if (k === '-' || k === '_') RW.arrange.setZoom(s.zoom / 1.3);
  else if (lk === 'm') { const tr = RW.track(s.selTrack); if (tr) RW.commit(() => { tr.mute = !tr.mute; }, 'tracks'); }
});
document.addEventListener('keyup', e => { const lk = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (RW.live.held.has('k' + lk)) RW.live.off('k' + lk); });
window.addEventListener('blur', () => RW.live.allOff());

/* ---------- reactions to project changes ---------- */
let arrangeQueued = false;
const arrangeSoon = () => { if (arrangeQueued) return; arrangeQueued = true; requestAnimationFrame(() => { arrangeQueued = false; RW.arrange.render(); }); };
RW.bus.on('project', (scope, from) => {
  RW.engine.sync(RW.project);
  const dock = RW.state.dockOpen ? RW.state.dock : null;
  if (scope === 'all') { RW.editor.sel.clear(); RW.ensureSelection(); }
  if (scope === 'notes') { if (RW.state.editRegion) RW.arrange.redrawRegion(RW.state.editRegion); }
  else if (scope === 'param') { if (from !== 'arrange') arrangeSoon(); }
  else if (!((scope === 'inst' && from === 'inst') || (scope === 'fx' && from === 'fx'))) arrangeSoon();
  if (dock === 'editor' && from !== 'editor' && ['all', 'regions', 'notes', 'tracks', 'meta'].includes(scope)) RW.editor.render();
  if (dock === 'mixer' && from !== 'mixer' && scope !== 'notes') RW.mixer.render();
  if (dock === 'instrument' && from !== 'inst' && ['all', 'inst', 'tracks'].includes(scope)) RW.instPanel.render();
  if (dock === 'fx' && from !== 'fx' && ['all', 'fx', 'tracks'].includes(scope)) RW.fxPanel.render();
  if (dock === 'sounds' && ['all', 'tracks'].includes(scope)) RW.soundsPanel.render();
  if (dock === 'keys' && ['all', 'meta', 'tracks'].includes(scope)) RW.kbdPanel.render();
  if (scope === 'auto' || scope === 'fx') RW.engine.refreshAutomation();
  ui.updateTopbar();
});
RW.bus.on('select', from => {
  RW.arrange.syncSel();
  const dock = RW.state.dockOpen ? RW.state.dock : null;
  if (dock === 'editor') RW.editor.onSelect();
  if (dock === 'instrument') RW.instPanel.render();
  if (dock === 'fx') { RW.state.fxTarget = null; RW.fxPanel.render(); }
  if (dock === 'keys') RW.kbdPanel.render();
  if (dock === 'mixer' && from !== 'mixer') RW.mixer.render();
});
RW.bus.on('assets', () => { ui.panelRender('sounds'); ui.panelRender('instrument'); });
RW.bus.on('iset', () => { ui.panelRender('sounds'); ui.panelRender('instrument'); });
RW.bus.on('library', () => { ui.panelRender('sounds'); ui.panelRender('instrument'); });
RW.bus.on('typing', () => { ui.updateTopbar(); ui.panelRender('keys'); if (RW.state.typing) RW.toast('Computer keys play notes: A W S E D F T G Y H U J K · Z/X change octave'); });
RW.bus.on('inst-error', msg => RW.toast(msg, 'err'));
RW.bus.on('dirty', () => { if (ui.tb) { ui.tb.saved.textContent = 'Saving…'; ui.tb.saved.classList.add('busy'); } });
RW.bus.on('saved', () => {
  if (ui.tb) { ui.tb.saved.textContent = 'Saved'; ui.tb.saved.classList.remove('busy'); }
  const ds = ui.defaultSong(); if (ds && ds.id === RW.project.id && ds.name !== RW.project.name) RW.ls.set('defaultSong', { ...ds, name: RW.project.name }); // renamed
});
RW.bus.on('zoom', () => saveUi());

/* ---------- animation frame ---------- */
let lastPos = -1;
const frame = () => {
  const e = RW.engine;
  if (e && RW.project) {
    const pos = e.playing ? Math.max(0, e.position) : RW.state.playhead;
    if (e.playing) { RW.arrange.positionPlayhead(pos); RW.arrange.follow(pos); }
    if (pos !== lastPos && ui.tb) {
      lastPos = pos;
      const P = RW.project, bpb = RW.bpb(P);
      const bar = Math.floor(pos / bpb + 1e-9), inBar = pos - bar * bpb, beat = Math.floor(inBar + 1e-9), six = Math.floor((inBar - beat) * 4 + 1e-9);
      ui.tb.pos.textContent = `${bar + 1}.${beat + 1}.${six + 1}`;
      ui.tb.clock.textContent = RW.fmtClock(pos * RW.spb(P));
    }
    if (RW.state.dockOpen) {
      if (RW.state.dock === 'mixer') RW.mixer.frame();
      if (RW.state.dock === 'editor') RW.editor.frame();
    }
  }
  requestAnimationFrame(frame);
};

/* ---------- boot ---------- */
ui.boot = async () => {
  const app = document.getElementById('app');
  ui.applyThemeEarly();
  RW.initDownloads();
  await RW.assets.init();
  await RW.library.init();
  RW.iset.init();
  RW.engine = new RW.Engine(RW.audioCtx());
  RW.engine.click.gain.value = RW.ls.get('metro', 0.6);
  RW.project = RW.emptyProject();
  const arrange = h('main', { class: 'arrange', id: 'arrange' });
  app.replaceChildren(...ui.buildTopbar(), arrange, ui.buildDock());
  RW.arrange.mount(arrange);
  let ok = false;
  const ds = ui.defaultSong(), cur = ds && ds.open && !visit.seen ? ds.id : RW.ls.get('current');
  visit.mark();
  if (cur) { try { ok = await RW.loadProjectById(cur); } catch (e) { console.warn(e); } }
  if (!ok) { const list = await RW.listProjects(); if (list.length) ok = await RW.loadProjectById(list[0].id); }
  if (!ok) { RW.setProject(RW.demoProject()); RW.saveProject(); }
  await RW.iset.builtInStarter();
  await RW.iset.forStarter();
  ui.renderDock();
  if (!RW.state.editRegion) { const f = RW.project.tracks.find(t => t.kind !== 'audio' && t.regions.length); if (f) { RW.state.editRegion = f.regions[0].id; RW.state.selTrack = f.id; ui.renderDock(); } }
  const unlock = () => { RW.audioCtx().resume(); };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
  window.addEventListener('beforeunload', () => { RW.saveProject(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) RW.saveProject(); });
  requestAnimationFrame(frame);
};
ui.applyThemeEarly = () => {
  const follow = ONE.applySiteLook;
  ONE.applySiteLook = () => { follow(); const m = RW.ls.get('theme', 'auto'); if (m !== 'auto') document.documentElement.dataset.theme = m; };
  ONE.applySiteLook();
};
})();
