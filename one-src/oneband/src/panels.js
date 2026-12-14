/* oneBand — dock panels: mixer, instrument, effects, sounds, keyboard */
(() => {
'use strict';
const RW = window.RW;
const h = RW.h;
const selTrack = () => RW.track(RW.state.selTrack);

/* ===================== Fader ===================== */
RW.fader = (o) => {
  let v = o.value;
  const thumb = h('div', { class: 'fd-thumb' });
  const fill = h('div', { class: 'fd-fill' });
  const el = h('div', { class: 'fader', tabindex: 0, role: 'slider', 'aria-label': o.label, 'aria-valuemin': 0, 'aria-valuemax': 1, 'aria-orientation': 'vertical' }, h('div', { class: 'fd-track' }, fill), thumb);
  const draw = () => { const p = RW.clamp(v, 0, 1) * 100; thumb.style.bottom = `calc(${p}% - 8px)`; fill.style.height = p + '%'; el.setAttribute('aria-valuenow', v.toFixed(3)); el.setAttribute('aria-valuetext', RW.fmtDb(RW.faderToGain(v)) + ' dB'); };
  const setV = nv => { v = RW.clamp(nv, 0, 1); draw(); o.onInput(v); };
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); el.focus(); RW.begin();
    const r = el.getBoundingClientRect();
    const onThumb = e.target === thumb;
    const y0 = e.clientY, v0 = v;
    if (!onThumb) setV(1 - (e.clientY - r.top - 8) / (r.height - 16));
    const mv = ev => { if (onThumb) setV(v0 + (y0 - ev.clientY) / (r.height - 16) * (ev.shiftKey ? 0.25 : 1)); else setV(1 - (ev.clientY - r.top - 8) / (r.height - 16)); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); o.onChange && o.onChange(v); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  el.addEventListener('dblclick', () => { RW.begin(); setV(0.8); });
  el.addEventListener('keydown', e => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); RW.begin(); setV(v + d * (e.shiftKey ? 0.05 : 0.01)); });
  el.addEventListener('wheel', e => { e.preventDefault(); RW.begin(); setV(v + (e.deltaY < 0 ? 0.01 : -0.01)); }, { passive: false });
  el.set = nv => { v = nv; draw(); };
  draw();
  return el;
};

/* ===================== Mixer ===================== */
const M = RW.mixer = { peaks: new Map() };
M.mount = el => { M.el = el; M.render(); };
M.render = () => {
  if (!M.el) return;
  const P = RW.project;
  M.meters = [];
  const strips = h('div', { class: 'mx-strips' });
  for (const tr of P.tracks) strips.append(M.strip(tr));
  strips.append(M.masterStrip());
  M.spec = h('canvas', { class: 'mx-spec', 'aria-label': 'Spectrum analyzer of the master output' });
  M.scope = h('canvas', { class: 'mx-scope', 'aria-label': 'Oscilloscope of the master output' });
  const viz = h('div', { class: 'mx-viz' }, h('div', { class: 'mx-viz-head' }, 'Master spectrum'), M.spec, h('div', { class: 'mx-viz-head' }, 'Waveform'), M.scope);
  M.el.replaceChildren(h('div', { class: 'mixer' }, strips, viz));
};
M.strip = tr => {
  const sel = RW.state.selTrack === tr.id;
  const meter = h('canvas', { class: 'mx-meter' });
  M.meters.push({ id: tr.id, cv: meter });
  const db = h('div', { class: 'mx-db' }, RW.fmtDb(tr.volume));
  const fader = RW.fader({ label: tr.name + ' volume', value: RW.gainToFader(tr.volume), onInput: v => { tr.volume = RW.faderToGain(v); db.textContent = RW.fmtDb(tr.volume); RW.changed('param', 'mixer'); } });
  const pan = RW.knob({ min: -1, max: 1, value: tr.pan, def: 0, bipolar: true, size: 30, label: 'Pan', fmt: v => Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100), onStart: () => RW.begin(), onInput: v => { tr.pan = v; RW.changed('param', 'mixer'); } });
  const tb = (label, key, title) => h('button', { class: 'tb ' + key + (tr[key] ? ' on' : ''), type: 'button', title, 'aria-pressed': tr[key] ? 'true' : 'false', onclick: () => RW.commit(() => { tr[key] = !tr[key]; }, 'tracks') }, label);
  const fxList = h('div', { class: 'mx-fx' }, ...(tr.fx || []).map(f => h('button', { class: 'mx-fxb' + (f.on ? '' : ' off'), type: 'button', onclick: () => { RW.state.selTrack = tr.id; RW.state.fxTarget = tr.id; RW.ui.showDock('fx'); } }, RW.FX_TYPES[f.type] ? RW.FX_TYPES[f.type].name : f.type)),
    h('button', { class: 'mx-fxb add', type: 'button', onclick: () => { RW.state.selTrack = tr.id; RW.state.fxTarget = tr.id; RW.ui.showDock('fx'); } }, '+ Effect'));
  return h('div', { class: 'mx-strip' + (sel ? ' sel' : ''), style: { '--c': tr.color }, onpointerdown: () => { if (RW.state.selTrack !== tr.id) { RW.state.selTrack = tr.id; RW.bus.emit('select', 'mixer'); M.el.querySelectorAll('.mx-strip').forEach(s => s.classList.toggle('sel', s === M.el.querySelector(`.mx-strip[data-id="${tr.id}"]`))); } }, dataset: { id: tr.id } },
    h('div', { class: 'mx-name', title: tr.name }, tr.name), fxList, pan,
    h('div', { class: 'mx-fd' }, meter, fader), db,
    h('div', { class: 'mx-btns' }, tb('M', 'mute', 'Mute'), tb('S', 'solo', 'Solo')));
};
M.masterStrip = () => {
  const P = RW.project;
  const meter = h('canvas', { class: 'mx-meter' });
  M.meters.push({ id: 'master', cv: meter });
  const db = h('div', { class: 'mx-db' }, RW.fmtDb(RW.faderToGain(P.masterVol)));
  const fader = RW.fader({ label: 'Master volume', value: P.masterVol, onInput: v => { P.masterVol = v; db.textContent = RW.fmtDb(RW.faderToGain(v)); RW.changed('param', 'mixer'); } });
  return h('div', { class: 'mx-strip master' },
    h('div', { class: 'mx-name' }, 'Master'),
    h('div', { class: 'mx-fx' }, ...P.masterFx.map(f => h('button', { class: 'mx-fxb' + (f.on ? '' : ' off'), type: 'button', onclick: () => { RW.state.fxTarget = 'master'; RW.ui.showDock('fx'); } }, RW.FX_TYPES[f.type].name)),
      h('button', { class: 'mx-fxb add', type: 'button', onclick: () => { RW.state.fxTarget = 'master'; RW.ui.showDock('fx'); } }, '+ Effect')),
    RW.toggle('Limiter', P.limiter !== false, v => RW.commit(() => { P.limiter = v; }, 'param'), 'Safety limiter on the master output'),
    h('div', { class: 'mx-fd' }, meter, fader), db);
};
M.frame = () => {
  if (!M.el || !M.meters || !M.el.isConnected) return;
  const eng = RW.engine;
  const C = { a: RW.css('--good'), b: RW.css('--warn'), c: RW.css('--rec'), bg: RW.css('--meter-bg') };
  for (const m of M.meters) {
    const an = m.id === 'master' ? eng.meterL : (eng.tracks.get(m.id) || {}).meter;
    let pk = eng.peak(an);
    const prev = M.peaks.get(m.id) || 0;
    pk = Math.max(pk, prev * 0.9);
    M.peaks.set(m.id, pk);
    const cv = m.cv, w = cv.clientWidth, hh = cv.clientHeight; if (!w) continue;
    if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
    const g = cv.getContext('2d');
    g.fillStyle = C.bg; g.fillRect(0, 0, w, hh);
    const db = RW.gainToDb(pk), frac = RW.clamp((db + 60) / 66, 0, 1);
    const y = hh * (1 - frac);
    const grad = g.createLinearGradient(0, hh, 0, 0); grad.addColorStop(0, C.a); grad.addColorStop(0.8, C.a); grad.addColorStop(0.9, C.b); grad.addColorStop(1, C.c);
    g.fillStyle = grad; g.fillRect(0, y, w, hh - y);
  }
  // spectrum
  const sp = M.spec; if (!sp || !eng.analyser) return;
  const w = sp.clientWidth, hh = sp.clientHeight; if (!w) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (sp.width !== w * dpr) { sp.width = w * dpr; sp.height = hh * dpr; }
  const g = sp.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = eng.analyser.frequencyBinCount;
  const data = M._fd && M._fd.length === n ? M._fd : (M._fd = new Float32Array(n));
  eng.analyser.getFloatFrequencyData(data);
  g.clearRect(0, 0, w, hh);
  g.strokeStyle = RW.css('--line'); g.lineWidth = 1; g.font = '10px "Roboto Mono", monospace'; g.fillStyle = RW.css('--faint');
  const sr = eng.ctx.sampleRate, fx = f => Math.log(f / 20) / Math.log(20000 / 20) * w;
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { const x = fx(f); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, hh); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x + 3, hh - 4); }
  g.beginPath();
  for (let x = 0; x < w; x++) {
    const f = 20 * Math.pow(1000, x / w); const i = Math.min(n - 1, Math.round(f / (sr / 2) * n));
    const v = RW.clamp((data[i] + 100) / 90, 0, 1); const y = hh - v * (hh - 14);
    x ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.strokeStyle = RW.css('--accent'); g.lineWidth = 1.5; g.stroke();
  g.lineTo(w, hh); g.lineTo(0, hh); g.globalAlpha = 0.15; g.fillStyle = RW.css('--accent'); g.fill(); g.globalAlpha = 1;
  // scope
  const sc = M.scope, sw = sc.clientWidth, sh = sc.clientHeight; if (!sw) return;
  if (sc.width !== sw * dpr) { sc.width = sw * dpr; sc.height = sh * dpr; }
  const s = sc.getContext('2d'); s.setTransform(dpr, 0, 0, dpr, 0, 0); s.clearRect(0, 0, sw, sh);
  const td = M._td && M._td.length === eng.analyser.fftSize ? M._td : (M._td = new Float32Array(eng.analyser.fftSize));
  eng.analyser.getFloatTimeDomainData(td);
  let start = 0; for (let i = 1; i < td.length / 2; i++) if (td[i - 1] < 0 && td[i] >= 0) { start = i; break; }
  s.beginPath();
  for (let x = 0; x < sw; x++) { const v = td[start + Math.floor(x / sw * 1024)] || 0; const y = sh / 2 - v * (sh / 2 - 2); x ? s.lineTo(x, y) : s.moveTo(x, y); }
  s.strokeStyle = RW.css('--good'); s.lineWidth = 1.2; s.stroke();
};

/* ===================== Instrument panel ===================== */
const I = RW.instPanel = {};
I.mount = el => { I.el = el; I.render(); };
I.render = () => {
  if (!I.el) return;
  const tr = selTrack();
  if (!tr) { I.el.replaceChildren(h('div', { class: 'empty-state' }, h('div', { class: 'es-title' }, 'No track selected'), h('p', null, 'Add a track to choose an instrument.'))); return; }
  if (tr.kind === 'audio') {
    I.el.replaceChildren(h('div', { class: 'empty-state' }, h('div', { class: 'es-title' }, `“${tr.name}” is an audio track`),
      h('p', null, 'Audio tracks play recordings and imported sound files. To turn a sound into a playable instrument, open it in the Sounds tab and choose Make instrument.'),
      h('button', { class: 'btn', type: 'button', onclick: () => RW.ui.showDock('sounds') }, 'Open Sounds')));
    return;
  }
  tr.instrument = RW.normalizeDef(tr.instrument);
  const d = tr.instrument;
  // Keep the lists where they were: choosing a sound re-renders the whole panel.
  const at = ['.inst-browser', '.ib-set', '.inst-edit'].map(s => { const e = I.el.querySelector(s); return [s, e ? e.scrollTop : 0]; });
  const typing = document.activeElement && document.activeElement.classList.contains('ib-q') ? document.activeElement.selectionStart : -1;
  I.el.replaceChildren(h('div', { class: 'inst' }, I.browser(tr), h('div', { class: 'inst-edit' }, I.header(tr, d), I.modules(tr, d))));
  for (const [s, y] of at) { const e = I.el.querySelector(s); if (e && y && (s !== '.inst-edit' || I.lastTrack === tr.id)) e.scrollTop = y; }
  I.lastTrack = tr.id;
  if (typing >= 0) { const q = I.el.querySelector('.ib-q'); if (q) { q.focus(); q.setSelectionRange(typing, typing); } }
};
I.setDef = (tr, def) => {
  RW.commit(() => {
    tr.instrument = def;
    const isDrum = def.kind === 'drums';
    if (isDrum && tr.kind !== 'drums') tr.kind = 'drums';
    if (!isDrum && tr.kind === 'drums') tr.kind = 'inst';
  }, 'inst');
  RW.ui.previewChord(tr);
};
I.browser = tr => {
  const d = tr.instrument;
  // sound: makes the instrument to preview (rows that open a list have none)
  const item = (label, active, onclick, sub, sound) => {
    const b = h('button', { class: 'ib-item' + (active ? ' on' : ''), type: 'button', onclick }, h('span', null, label), sub ? h('small', null, sub) : null);
    return sound ? h('div', { class: 'ib-row' }, b, RW.previewButton(label, sound)) : b;
  };
  const sec = (title, ...kids) => h('div', { class: 'ib-sec' }, h('div', { class: 'ib-head' }, title), ...kids);
  const sfs = RW.assets.list('sf2');
  return h('div', { class: 'inst-browser' },
    RW.iset.section(tr, item),
    sec('Synths', ...Object.keys(RW.SYNTH_PRESETS).map(n => item(n, d.kind === 'synth' && d.name === n, () => I.setDef(tr, RW.makeDef('synth', n)), null, () => RW.makeDef('synth', n)))),
    sec('Sampled', ...Object.keys(RW.BUILTIN_PRESETS).map(n => item(n, d.kind === 'builtin' && d.name === n, () => I.setDef(tr, RW.makeDef('builtin', n)), null, () => RW.makeDef('builtin', n)))),
    sec('Drum kits', ...Object.keys(RW.DRUM_KITS).map(n => item(n, d.kind === 'drums' && d.name === n, () => I.setDef(tr, RW.makeDef('drums', n)), null, () => RW.makeDef('drums', n)))),
    sec('SoundFonts', ...sfs.map(m => item(m.name.replace(/\.sf[23]$/i, ''), d.kind === 'sf2' && d.assetId === m.id, () => RW.ui.sf2PresetDialog(m.id, tr), RW.fmtSize(m.size))),
      h('button', { class: 'btn small ib-add', type: 'button', onclick: () => RW.ui.loadSF2(tr) }, RW.ic('upload'), 'Load .sf2 / .sf3 SoundFont')),
    sec('Your instruments', ...RW.library.items.map(it => item(it.name, false, () => I.setDef(tr, RW.normalizeDef(RW.clone(it.def))), it.def.kind, () => RW.normalizeDef(RW.clone(it.def))))),
    sec('Build your own',
      h('button', { class: 'btn small ib-add', type: 'button', title: 'A folder or .zip with an .sfz file and its samples', onclick: () => RW.SFZ.dialog(tr) }, RW.ic('folder'), 'SFZ instrument'),
      h('button', { class: 'btn small ib-add', type: 'button', onclick: () => RW.ui.buildSamplerFromFiles(tr) }, RW.ic('upload'), 'Sampler from audio files'),
      h('button', { class: 'btn small ib-add', type: 'button', onclick: () => I.setDef(tr, RW.normalizeDef({ kind: 'synth', name: 'Init Synth' })) }, RW.ic('plus'), 'Blank synth')));
};
I.header = (tr, d) => h('div', { class: 'inst-head', style: { '--c': tr.color } },
  h('div', { class: 'ih-title' }, h('span', { class: 'ih-kind' }, { synth: 'Synth', builtin: 'Sampled', sf2: 'SoundFont', sampler: 'Sampler', drums: 'Drum kit' }[d.kind] || d.kind),
    h('input', { class: 'ih-name', value: d.name || '', 'aria-label': 'Instrument name', onchange: e => RW.commit(() => { d.name = e.target.value; }, 'tracks') })),
  h('div', { class: 'ih-actions' },
    h('button', { class: 'btn small', type: 'button', onclick: () => RW.ui.previewChord(tr) }, RW.ic('speaker'), 'Preview'),
    h('button', { class: 'btn small', type: 'button', onclick: async () => { const n = await RW.ask('Save to your instruments', 'Name', d.name || 'My instrument'); if (n) { await RW.library.save(n, d); RW.toast('Saved “' + n + '” to Your instruments'); I.render(); } } }, RW.ic('save'), 'Save'),
    h('button', { class: 'btn small', type: 'button', onclick: () => RW.ui.exportInstrument(d) }, RW.ic('download'), 'Export'),
    h('button', { class: 'btn small', type: 'button', onclick: () => RW.ui.importInstrument(tr) }, RW.ic('upload'), 'Import')));
// knob bound to obj[key]
const K = (obj, key, label, min, max, o = {}) => RW.knob(Object.assign({ label, min, max, value: obj[key] ?? o.def ?? min, def: o.def ?? obj[key], size: 34,
  onStart: () => RW.begin(), onInput: v => { obj[key] = v; RW.changed('inst', 'inst'); } }, o));
const S = (obj, key, opts, label, after) => h('label', { class: 'mod-sel' }, h('span', null, label), RW.select(opts, obj[key], v => { RW.begin(); obj[key] = isNaN(+v) || v === '' ? v : +v; RW.changed('inst', 'inst'); after && after(); }, { 'aria-label': label }));
const mod = (title, ...kids) => h('section', { class: 'mod' }, h('h3', null, title), h('div', { class: 'mod-body' }, ...kids));
const fmtS = v => v >= 1 ? v.toFixed(2) + ' s' : Math.round(v * 1000) + ' ms';
I.modules = (tr, d) => {
  const wrap = h('div', { class: 'mods' });
  const rerender = () => I.render();
  // voice / glide
  const voice = mod('Play & glide',
    K(d, 'gain', 'Volume', 0, 1.5, { def: 0.8, fmt: v => RW.fmtDb(v) + ' dB' }),
    d.kind !== 'drums' ? K(d, 'transpose', 'Transpose', -24, 24, { step: 1, def: 0, bipolar: true, fmt: v => (v > 0 ? '+' : '') + v + ' st' }) : null,
    d.kind !== 'drums' ? K(d, 'fine', 'Fine', -100, 100, { step: 1, def: 0, bipolar: true, fmt: v => Math.round(v) + '¢' }) : null,
    K(d, 'velSens', 'Velocity', 0, 1, { def: 0.6, fmt: v => Math.round(v * 100) + '%' }),
    d.kind !== 'drums' ? h('label', { class: 'mod-sel' }, h('span', null, 'Voices'), RW.select([{ label: 'Poly', value: 'poly' }, { label: 'Mono', value: 'mono' }], d.mono ? 'mono' : 'poly', v => { RW.begin(); d.mono = v === 'mono'; RW.changed('inst', 'inst'); rerender(); }, { 'aria-label': 'Voices' })) : null,
    d.kind !== 'drums' ? S(d, 'glideMode', [{ label: 'Off', value: 'off' }, { label: 'Always', value: 'always' }, { label: 'Legato only', value: 'legato' }], 'Glide') : null,
    d.kind !== 'drums' ? K(d, 'glide', 'Glide time', 0, 2, { def: 0.08, curve: 'lin', fmt: fmtS }) : null,
    d.kind !== 'drums' && !d.mono ? K(d, 'poly', 'Max voices', 1, 64, { step: 1, def: 32, fmt: v => String(v) }) : null);
  voice.append(h('p', { class: 'mod-note' }, d.kind === 'drums' ? 'Each pad is a one-shot.' : 'Glide (portamento) slides pitch between notes. Mark single notes as slides in the piano roll with the Glide button.'));
  wrap.append(voice);
  if (d.kind === 'synth') wrap.append(...I.synthMods(d, rerender));
  if (d.kind === 'sf2') wrap.append(I.sf2Mod(tr, d));
  if (d.kind === 'sampler' && d.sfz) wrap.append(mod('SFZ instrument',
    RW.toggle('Use SFZ envelopes', d.useFileEnv === true, v => { RW.begin(); d.useFileEnv = v; RW.changed('inst', 'inst'); I.render(); }, 'Off: use the Amp envelope knobs instead'),
    h('p', { class: 'mod-note' }, `${d.sfz.file} · ${(d.zones || []).length} zones${d.sfz.layers > 1 ? ' · ' + d.sfz.layers + ' velocity layers' : ''}. Round robins and random layers alternate automatically.`)));
  if (d.kind === 'sampler') wrap.append(I.zonesMod(tr, d));
  if (d.kind === 'drums') wrap.append(I.padsMod(tr, d));
  if (d.kind === 'builtin') wrap.append(mod('Source', S(d, 'preset', Object.keys(RW.DSP.BUILTINS).map(k => ({ label: RW.DSP.BUILTINS[k].label, value: k })), 'Sound'), h('p', { class: 'mod-note' }, 'Built-in sampled sounds are rendered in your browser — no downloads needed.')));
  // filter
  const F = d.filter;
  wrap.append(mod('Filter',
    RW.toggle(F.on ? 'On' : 'Off', F.on, v => { RW.begin(); F.on = v; RW.changed('inst', 'inst'); rerender(); }),
    S(F, 'type', ['lowpass', 'highpass', 'bandpass', 'notch'], 'Type'),
    K(F, 'cutoff', 'Cutoff', 30, 20000, { curve: 'log', def: 8000, unit: 'Hz' }),
    K(F, 'q', 'Resonance', 0.1, 24, { curve: 'log', def: 0.7 }),
    K(F, 'env', 'Env amount', -4, 6, { def: 0, bipolar: true, fmt: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' oct' }),
    K(F, 'key', 'Key track', 0, 1, { def: 0, fmt: v => Math.round(v * 100) + '%' }),
    K(F, 'vel', 'Vel → cutoff', 0, 1, { def: 0, fmt: v => Math.round(v * 100) + '%' }),
    K(F, 'a', 'Attack', 0.001, 4, { curve: 'log', def: 0.01, fmt: fmtS }), K(F, 'd', 'Decay', 0.005, 6, { curve: 'log', def: 0.3, fmt: fmtS }),
    K(F, 's', 'Sustain', 0, 1, { def: 0.5, fmt: v => Math.round(v * 100) + '%' }), K(F, 'r', 'Release', 0.005, 8, { curve: 'log', def: 0.3, fmt: fmtS })));
  // amp
  if (!(d.kind === 'sf2' && d.useFileEnv !== false) && !(d.kind === 'sampler' && d.useFileEnv === true))
    wrap.append(mod('Amp envelope', K(d.amp, 'a', 'Attack', 0.001, 6, { curve: 'log', def: 0.005, fmt: fmtS }), K(d.amp, 'd', 'Decay', 0.005, 8, { curve: 'log', def: 0.3, fmt: fmtS }),
      K(d.amp, 's', 'Sustain', 0, 1, { def: 0.8, fmt: v => Math.round(v * 100) + '%' }), K(d.amp, 'r', 'Release', 0.005, 10, { curve: 'log', def: 0.3, fmt: fmtS })));
  // lfo
  const L = d.lfo;
  wrap.append(mod('LFO',
    S(L, 'wave', ['sine', 'triangle', 'square', 'sawtooth'], 'Shape'),
    S(L, 'sync', [{ label: 'Free (Hz)', value: '' }, ...Object.keys(RW.DIVS).map(k => ({ label: k, value: k }))], 'Sync'),
    K(L, 'rate', 'Rate', 0.05, 20, { curve: 'log', def: 5, unit: 'Hz' }),
    K(L, 'pitch', 'Vibrato', 0, 100, { def: 0, fmt: v => Math.round(v) + '¢' }),
    K(L, 'filter', 'Wah', 0, 4, { def: 0, fmt: v => v.toFixed(1) + ' oct' }),
    K(L, 'amp', 'Tremolo', 0, 1, { def: 0, fmt: v => Math.round(v * 100) + '%' }),
    K(L, 'delay', 'Fade-in', 0, 3, { def: 0, fmt: fmtS })));
  return wrap;
};
I.synthMods = (d, rerender) => {
  const s = d.synth, waves = [{ label: 'Saw', value: 'sawtooth' }, { label: 'Square', value: 'square' }, { label: 'Triangle', value: 'triangle' }, { label: 'Sine', value: 'sine' }, { label: 'Pulse 25%', value: 'pulse25' }, { label: 'Organ', value: 'organ' }, { label: 'Soft saw', value: 'softsaw' }];
  const osc = (o, title, extra) => mod(title, S(o, 'wave', waves, 'Wave'),
    K(o, 'level', 'Level', 0, 1, { def: 0.8, fmt: v => Math.round(v * 100) + '%' }),
    K(o, 'oct', 'Octave', -3, 3, { step: 1, def: 0, bipolar: true, fmt: v => (v > 0 ? '+' : '') + v }),
    K(o, 'semi', 'Semi', -12, 12, { step: 1, def: 0, bipolar: true, fmt: v => (v > 0 ? '+' : '') + v }),
    K(o, 'fine', 'Detune', -50, 50, { def: 0, bipolar: true, fmt: v => Math.round(v) + '¢' }),
    K(o, 'uni', 'Unison', 1, 7, { step: 1, def: 1, fmt: v => v + '×' }),
    K(o, 'spread', 'Spread', 0, 60, { def: 12, fmt: v => Math.round(v) + '¢' }), ...(extra || []));
  const o2 = s.osc2;
  const fmKnobs = o2.mode === 'fm' ? [K(o2, 'ratio', 'FM ratio', 0.25, 12, { step: 0.25, def: 2, fmt: v => v.toFixed(2) }), K(o2, 'depth', 'FM depth', 0, 8, { def: 1, fmt: v => v.toFixed(2) }), K(o2, 'fmDecay', 'FM decay', 0.01, 4, { curve: 'log', def: 0.6, fmt: fmtS }), K(o2, 'fmSus', 'FM sustain', 0, 1, { def: 0.2, fmt: v => Math.round(v * 100) + '%' })] : [];
  return [
    osc(s.osc1, 'Oscillator 1'),
    osc(o2, 'Oscillator 2', [S(o2, 'mode', [{ label: 'Mix', value: 'mix' }, { label: 'FM → osc 1', value: 'fm' }, { label: 'Ring mod', value: 'ring' }], 'Mode', rerender), ...fmKnobs]),
    mod('Sub & noise', K(s, 'sub', 'Sub osc', 0, 1, { def: 0, fmt: v => Math.round(v * 100) + '%' }), K(s, 'noise', 'Noise', 0, 1, { def: 0, fmt: v => Math.round(v * 100) + '%' })),
  ];
};
I.sf2Mod = (tr, d) => {
  const box = mod('SoundFont', h('p', { class: 'mod-note' }, 'Loading presets…'));
  RW.assets.getSF2(d.assetId).then(sf => {
    const body = box.querySelector('.mod-body');
    const sfSel = RW.select(RW.assets.list('sf2').map(m => ({ label: m.name, value: m.id })), d.assetId, v => RW.ui.sf2PresetDialog(v, tr), { 'aria-label': 'SoundFont file' });
    const preSel = RW.select(sf.presets.map(p => ({ label: `${String(p.bank).padStart(3, '0')}:${String(p.program).padStart(3, '0')}  ${p.name}`, value: p.bank + ':' + p.program })), (d.bank ?? 0) + ':' + (d.program ?? 0), v => {
      const [b, pr] = v.split(':').map(Number); const p = sf.presets.find(x => x.bank === b && x.program === pr);
      RW.commit(() => { d.bank = b; d.program = pr; d.name = p ? p.name : d.name; }, 'inst'); setTimeout(() => RW.ui.previewChord(tr), 150);
    }, { 'aria-label': 'Preset', class: 'dd wide' });
    body.replaceChildren(h('label', { class: 'mod-sel wide' }, h('span', null, 'File'), sfSel), h('label', { class: 'mod-sel wide' }, h('span', null, `Preset (${sf.presets.length})`), preSel),
      RW.toggle('Use SoundFont envelopes', d.useFileEnv !== false, v => { RW.begin(); d.useFileEnv = v; RW.changed('inst', 'inst'); I.render(); }, 'Off: use the Amp envelope knobs instead'),
      h('p', { class: 'mod-note' }, `${sf.name || 'SoundFont'} · ${sf.shdr.length - 1} samples. Glide, filter and LFO work on SoundFont sounds too.`));
  }).catch(e => { box.querySelector('.mod-body').replaceChildren(h('p', { class: 'mod-note err' }, e.message)); });
  return box;
};
I.padsMod = (tr, d) => {
  const rows = (d.pads || []).map((p, i) => h('div', { class: 'pad-row' },
    h('button', { class: 'ibtn', type: 'button', title: 'Play', 'aria-label': 'Play ' + p.name, onclick: () => RW.engine.preview(tr.id, p.pitch, 0.9, 0.5) }, RW.ic('play')),
    h('input', { class: 'pad-name', value: p.name, 'aria-label': 'Pad name', onchange: e => RW.commit(() => { p.name = e.target.value; }, 'inst') }),
    h('span', { class: 'pad-note', title: 'MIDI note' }, RW.noteName(p.pitch)),
    h('span', { class: 'pad-src', title: p.assetId ? RW.assets.name(p.assetId) : p.sample || 'Kit sound' }, p.assetId ? RW.assets.name(p.assetId) : p.sample || 'Kit sound'),
    h('button', { class: 'btn tiny', type: 'button', onclick: async () => { const fs = await RW.pickFiles('audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff', false); if (!fs.length) return; try { const id = await RW.assets.addFile(fs[0]); RW.commit(() => { p.assetId = id; p.name = RW.assets.name(id).slice(0, 18); }, 'inst'); setTimeout(() => RW.engine.preview(tr.id, p.pitch, 0.9, 0.5), 200); } catch (e) { RW.toast(e.message, 'err'); } } }, 'Load sample'),
    p.assetId ? h('button', { class: 'btn tiny', type: 'button', onclick: () => RW.commit(() => { delete p.assetId; }, 'inst') }, 'Use kit') : null,
    RW.knob({ label: '', min: 0, max: 2, value: p.gain ?? 1, def: 1, size: 24, cls: 'mini', fmt: v => RW.fmtDb(v), onStart: () => RW.begin(), onInput: v => { p.gain = v; RW.changed('inst', 'inst'); } }),
    RW.knob({ label: '', min: -24, max: 24, value: p.tune || 0, def: 0, step: 1, size: 24, bipolar: true, cls: 'mini', fmt: v => (v > 0 ? '+' : '') + v + 'st', onStart: () => RW.begin(), onInput: v => { p.tune = v; RW.changed('inst', 'inst'); } }),
    RW.knob({ label: '', min: -1, max: 1, value: p.pan || 0, def: 0, size: 24, bipolar: true, cls: 'mini', fmt: v => Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100), onStart: () => RW.begin(), onInput: v => { p.pan = v; RW.changed('inst', 'inst'); } }),
    RW.btn('trash', 'Remove pad', () => RW.commit(() => { d.pads.splice(i, 1); }, 'inst'))));
  const kitSel = d.assetId ? h('span', { class: 'pill' }, 'From ' + RW.assets.name(d.assetId)) : S(d, 'kit', [{ label: 'Electro', value: 'electro' }, { label: 'Studio', value: 'acoustic' }, { label: 'Lo-fi', value: 'lofi' }], 'Kit sounds');
  // A SoundFont kit usually holds more drums than the pads shown: offer the rest by name.
  const addSpare = async btn => {
    let spare; try { spare = RW.sfSparePads(await RW.assets.getSF2(d.assetId), d); } catch (e) { RW.toast(e.message, 'err'); return; }
    if (!spare.length) { RW.toast('Every sound of this kit already has a pad'); return; }
    RW.menuAt(btn, [{ head: 'Add a sound from this kit' }, ...spare.map(e => ({ label: `${RW.noteName(e.key)}  ${e.name}`, action: () => { let n = e.key; const used = new Set(d.pads.map(p => p.pitch)); while (used.has(n)) n = (n + 1) % 128;
      RW.commit(() => { d.pads.push({ pitch: n, name: (d.bank === 128 && n === e.key && RW.GM_DRUMS[n] ? RW.GM_DRUMS[n][0] : e.name).slice(0, 18), sound: e.key, sample: e.name, gain: 1, tune: 0, pan: 0, choke: 0 }); }, 'inst'); setTimeout(() => RW.engine.preview(tr.id, n, 0.9, 0.5), 200); } }))]);
  };
  return h('section', { class: 'mod wide' }, h('h3', null, 'Pads'),
    h('div', { class: 'mod-body col' },
      h('div', { class: 'row' }, kitSel, h('button', { class: 'btn small', type: 'button', onclick: e => d.assetId ? addSpare(e.currentTarget) : RW.commit(() => { const used = new Set(d.pads.map(p => p.pitch)); let n = 60; while (used.has(n)) n++; d.pads.push({ pitch: n, name: 'Pad ' + (d.pads.length + 1), sound: 38, gain: 1, tune: 0, pan: 0, choke: 0 }); }, 'inst') }, RW.ic('plus'), 'Add pad'),
        h('span', { class: 'hint' }, 'Knobs: gain · tune · pan')),
      h('div', { class: 'pad-list' }, ...rows)));
};
I.zonesMod = (tr, d) => {
  I.zoneSel = RW.clamp(I.zoneSel || 0, 0, Math.max(0, (d.zones || []).length - 1));
  const wave = h('canvas', { class: 'zone-wave', 'aria-label': 'Selected sample: drag the markers to set start, end and loop points' });
  const table = h('div', { class: 'zone-table', role: 'table' },
    h('div', { class: 'zt-head', role: 'row' }, ...['', 'Sample', 'Root', 'Low', 'High', 'Vel', 'Tune ¢', 'Gain', 'Loop', 'One-shot', ''].map(t => h('span', { role: 'columnheader' }, t))));
  const noteInput = (z, key, label) => {
    const inp = h('input', { class: 'zt-in', value: RW.noteName(z[key]), 'aria-label': label, onchange: () => { const v = RW.parseNote(inp.value); if (v == null) { inp.value = RW.noteName(z[key]); return; } RW.commit(() => { z[key] = v; }, 'inst'); } });
    return inp;
  };
  const ZMAX = 48, zall = d.zones || [];
  zall.forEach((z, i) => {
    if (!I.zonesAll && zall.length > ZMAX && i >= ZMAX && i !== I.zoneSel) return;
    table.append(h('div', { class: 'zt-row' + (i === I.zoneSel ? ' sel' : ''), role: 'row', onclick: e => { if (e.target.closest('input,button,select')) return; I.zoneSel = i; I.render(); } },
      h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Play zone', onclick: () => RW.engine.preview(tr.id, z.root, 0.85, 0.6) }, RW.ic('play')),
      h('span', { class: 'zt-name', title: RW.assets.name(z.assetId) }, RW.assets.name(z.assetId)),
      noteInput(z, 'root', 'Root note'), noteInput(z, 'loKey', 'Lowest key'), noteInput(z, 'hiKey', 'Highest key'),
      h('input', { class: 'zt-in', value: `${z.loVel}-${z.hiVel}`, 'aria-label': 'Velocity range', onchange: e => { const m = /(\d+)\s*-\s*(\d+)/.exec(e.target.value); if (m) RW.commit(() => { z.loVel = RW.clamp(+m[1], 0, 127); z.hiVel = RW.clamp(+m[2], 0, 127); }, 'inst'); } }),
      h('input', { class: 'zt-in', type: 'number', value: Math.round(z.tune || 0), step: 1, 'aria-label': 'Tune in cents', onchange: e => RW.commit(() => { z.tune = +e.target.value; }, 'inst') }),
      h('input', { class: 'zt-in', type: 'number', value: +(RW.gainToDb(z.gain ?? 1)).toFixed(1), step: 0.5, 'aria-label': 'Gain in dB', onchange: e => RW.commit(() => { z.gain = Math.pow(10, +e.target.value / 20); }, 'inst') }),
      h('input', { type: 'checkbox', checked: !!z.loop, 'aria-label': 'Loop', onchange: e => RW.commit(() => { z.loop = e.target.checked; }, 'inst') }),
      h('input', { type: 'checkbox', checked: !!z.oneShot, 'aria-label': 'One-shot', onchange: e => RW.commit(() => { z.oneShot = e.target.checked; }, 'inst') }),
      RW.btn('trash', 'Remove zone', () => RW.commit(() => { d.zones.splice(i, 1); }, 'inst'))));
  });
  const z = (d.zones || [])[I.zoneSel];
  const box = h('section', { class: 'mod wide' }, h('h3', null, 'Samples & key zones'),
    h('div', { class: 'mod-body col' },
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn small primary', type: 'button', onclick: () => I.addZones(tr, d) }, RW.ic('plus'), 'Add samples'),
        h('button', { class: 'btn small', type: 'button', title: 'Spread key ranges between the root notes', onclick: () => RW.commit(() => RW.autoMap(d.zones), 'inst') }, 'Auto-map keys'),
        h('button', { class: 'btn small', type: 'button', title: 'Listen to each sample and set its root note', onclick: () => I.detectRoots(d) }, 'Detect root notes'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { if (z) RW.ui.sliceDialog(z.assetId); } }, RW.ic('split'), 'Slice selected to keys'),
        h('span', { class: 'hint' }, 'Tip: name files like “Cello_C3.wav” and roots are set automatically.')),
      d.zones && d.zones.length ? table : h('p', { class: 'mod-note' }, 'No samples yet. Add one or more audio files — each becomes a zone on the keyboard.'),
      zall.length > ZMAX ? h('button', { class: 'btn small', type: 'button', onclick: () => { I.zonesAll = !I.zonesAll; I.render(); } }, I.zonesAll ? 'Show fewer zones' : `Show all ${zall.length} zones`) : null,
      z ? wave : null,
      z ? h('p', { class: 'mod-note' }, 'Drag the markers: S = start, E = end, L = loop start, R = loop end. Turn on Loop for sustained sounds.') : null));
  if (z) requestAnimationFrame(() => I.drawZone(wave, z));
  return box;
};
RW.autoMap = zones => {
  const roots = [...new Set(zones.map(z => z.root))].sort((a, b) => a - b);
  zones.forEach(z => {
    const i = roots.indexOf(z.root);
    z.loKey = i === 0 ? 0 : Math.floor((roots[i - 1] + z.root) / 2) + 1;
    z.hiKey = i === roots.length - 1 ? 127 : Math.floor((z.root + roots[i + 1]) / 2);
  });
};
I.addZones = async (tr, d) => {
  const files = await RW.pickFiles('audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a', true);
  if (!files.length) return;
  const made = await RW.ui.zonesFromFiles(files);
  if (!made.length) return;
  RW.commit(() => { d.zones = (d.zones || []).concat(made); RW.autoMap(d.zones); }, 'inst');
  I.render();
};
I.detectRoots = async d => {
  RW.begin();
  let n = 0;
  for (const z of d.zones || []) {
    try { const b = await RW.assets.getBuffer(z.assetId); const p = RW.DSP.detectPitch(b); if (p) { z.root = p.note; z.tune = -p.cents; n++; } } catch { /* skip */ }
  }
  RW.autoMap(d.zones);
  RW.changed('inst');
  RW.toast(n ? `Set root notes for ${n} sample${n > 1 ? 's' : ''}` : 'Could not hear a clear pitch in these samples');
  I.render();
};
I.drawZone = async (cv, z) => {
  let buf; try { buf = await RW.assets.getBuffer(z.assetId); } catch { return; }
  const draw = () => {
    const w = cv.clientWidth, hh = cv.clientHeight; if (!w) return;
    const dpr = Math.min(2, devicePixelRatio || 1); cv.width = w * dpr; cv.height = hh * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
    const pk = RW.assets.peaksFor(z.assetId, buf), dur = buf.duration;
    const X = s => s / dur * w;
    const end = z.endTime > 0 ? z.endTime : dur;
    g.fillStyle = RW.css('--panel-2'); g.fillRect(0, 0, w, hh);
    if (z.loop) { g.fillStyle = RW.css('--accent'); g.globalAlpha = 0.14; g.fillRect(X(z.loopStart), 0, X(z.loopEnd) - X(z.loopStart), hh); g.globalAlpha = 1; }
    g.strokeStyle = RW.css('--fg'); g.globalAlpha = 0.75; g.beginPath();
    for (let x = 0; x < w; x++) { const i = Math.floor(x / w * dur * pk.rate); const v = Math.min(1, pk.data[i] || 0) * (hh / 2 - 6); g.moveTo(x + 0.5, hh / 2 - v); g.lineTo(x + 0.5, hh / 2 + v + 0.5); }
    g.stroke(); g.globalAlpha = 1;
    g.fillStyle = RW.css('--panel'); g.globalAlpha = 0.6; g.fillRect(0, 0, X(z.offset || 0), hh); g.fillRect(X(end), 0, w - X(end), hh); g.globalAlpha = 1;
    const mark = (s, label, color) => { const x = X(s); g.fillStyle = color; g.fillRect(x - 1, 0, 2, hh); g.fillRect(x - 1, 0, 14, 13); g.fillStyle = '#111'; g.font = '700 10px "Google Sans", sans-serif'; g.fillText(label, x + 2, 10); };
    mark(z.offset || 0, 'S', RW.css('--good')); mark(end, 'E', RW.css('--rec'));
    if (z.loop) { mark(z.loopStart, 'L', RW.css('--accent')); mark(z.loopEnd, 'R', RW.css('--accent')); }
  };
  draw();
  cv.onpointerdown = e => {
    const r = cv.getBoundingClientRect(); const dur = buf.duration;
    const s = (e.clientX - r.left) / r.width * dur;
    const end = z.endTime > 0 ? z.endTime : dur;
    const cands = [['offset', z.offset || 0], ['endTime', end]]; if (z.loop) cands.push(['loopStart', z.loopStart], ['loopEnd', z.loopEnd]);
    let best = null, bd = Infinity; for (const [k, v] of cands) { const dd = Math.abs(v - s); if (dd < bd) { bd = dd; best = k; } }
    if (bd / dur * r.width > 14) return;
    RW.begin();
    const mv = ev => { let v = RW.clamp((ev.clientX - r.left) / r.width * dur, 0, dur); if (best === 'loopStart') v = Math.min(v, z.loopEnd - 0.001); if (best === 'loopEnd') v = Math.max(v, z.loopStart + 0.001); if (best === 'offset') v = Math.min(v, (z.endTime || dur) - 0.005); z[best] = +v.toFixed(5); draw(); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); RW.changed('inst', 'inst'); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
};

/* ===================== Effects panel ===================== */
const F = RW.fxPanel = {};
F.mount = el => { F.el = el; F.render(); };
F.list = () => { const t = RW.state.fxTarget === 'master' ? null : selTrack(); return t ? t.fx : RW.project.masterFx; };
F.render = () => {
  if (!F.el) return;
  const P = RW.project;
  const isMaster = RW.state.fxTarget === 'master' || !selTrack();
  const tr = isMaster ? null : selTrack();
  const list = tr ? tr.fx : P.masterFx;
  const target = h('div', { class: 'segs' },
    h('button', { class: 'seg' + (!isMaster ? ' on' : ''), type: 'button', disabled: !selTrack(), onclick: () => { RW.state.fxTarget = null; F.render(); } }, 'Track: ' + (selTrack() ? selTrack().name : '—')),
    h('button', { class: 'seg' + (isMaster ? ' on' : ''), type: 'button', onclick: () => { RW.state.fxTarget = 'master'; F.render(); } }, 'Master'));
  const add = h('button', { class: 'btn small primary', type: 'button', onclick: e => RW.menuAt(e.currentTarget, Object.keys(RW.FX_TYPES).map(t => ({ label: RW.FX_TYPES[t].name, action: () => RW.commit(() => list.push(RW.newFx(t)), 'fx') }))) }, RW.ic('plus'), 'Add effect');
  const presets = h('button', { class: 'btn small', type: 'button', onclick: e => RW.menuAt(e.currentTarget, [{ head: 'Replace the chain with' }, ...Object.keys(RW.FX_CHAINS).map(n => ({ label: n, action: () => RW.commit(() => { list.length = 0; RW.FX_CHAINS[n].forEach(([t, p]) => list.push(RW.newFx(t, p))); }, 'fx') }))]) }, RW.ic('sparkle'), 'Chain presets');
  const rack = h('div', { class: 'fx-rack' });
  if (!list.length) rack.append(h('div', { class: 'empty-state small' }, h('p', null, 'No effects on ' + (tr ? '“' + tr.name + '”' : 'the master') + ' yet. Add one, or start from a chain preset.')));
  list.forEach((f, i) => rack.append(F.card(tr, list, f, i)));
  F.el.replaceChildren(h('div', { class: 'fxp' }, h('div', { class: 'ed-bar' }, target, add, presets, h('span', { class: 'hint' }, 'Signal flows left to right. Effects with an automation icon can be drawn over time.')), rack));
};
F.card = (tr, list, f, i) => {
  const T = RW.FX_TYPES[f.type];
  if (!T) return h('div', { class: 'fx-card' }, 'Unknown effect');
  const body = h('div', { class: 'fx-body' });
  for (const p of T.params) {
    if (p.options) body.append(h('label', { class: 'mod-sel' }, h('span', null, p.name), RW.select(p.options, f.params[p.id], v => RW.commit(() => { f.params[p.id] = v; }, 'fx', 'fx'), { 'aria-label': p.name })));
    else body.append(RW.knob({ label: p.name, min: p.min, max: p.max, value: f.params[p.id] ?? p.def, def: p.def, curve: p.curve, step: p.step, unit: p.unit === ':1' ? '' : p.unit, bipolar: p.bipolar || p.min < 0 && p.max > 0, size: 34,
      fmt: p.unit === ':1' ? v => v.toFixed(1) + ':1' : p.id === 'mix' ? v => Math.round(v * 100) + '%' : undefined,
      onStart: () => RW.begin(), onInput: v => { f.params[p.id] = v; RW.changed('fx', 'fx'); } }));
  }
  const autoBtn = tr ? RW.btn('auto', 'Automate a parameter', e => RW.menuAt(e.currentTarget, [{ head: 'Draw automation for' }, ...T.params.filter(p => !p.options).map(p => ({ label: p.name, action: () => RW.commit(() => { tr.showAuto = true; tr.autoView = `fx:${f.id}:${p.id}`; }, 'tracks') }))])) : null;
  return h('div', { class: 'fx-card' + (f.on ? '' : ' off') },
    h('div', { class: 'fx-head' },
      h('button', { class: 'pwr' + (f.on ? ' on' : ''), type: 'button', title: f.on ? 'Bypass' : 'Enable', 'aria-pressed': f.on ? 'true' : 'false', onclick: () => RW.commit(() => { f.on = !f.on; }, 'fx') }, RW.ic('power')),
      h('span', { class: 'fx-name' }, T.name), autoBtn,
      RW.btn('left', 'Move left', () => { if (i > 0) RW.commit(() => { list.splice(i - 1, 0, list.splice(i, 1)[0]); }, 'fx'); }),
      RW.btn('right', 'Move right', () => { if (i < list.length - 1) RW.commit(() => { list.splice(i + 1, 0, list.splice(i, 1)[0]); }, 'fx'); }),
      RW.btn('close', 'Remove effect', () => RW.commit(() => { list.splice(i, 1); if (tr) tr.auto = (tr.auto || []).filter(l => !l.param.startsWith('fx:' + f.id)); }, 'fx'))),
    body);
};

/* ===================== Sounds panel ===================== */
const SP = RW.soundsPanel = { tab: 'samples', picked: new Set() };
SP.mount = el => { SP.el = el; SP.render(); };
SP.render = () => {
  if (!SP.el) return;
  const tabs = h('div', { class: 'segs' }, ...[['samples', 'Samples'], ['sf2', 'SoundFonts'], ['lib', 'Your instruments']].map(([k, l]) => h('button', { class: 'seg' + (SP.tab === k ? ' on' : ''), type: 'button', onclick: () => { SP.tab = k; SP.render(); } }, l)));
  const up = h('button', { class: 'btn small primary', type: 'button', onclick: async () => { const fs = await RW.pickFiles('audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a,.sf2,.sf3,.sfz,.zip', true); if (fs.length) RW.ui.importFiles(fs, { library: true }); } }, RW.ic('upload'), 'Upload sounds');
  let body;
  if (SP.tab === 'samples') {
    const all = RW.assets.list('audio'), items = all.filter(m => !m.pack);
    // Samples that came with an SFZ instrument are grouped into one row per instrument.
    const packs = new Map();
    for (const m of all) if (m.pack) { if (!packs.has(m.pack)) packs.set(m.pack, []); packs.get(m.pack).push(m); }
    const packRows = [...packs].map(([name, ms]) => h('div', { class: 'snd-row' }, RW.ic('folder'), h('span', { class: 'snd-name', title: name }, name + ' (SFZ samples)'),
      h('span', { class: 'snd-meta' }, `${ms.length} · ${RW.fmtSize(ms.reduce((s, m) => s + (m.size || 0), 0))}`),
      RW.btn('trash', 'Delete these samples', () => SP.removePack(name, ms))));
    const make = h('button', { class: 'btn small', type: 'button', disabled: !SP.picked.size, onclick: () => RW.ui.samplerFromAssets([...SP.picked], 'My sampler') }, RW.ic('piano'), `Make instrument from ${SP.picked.size || ''} selected`);
    body = h('div', { class: 'snd-list' }, items.length || packRows.length ? null : h('div', { class: 'empty-state small' }, h('p', null, 'Upload WAV, MP3, OGG or FLAC files (or a .zip sample pack). Drag a sound onto the timeline to use it, or select a few and build an instrument from them.')),
      ...packRows,
      ...items.map(m => {
        const row = h('div', { class: 'snd-row', draggable: 'true' },
          h('input', { type: 'checkbox', checked: SP.picked.has(m.id), 'aria-label': 'Select ' + m.name, onchange: e => { if (e.target.checked) SP.picked.add(m.id); else SP.picked.delete(m.id); SP.render(); } }),
          h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Preview ' + m.name, onclick: () => RW.ui.previewAsset(m.id) }, RW.ic('play')),
          h('span', { class: 'snd-name', title: m.name }, m.name), h('span', { class: 'snd-meta' }, RW.fmtSize(m.size)),
          h('button', { class: 'btn tiny', type: 'button', onclick: () => RW.ui.placeAudio(m.id, RW.state.playhead) }, '+ Timeline'),
          RW.btn('more', 'More', e => RW.menuAt(e.currentTarget, [
            { label: 'Make instrument', icon: 'piano', action: () => RW.ui.samplerFromAssets([m.id], RW.assets.name(m.id)) },
            { label: 'Slice to keys', icon: 'split', action: () => RW.ui.sliceDialog(m.id) },
            { label: 'Rename…', icon: 'pencil', action: async () => { const n = await RW.ask('Rename sound', 'Name', m.name); if (n) await RW.assets.rename(m.id, n); } },
            { label: 'Delete from browser', icon: 'trash', action: () => SP.remove(m) }])));
        row.addEventListener('dragstart', e => { e.dataTransfer.setData('text/rw-asset', m.id); e.dataTransfer.effectAllowed = 'copy'; });
        return row;
      }));
    SP.el.replaceChildren(h('div', { class: 'snd' }, h('div', { class: 'ed-bar' }, tabs, up, make, h('span', { class: 'hint' }, 'Sounds are stored in this browser only.')), body));
    return;
  }
  if (SP.tab === 'sf2') {
    const items = RW.assets.list('sf2');
    body = h('div', { class: 'snd-list' }, items.length ? null : h('div', { class: 'empty-state small' }, h('p', null, 'Upload .sf2 or .sf3 SoundFont files — thousands of free ones exist for pianos, orchestras, game consoles and more. Every preset becomes a playable instrument with glide.')),
      ...items.map(m => h('div', { class: 'snd-row' }, RW.ic('library'), h('span', { class: 'snd-name' }, m.name), h('span', { class: 'snd-meta' }, RW.fmtSize(m.size)),
        RW.iset.id === m.id ? h('button', { class: 'btn tiny on', type: 'button', title: 'New tracks and imports use this SoundFont. Click to choose its sounds.', onclick: () => RW.iset.dialog() }, 'Instrument set') : RW.iset.uses(m.id) ? h('button', { class: 'btn tiny on', type: 'button', title: `Part of “${RW.iset.name()}”. Click to choose its sounds.`, onclick: () => RW.iset.dialog() }, 'In your mix') : h('button', { class: 'btn tiny', type: 'button', title: 'Use this SoundFont for new tracks and imports', onclick: () => RW.iset.use(m.id) }, 'Make default'),
        h('button', { class: 'btn tiny', type: 'button', onclick: () => RW.ui.sf2PresetDialog(m.id, null) }, 'New track'),
        selTrack() && selTrack().kind !== 'audio' ? h('button', { class: 'btn tiny', type: 'button', onclick: () => RW.ui.sf2PresetDialog(m.id, selTrack()) }, 'Use on selected track') : null,
        RW.btn('trash', 'Delete', () => SP.remove(m)))));
  } else {
    body = h('div', { class: 'snd-list' }, RW.library.items.length ? null : h('div', { class: 'empty-state small' }, h('p', null, 'Instruments you save from the Instrument tab show up here, ready for any project.')),
      ...RW.library.items.map(it => h('div', { class: 'snd-row' }, RW.ic(it.def.kind === 'drums' ? 'drum' : 'piano'), h('span', { class: 'snd-name' }, it.name), h('span', { class: 'snd-meta' }, it.def.kind),
        h('button', { class: 'btn tiny', type: 'button', onclick: () => RW.ui.newInstrumentTrack(RW.normalizeDef(RW.clone(it.def))) }, 'New track'),
        selTrack() && selTrack().kind !== 'audio' ? h('button', { class: 'btn tiny', type: 'button', onclick: () => RW.instPanel.setDef(selTrack(), RW.normalizeDef(RW.clone(it.def))) }, 'Use on selected track') : null,
        RW.btn('trash', 'Delete', async () => { if (await RW.confirm('Delete instrument?', `Remove “${it.name}” from your instruments?`, 'Delete', true)) RW.library.remove(it.id); }))));
  }
  SP.el.replaceChildren(h('div', { class: 'snd' }, h('div', { class: 'ed-bar' }, tabs, up), body));
};
SP.remove = async m => {
  const used = RW.projectAssetIds(RW.project).includes(m.id);
  if (!(await RW.confirm('Delete sound?', used ? `“${m.name}” is used in this project. Deleting it will silence those parts. This cannot be undone.` : `Delete “${m.name}” from this browser? This cannot be undone.`, 'Delete', true))) return;
  SP.picked.delete(m.id);
  await RW.assets.remove(m.id);
};
SP.removePack = async (name, ms) => {
  const usedIds = new Set(RW.projectAssetIds(RW.project));
  const used = ms.some(m => usedIds.has(m.id));
  const size = RW.fmtSize(ms.reduce((s, m) => s + (m.size || 0), 0));
  if (!(await RW.confirm('Delete SFZ samples?', `Delete the ${ms.length} samples of “${name}” (${size}) from this browser?${used ? ' A track in this project uses them and will go silent.' : ''} This cannot be undone.`, 'Delete', true))) return;
  for (const m of ms) await RW.assets.remove(m.id);
};

/* ===================== Keyboard panel ===================== */
const KB = RW.kbdPanel = {};
KB.mount = el => { KB.el = el; KB.render(); };
KB.render = () => {
  if (!KB.el) return;
  const s = RW.state, P = RW.project;
  const tr = RW.live.target();
  const keys = h('div', { class: 'kb-keys', 'aria-label': 'On-screen keyboard' });
  const lo = s.octave * 12 + 12 - 12, hi = lo + 36;
  let white = 0;
  for (let p = lo; p <= hi; p++) if (!RW.isBlack(p)) white++;
  let wi = 0;
  const map = RW.live.keyMap();
  const rev = {}; for (const k in map) rev[map[k] + (s.octave + 1) * 12] = k;
  for (let p = lo; p <= hi; p++) {
    const black = RW.isBlack(p);
    const el = h('div', { class: 'kb-key ' + (black ? 'black' : 'white') + (RW.inScale(p, P.key, P.scale) ? ' in' : ''), dataset: { p }, style: black ? { left: `calc(${(wi / white) * 100}% - ${50 / white * 0.6}%)`, width: (100 / white * 0.6) + '%' } : { width: (100 / white) + '%' } },
      h('span', { class: 'kb-lbl' }, (rev[p] ? rev[p].toUpperCase() : '') + (p % 12 === 0 ? (rev[p] ? ' · ' : '') + RW.noteName(p) : '')));
    if (!black) wi++;
    keys.append(el);
  }
  const ptr = new Map();
  keys.addEventListener('pointerdown', e => {
    const k = e.target.closest('.kb-key'); if (!k) return;
    e.preventDefault(); keys.setPointerCapture(e.pointerId);
    const vel = RW.clamp(s.vel, 0.05, 1);
    ptr.set(e.pointerId, +k.dataset.p); RW.live.on('ptr' + e.pointerId, +k.dataset.p, vel);
  });
  keys.addEventListener('pointermove', e => {
    if (!ptr.has(e.pointerId)) return;
    const el = document.elementFromPoint(e.clientX, e.clientY); const k = el && el.closest && el.closest('.kb-key');
    if (k && +k.dataset.p !== ptr.get(e.pointerId)) { RW.live.off('ptr' + e.pointerId); ptr.set(e.pointerId, +k.dataset.p); RW.live.on('ptr' + e.pointerId, +k.dataset.p, s.vel); }
  });
  const end = e => { if (ptr.has(e.pointerId)) { RW.live.off('ptr' + e.pointerId); ptr.delete(e.pointerId); } };
  keys.addEventListener('pointerup', end); keys.addEventListener('pointercancel', end);
  // diatonic chord buttons
  const sc = RW.SCALES[P.scale] || RW.SCALES.major;
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const chords = h('div', { class: 'kb-chords' }, h('span', { class: 'lbl' }, 'Chords in ' + RW.NOTE_NAMES[P.key] + ' ' + P.scale));
  if (sc.length === 7) sc.forEach((deg, i) => {
    const root = (s.octave + 1) * 12 + P.key + deg;
    const ns = RW.chordNotes(root, 'in-scale triad', P.key, P.scale);
    const third = ns[1] - ns[0], fifth = ns[2] - ns[0];
    const q = third === 3 ? (fifth === 6 ? '°' : 'm') : '';
    const label = (third === 3 ? roman[i].toLowerCase() : roman[i]) + (q === '°' ? '°' : '');
    const b = h('button', { class: 'chord-btn', type: 'button', title: RW.NOTE_NAMES[(P.key + deg) % 12] + (q === 'm' ? ' minor' : q === '°' ? ' diminished' : ' major') }, h('b', null, label), h('small', null, RW.NOTE_NAMES[(P.key + deg) % 12] + (q === 'm' ? 'm' : q)));
    b.addEventListener('pointerdown', e => { e.preventDefault(); ns.forEach((p, j) => RW.live.on('ch' + i + ':' + j, p, s.vel)); });
    const off = () => ns.forEach((p, j) => RW.live.off('ch' + i + ':' + j));
    b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off);
    chords.append(b);
  });
  const vel = h('input', { type: 'range', min: 0.05, max: 1, step: 0.01, value: s.vel, 'aria-label': 'Velocity', oninput: e => { s.vel = +e.target.value; } });
  KB.el.replaceChildren(h('div', { class: 'kbp' },
    h('div', { class: 'ed-bar' },
      h('span', { class: 'kb-target' }, 'Playing: ', h('b', null, tr ? tr.name : 'select an instrument track')),
      h('div', { class: 'segs' }, RW.btn('minus', 'Octave down (Z)', () => { s.octave = Math.max(0, s.octave - 1); KB.render(); }), h('span', { class: 'oct' }, 'C' + s.octave), RW.btn('plus', 'Octave up (X)', () => { s.octave = Math.min(8, s.octave + 1); KB.render(); })),
      h('label', { class: 'fld' }, h('span', null, 'Velocity'), vel),
      RW.toggle('Sustain', !!s.sustain, v => { s.sustain = v; const t = RW.live.target(); if (t) RW.engine.pedal(t.id, v); }, 'Hold notes like a sustain pedal'),
      RW.toggle('Computer keys', !!s.typing, v => { s.typing = v; RW.bus.emit('typing'); }, 'Play with A W S E D F T G Y H U J K O L P'),
      RW.midi.connected ? h('span', { class: 'hint' }, RW.midi.status) : h('button', { class: 'btn small', type: 'button', title: RW.midi.status, onclick: async () => { await RW.midi.init(); KB.render(); } }, RW.ic('midi'), 'Connect MIDI keyboard')),
    chords, keys));
};
KB.highlight = (p, on) => { if (!KB.el) return; const k = KB.el.querySelector(`.kb-key[data-p="${p}"]`); if (k) k.classList.toggle('down', on); };
})();
