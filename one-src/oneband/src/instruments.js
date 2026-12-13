/* oneBand — instruments: synth, sampler (user samples / SoundFonts / built-ins), drum kits.
   Every instrument supports mono/legato/poly glide (portamento) and per-note slides. */
(() => {
'use strict';
const RW = window.RW;

const COMMON = {
  gain: 0.8, transpose: 0, fine: 0, velSens: 0.6, mono: false, glide: 0.08, glideMode: 'off', poly: 32,
  amp: { a: 0.005, d: 0.3, s: 0.8, r: 0.3 },
  filter: { on: false, type: 'lowpass', cutoff: 8000, q: 0.7, env: 0, a: 0.01, d: 0.3, s: 0.5, r: 0.3, key: 0, vel: 0 },
  lfo: { wave: 'sine', rate: 5, sync: '', pitch: 0, filter: 0, amp: 0, delay: 0 },
};
const SYNTH = {
  osc1: { wave: 'sawtooth', oct: 0, semi: 0, fine: 0, level: 0.8, uni: 1, spread: 12 },
  osc2: { wave: 'square', oct: 0, semi: 0, fine: 6, level: 0, uni: 1, spread: 12, mode: 'mix', ratio: 2, depth: 1, fmDecay: 0.6, fmSus: 0.2 },
  sub: 0, noise: 0,
};
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
function merge(base, over) {
  const o = RW.clone(base);
  for (const k in over) o[k] = isObj(over[k]) && isObj(o[k]) ? merge(o[k], over[k]) : over[k];
  return o;
}
RW.normalizeDef = def => {
  const d = merge(COMMON, def || {});
  if (d.kind === 'synth') d.synth = merge(SYNTH, (def && def.synth) || {});
  return d;
};

/* ---------- presets ---------- */
RW.SYNTH_PRESETS = {
  'Saw Lead': { mono: true, glide: 0.07, glideMode: 'legato', synth: { osc1: { wave: 'sawtooth', uni: 3, spread: 14, level: 0.7 }, osc2: { wave: 'square', oct: -1, level: 0.3 } }, filter: { on: true, cutoff: 3200, q: 2, env: 1.5, a: 0.005, d: 0.35, s: 0.4, r: 0.3, key: 0.3 }, amp: { a: 0.005, d: 0.2, s: 0.85, r: 0.25 }, lfo: { pitch: 18, rate: 5.5, delay: 0.35 }, gain: 0.5 },
  'Square Lead': { mono: true, glide: 0.04, glideMode: 'always', synth: { osc1: { wave: 'square', level: 0.7 }, osc2: { wave: 'square', fine: 8, level: 0.3 } }, filter: { on: true, cutoff: 5000, q: 1 }, amp: { a: 0.003, d: 0.1, s: 0.9, r: 0.12 }, lfo: { pitch: 25, rate: 6, delay: 0.3 }, gain: 0.4 },
  'Super Saw': { synth: { osc1: { wave: 'sawtooth', uni: 7, spread: 32, level: 0.8 }, sub: 0.2 }, filter: { on: true, cutoff: 6000, q: 0.8 }, amp: { a: 0.01, d: 0.4, s: 0.8, r: 0.45 }, gain: 0.4 },
  'Warm Pad': { synth: { osc1: { wave: 'sawtooth', uni: 3, spread: 10, level: 0.55 }, osc2: { wave: 'triangle', oct: 1, level: 0.35 } }, filter: { on: true, cutoff: 1400, q: 1.2, env: 0.8, a: 1.2, d: 1.5, s: 0.5, r: 1.5 }, amp: { a: 0.9, d: 1, s: 0.85, r: 1.6 }, lfo: { filter: 0.35, rate: 0.25 }, gain: 0.45 },
  'Strings': { synth: { osc1: { wave: 'sawtooth', uni: 5, spread: 18, level: 0.7 } }, filter: { on: true, cutoff: 3200, q: 0.7, key: 0.4 }, amp: { a: 0.35, d: 0.5, s: 0.9, r: 0.8 }, lfo: { pitch: 10, rate: 5, delay: 0.5 }, gain: 0.45 },
  'Brass': { synth: { osc1: { wave: 'sawtooth', level: 0.6 }, osc2: { wave: 'sawtooth', fine: 9, level: 0.5 } }, filter: { on: true, cutoff: 900, q: 1.5, env: 2.2, a: 0.08, d: 0.4, s: 0.55, r: 0.25, key: 0.5, vel: 0.5 }, amp: { a: 0.05, d: 0.3, s: 0.85, r: 0.25 }, gain: 0.45 },
  'Acid Bass': { mono: true, glide: 0.09, glideMode: 'legato', synth: { osc1: { wave: 'sawtooth', level: 0.8 } }, filter: { on: true, cutoff: 320, q: 14, env: 3, a: 0.002, d: 0.22, s: 0.1, r: 0.15, vel: 0.6 }, amp: { a: 0.002, d: 0.3, s: 0.8, r: 0.08 }, gain: 0.5 },
  'Sub Bass': { mono: true, glide: 0.05, glideMode: 'legato', synth: { osc1: { wave: 'sine', level: 0.9 }, osc2: { wave: 'triangle', level: 0.25 } }, amp: { a: 0.005, d: 0.2, s: 0.95, r: 0.12 }, gain: 0.7 },
  'Wobble Bass': { mono: true, glide: 0.06, glideMode: 'legato', synth: { osc1: { wave: 'sawtooth', uni: 3, spread: 10, level: 0.7 }, sub: 0.5 }, filter: { on: true, cutoff: 500, q: 6 }, lfo: { filter: 2.5, sync: '1/8', wave: 'sine' }, amp: { a: 0.005, d: 0.3, s: 0.9, r: 0.1 }, gain: 0.45 },
  'Pluck': { synth: { osc1: { wave: 'sawtooth', level: 0.6 }, osc2: { wave: 'square', oct: 1, level: 0.2 } }, filter: { on: true, cutoff: 700, q: 3, env: 3, a: 0.001, d: 0.18, s: 0, r: 0.2, vel: 0.5 }, amp: { a: 0.001, d: 0.45, s: 0, r: 0.3 }, gain: 0.55 },
  'E-Piano': { synth: { osc1: { wave: 'sine', level: 0.8 }, osc2: { mode: 'fm', wave: 'sine', ratio: 1, depth: 1.6, fmDecay: 0.9, fmSus: 0.1 } }, amp: { a: 0.002, d: 2.2, s: 0.25, r: 0.4 }, velSens: 0.8, gain: 0.55 },
  'Bell': { synth: { osc1: { wave: 'sine', level: 0.8 }, osc2: { mode: 'fm', wave: 'sine', ratio: 3.5, depth: 2.5, fmDecay: 1.6, fmSus: 0.1 } }, amp: { a: 0.002, d: 2.5, s: 0, r: 1.8 }, gain: 0.45 },
  'Organ': { synth: { osc1: { wave: 'organ', level: 0.7 }, osc2: { wave: 'sine', oct: 1, level: 0.2 } }, amp: { a: 0.01, d: 0.1, s: 1, r: 0.08 }, lfo: { amp: 0.15, rate: 6.5 }, gain: 0.4, velSens: 0 },
  'Chip Pulse': { synth: { osc1: { wave: 'pulse25', level: 0.7 } }, amp: { a: 0.001, d: 0.15, s: 0.5, r: 0.05 }, gain: 0.35 },
};
RW.BUILTIN_PRESETS = {
  'Grand Piano': { preset: 'piano', amp: { a: 0.001, d: 0.1, s: 1, r: 0.35 }, filter: { on: true, cutoff: 12000, q: 0.5, vel: 0.7 }, velSens: 0.7, gain: 0.85 },
  'Nylon Guitar': { preset: 'guitar', amp: { a: 0.001, d: 0.1, s: 1, r: 0.3 }, filter: { on: true, cutoff: 9000, q: 0.5, vel: 0.5 }, gain: 0.85 },
  'Clean Electric': { preset: 'electric', amp: { a: 0.001, d: 0.1, s: 1, r: 0.25 }, gain: 0.75 },
  'Picked Bass': { preset: 'bass', mono: true, glide: 0.06, glideMode: 'legato', amp: { a: 0.001, d: 0.1, s: 1, r: 0.12 }, gain: 0.9 },
  '808 Bass': { preset: 'sub808', mono: true, glide: 0.12, glideMode: 'legato', amp: { a: 0.002, d: 0.1, s: 1, r: 0.25 }, gain: 0.85, velSens: 0.3 },
  'Marimba': { preset: 'marimba', amp: { a: 0.001, d: 0.1, s: 1, r: 0.3 }, gain: 0.8 },
  'Music Box': { preset: 'musicbox', amp: { a: 0.001, d: 0.1, s: 1, r: 0.6 }, gain: 0.7 },
};
RW.DRUM_KITS = { 'Electro Kit': 'electro', 'Studio Kit': 'acoustic', 'Lo-Fi Kit': 'lofi' };
RW.makeDrumDef = name => RW.normalizeDef({
  kind: 'drums', name, kit: RW.DRUM_KITS[name] || 'electro', velSens: 0.6, gain: 0.85, amp: { a: 0.001, d: 0.1, s: 1, r: 0.05 },
  pads: RW.DRUM_PADS.map(p => ({ pitch: p.pitch, name: p.name, sound: p.pitch, gain: 1, tune: 0, pan: 0, choke: p.choke || 0 })),
});
RW.makeDef = (cat, name) => {
  if (cat === 'synth') return RW.normalizeDef({ kind: 'synth', name, ...RW.clone(RW.SYNTH_PRESETS[name] || {}) });
  if (cat === 'builtin') return RW.normalizeDef({ kind: 'builtin', name, ...RW.clone(RW.BUILTIN_PRESETS[name] || RW.BUILTIN_PRESETS['Grand Piano']) });
  if (cat === 'drums') return RW.makeDrumDef(name);
  return RW.normalizeDef({ kind: 'synth', name: 'Init Synth' });
};
// What forces a reload of an instrument (everything else updates live)
RW.instKey = d => JSON.stringify([d.kind, d.preset, d.assetId, d.bank, d.program, d.kit, d.zones, d.pads]);

/* ---------- envelope with exact mid-flight release ---------- */
class Env {
  constructor(param, e, peak, base = 0) {
    this.p = param; this.a = Math.max(0.001, e.a || 0); this.h = e.h || 0; this.d = Math.max(0.005, e.d || 0.005);
    this.s = e.s ?? 1; this.r = Math.max(0.005, e.r || 0.005); this.delay = e.delay || 0; this.peak = peak; this.base = base; this.relT = null;
  }
  sus() { return this.base + (this.peak - this.base) * this.s; }
  start(t) {
    const p = this.p; this.t0 = t + this.delay;
    p.cancelScheduledValues(t); p.setValueAtTime(this.base, t);
    if (this.delay) p.setValueAtTime(this.base, this.t0);
    p.linearRampToValueAtTime(this.peak, this.t0 + this.a);
    if (this.h) p.setValueAtTime(this.peak, this.t0 + this.a + this.h);
    p.setTargetAtTime(this.sus(), this.t0 + this.a + this.h, this.d / 4);
  }
  valueAt(t) {
    if (this.relT != null && t >= this.relT) return this.base + (this.relV - this.base) * Math.exp(-(t - this.relT) / (this.rr / 5));
    const dt = t - this.t0;
    if (dt <= 0) return this.base;
    if (dt < this.a) return this.base + (this.peak - this.base) * dt / this.a;
    if (dt < this.a + this.h) return this.peak;
    const s = this.sus();
    return s + (this.peak - s) * Math.exp(-(dt - this.a - this.h) / (this.d / 4));
  }
  release(t, fast) {
    const v = this.valueAt(t), r = fast ? 0.012 : this.r, p = this.p;
    p.cancelScheduledValues(t);
    if (t > this.t0 && t <= this.t0 + this.a && this.relT == null) p.linearRampToValueAtTime(v, t); else p.setValueAtTime(v, t);
    p.setTargetAtTime(this.base, t, r / 5);
    this.relT = t; this.relV = v; this.rr = r;
    return t + r * 1.4;
  }
  unrelease() { // undo a release that was scheduled for the same instant (slides)
    if (this.relT == null) return;
    const t = this.relT, v = this.relV, p = this.p;
    p.cancelScheduledValues(t);
    this.relT = null;
    const ta = this.t0 + this.a, th = ta + this.h;
    if (t <= ta) { if (t > this.t0) p.linearRampToValueAtTime(v, t); else p.setValueAtTime(v, t); p.linearRampToValueAtTime(this.peak, ta); if (this.h) p.setValueAtTime(this.peak, th); p.setTargetAtTime(this.sus(), th, this.d / 4); }
    else if (t < th) { p.setValueAtTime(this.peak, t); p.setTargetAtTime(this.sus(), th, this.d / 4); }
    else { p.setValueAtTime(v, t); p.setTargetAtTime(this.sus(), t, this.d / 4); }
  }
}
RW.Env = Env;

// Piecewise-linear param we can retarget mid-ramp (used for glide)
function glideParam(param, st, t, target, dur) {
  let cur;
  if (t <= st.t0) cur = st.v0; else if (t >= st.t1) cur = st.v1; else cur = st.v0 + (st.v1 - st.v0) * (t - st.t0) / (st.t1 - st.t0);
  param.cancelScheduledValues(t);
  if (t > st.t0 && t < st.t1) param.linearRampToValueAtTime(cur, t); else param.setValueAtTime(cur, t);
  if (dur > 0.0005) param.linearRampToValueAtTime(target, t + dur); else param.setValueAtTime(target, t);
  st.t0 = t; st.v0 = cur; st.t1 = t + Math.max(0, dur); st.v1 = target;
}

/* ---------- voice ---------- */
class Voice {
  constructor(inst, t, pitch, vel) {
    const ctx = inst.ctx;
    this.inst = inst; this.ctx = ctx; this.pitch = pitch; this.base = pitch; this.vel = vel; this.t0 = t;
    this.released = false; this.dead = false; this.relT = Infinity; this.end = Infinity; this.srcs = []; this.envs = []; this.taps = []; this.stopped = false;
    this.ps = ctx.createConstantSource(); this.ps.offset.value = 0; this.ps.offset.setValueAtTime(0, t);
    this.pst = { t0: t, v0: 0, t1: t, v1: 0 };
    this.ps.start(t); this.srcs.push(this.ps);
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(inst.bus);
  }
  glideFrom(t, from, dur) {
    const c = this.inst.cents(from, this.base);
    this.pst = { t0: t, v0: c, t1: t, v1: c };
    glideParam(this.ps.offset, this.pst, t, 0, dur);
  }
  glide(t, pitch, dur) { glideParam(this.ps.offset, this.pst, t, this.inst.cents(pitch, this.base), dur); this.pitch = pitch; }
  release(t, fast) {
    if (this.released && !fast) return this.end;
    this.released = true; if (this.relT === Infinity || fast) this.relT = Math.min(this.relT, t);
    let end = t + 0.02;
    for (const e of this.envs) end = Math.max(end, e.release(t, fast));
    this.end = this.oneShot && !fast ? Math.min(this.end, end) : end;
    return this.end;
  }
  unrelease() {
    if (!this.released || this.dead) return;
    this.released = false; this.relT = Infinity; this.end = this.oneShot ? this.natEnd : Infinity;
    for (const e of this.envs) e.unrelease();
  }
  kill(t) { if (this.dead) return; this.dead = true; this.released = false; this.release(t, true); }
  stop() {
    if (this.stopped) return; this.stopped = true;
    const at = isFinite(this.end) ? this.end : this.ctx.currentTime;
    for (const s of this.srcs) { try { s.stop(at); } catch { /* already stopped */ } }
    if (!this.inst.offline) {
      const ms = Math.max(0, at - this.ctx.currentTime) * 1000 + 300;
      setTimeout(() => { try { this.out.disconnect(); } catch { /* */ } for (const [a, b] of this.taps) { try { a.disconnect(b); } catch { /* */ } } }, ms);
    }
  }
}

/* ---------- instrument base ---------- */
const waveCache = new WeakMap();
// Fourier series of each oscillator shape (the standard four as the Web Audio spec defines them).
function waveCoeffs(name) {
  const N = { sawtooth: 1024, square: 1024, triangle: 256, sine: 2 }[name] || 64;
  const re = new Float32Array(N), im = new Float32Array(N);
  if (name === 'sawtooth') { for (let n = 1; n < N; n++) im[n] = 2 / (n * Math.PI) * (n % 2 ? 1 : -1); }
  else if (name === 'square') { for (let n = 1; n < N; n += 2) im[n] = 4 / (n * Math.PI); }
  else if (name === 'triangle') { for (let n = 1; n < N; n += 2) im[n] = 8 * Math.sin(n * Math.PI / 2) / (n * n * Math.PI * Math.PI); }
  else if (name === 'organ') { const dr = { 1: 1, 2: 0.8, 3: 0.55, 4: 0.35, 6: 0.25, 8: 0.18, 10: 0.08 }; for (const k in dr) im[k] = dr[k]; }
  else if (name === 'pulse25') { for (let n = 1; n < N; n++) re[n] = 2 / (n * Math.PI) * Math.sin(n * Math.PI * 0.25); }
  else if (name === 'softsaw') { for (let n = 1; n < N; n++) im[n] = Math.exp(-n / 8) / n; }
  else im[1] = 1;
  return [re, im];
}
// slot > 0 rotates the wave to its own start phase. Unison copies all starting at phase 0 drift apart and
// snap back into line on a fixed cycle, which makes a held note swell like it is being played again.
function periodic(ctx, name, slot = 0) {
  let m = waveCache.get(ctx); if (!m) waveCache.set(ctx, m = {});
  const key = name + ':' + slot;
  if (m[key]) return m[key];
  let [re, im] = waveCoeffs(name);
  if (slot) {
    const ph = 2 * Math.PI * ((slot * 0.6180339887) % 1), r2 = new Float32Array(re.length), i2 = new Float32Array(im.length);
    for (let n = 1; n < re.length; n++) { const c = Math.cos(n * ph), s = Math.sin(n * ph); r2[n] = re[n] * c + im[n] * s; i2[n] = im[n] * c - re[n] * s; }
    re = r2; im = i2;
  }
  return (m[key] = ctx.createPeriodicWave(re, im));
}
const noiseBufs = new WeakMap();
function noiseBuffer(ctx) {
  if (noiseBufs.has(ctx)) return noiseBufs.get(ctx);
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noiseBufs.set(ctx, b); return b;
}

class Inst {
  constructor(ctx, def, out, offline) {
    this.ctx = ctx; this.def = def; this.offline = !!offline; this.voices = []; this.held = []; this.mono = null; this.last = null;
    this.pedal = false; this.sustained = []; this.tuning = { a4: 440, edo: 12 }; this.bpm = 120;
    this.bus = ctx.createGain(); this.bus.connect(out);
    this.ready = Promise.resolve();
    this.setupLfo();
  }
  freq(p) { const T = this.tuning; return T.a4 * Math.pow(2, (p + (this.def.transpose || 0) - 69) / (T.edo || 12)) * Math.pow(2, (this.def.fine || 0) / 1200); }
  cents(p, base) { return 1200 * (p - base) / (this.tuning.edo || 12); }
  velGain(vel) { const s = this.def.velSens ?? 0.6; return this.def.gain * ((1 - s) + s * Math.pow(vel, 1.5)); }
  lfoRate() { const L = this.def.lfo; return L.sync && RW.DIVS[L.sync] ? this.bpm / 60 / RW.DIVS[L.sync] : L.rate; }
  setupLfo() {
    const L = this.def.lfo, ctx = this.ctx;
    this.lfo = null; this.lfoPitch = null; this.lfoFilt = null;
    this.bus.gain.cancelScheduledValues(0); this.bus.gain.value = 1;
    if (!L || (!L.pitch && !L.filter && !L.amp)) return;
    const o = ctx.createOscillator();
    o.type = ['sine', 'triangle', 'square', 'sawtooth'].includes(L.wave) ? L.wave : 'sine';
    o.frequency.value = this.lfoRate();
    if (L.pitch) { this.lfoPitch = ctx.createGain(); this.lfoPitch.gain.value = L.pitch; o.connect(this.lfoPitch); }
    if (L.filter) { this.lfoFilt = ctx.createGain(); this.lfoFilt.gain.value = L.filter * 1200; o.connect(this.lfoFilt); }
    if (L.amp) { this.lfoAmp = ctx.createGain(); this.lfoAmp.gain.value = L.amp * 0.5; o.connect(this.lfoAmp); this.bus.gain.value = 1 - L.amp * 0.5; this.lfoAmp.connect(this.bus.gain); }
    o.start(); this.lfo = o;
  }
  teardownLfo() {
    if (!this.lfo) return;
    try { this.lfo.stop(); this.lfo.disconnect(); } catch { /* */ }
    if (this.lfoAmp) { try { this.lfoAmp.disconnect(); } catch { /* */ } this.lfoAmp = null; }
    this.lfo = null;
  }
  update(def) {
    const old = JSON.stringify(this.def.lfo);
    this.def = def;
    if (old !== JSON.stringify(def.lfo)) { this.teardownLfo(); this.setupLfo(); }
  }
  setTempo(bpm) { this.bpm = bpm; if (this.lfo) this.lfo.frequency.value = this.lfoRate(); }
  hookLfo(v, t, filt) {
    const L = this.def.lfo;
    if (this.lfoPitch) {
      const vg = this.ctx.createGain();
      if (L.delay) { vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(1, t + L.delay); } else vg.gain.value = 1;
      this.lfoPitch.connect(vg); vg.connect(v.ps.offset); v.taps.push([this.lfoPitch, vg]);
    }
    if (this.lfoFilt && filt) { this.lfoFilt.connect(filt.detune); v.taps.push([this.lfoFilt, filt.detune]); }
  }
  makeFilter(v, t, pitch, vel) {
    const F = this.def.filter;
    if (!F || !F.on) return null;
    const f = this.ctx.createBiquadFilter();
    f.type = F.type || 'lowpass';
    const cut = F.cutoff * Math.pow(2, (F.key || 0) * (pitch - 60) / 12) * Math.pow(2, -(F.vel || 0) * 3 * (1 - vel));
    f.frequency.value = RW.clamp(cut, 20, 20000); f.Q.value = F.q;
    if (F.env) { const e = new Env(f.detune, F, F.env * 1200, 0); e.start(t); v.envs.push(e); }
    if (F.key) { const kg = this.ctx.createGain(); kg.gain.value = F.key; v.ps.connect(kg); kg.connect(f.detune); }
    f.connect(v.out);
    return f;
  }
  spawn(t, pitch, vel) { const v = this.makeVoice(t, pitch, vel); if (v) this.voices.push(v); return v; }
  noteOn(t, pitch, vel = 0.8, opts = {}) {
    t = Math.max(t, this.ctx.currentTime);
    const d = this.def, mode = d.glideMode || 'off', slide = !!opts.slide, gt = Math.max(0, d.glide || 0);
    const tok = { pitch, voice: null };
    const from = this.last;
    const slideTime = gt || 0.06;
    if (d.mono) {
      const mv = this.mono;
      const alive = mv && !mv.dead;
      const held = alive && !mv.released && this.held.length > 0;
      const touching = alive && mv.released && mv.relT >= t - 1e-6;
      if ((held && mode !== 'off') || (slide && (held || touching))) {
        if (mv.released) mv.unrelease();
        mv.glide(t, pitch, slide ? slideTime : gt);
        mv.vel = vel; mv.tok = tok; tok.voice = mv;
      } else {
        if (alive) mv.kill(t);
        const v = this.spawn(t, pitch, vel);
        if (v) {
          if (from != null && ((mode === 'always' && gt > 0) || slide)) v.glideFrom(t, from, slide ? slideTime : gt);
          v.tok = tok; tok.voice = v;
        }
        this.mono = v;
      }
    } else {
      const v = this.spawn(t, pitch, vel);
      if (v) {
        if (from != null && (slide || (gt > 0 && (mode === 'always' || (mode === 'legato' && this.held.length > 0))))) v.glideFrom(t, from, slide ? slideTime : gt);
        v.tok = tok; tok.voice = v;
        const active = this.voices.filter(x => !x.released && !x.dead);
        if (active.length > (d.poly || 32)) active[0].kill(t);
      }
    }
    this.held.push(tok); this.last = pitch;
    return tok;
  }
  noteOff(t, tok) {
    if (!tok) return;
    t = Math.max(t, this.ctx.currentTime);
    const i = this.held.indexOf(tok); if (i >= 0) this.held.splice(i, 1);
    const v = tok.voice;
    if (!v || v.dead || v.tok !== tok) return;
    if (this.def.mono && v === this.mono && this.held.length) {
      const back = this.held[this.held.length - 1];
      v.glide(t, back.pitch, this.def.glideMode !== 'off' ? (this.def.glide || 0) : 0);
      v.tok = back; back.voice = v; this.last = back.pitch;
      return;
    }
    if (v.oneShot) return;
    if (this.pedal) { this.sustained.push(v); return; }
    v.release(t);
  }
  setPedal(t, on) {
    this.pedal = on;
    if (!on) { for (const v of this.sustained) if (!this.held.some(h => h.voice === v)) v.release(Math.max(t, this.ctx.currentTime)); this.sustained = []; }
  }
  allOff(t) {
    t = Math.max(t ?? 0, this.ctx.currentTime);
    for (const v of this.voices) v.kill(t);
    this.held = []; this.mono = null; this.sustained = []; this.pedal = false;
  }
  commit(before) {
    const keep = [];
    for (const v of this.voices) {
      if ((v.released || v.dead) && v.relT < before) { v.stop(); continue; }
      if (v.oneShot && v.end < before) { v.stop(); continue; }
      keep.push(v);
    }
    this.voices = keep;
  }
  dispose() {
    this.allOff(); this.commit(Infinity); this.teardownLfo();
    const b = this.bus; setTimeout(() => { try { b.disconnect(); } catch { /* */ } }, 200);
  }
}

class SynthInst extends Inst {
  setWave(o, w, slot = 0) { if (!slot && ['sine', 'square', 'sawtooth', 'triangle'].includes(w)) o.type = w; else o.setPeriodicWave(periodic(this.ctx, w, slot)); }
  makeVoice(t, pitch, vel) {
    const ctx = this.ctx, d = this.def, S = d.synth;
    const v = new Voice(this, t, pitch, vel);
    const f0 = this.freq(pitch);
    const filt = this.makeFilter(v, t, pitch, vel);
    const mix = ctx.createGain(); mix.connect(filt || v.out);
    const mk = (o, mult, target) => {
      const n = RW.clamp(o.uni | 0 || 1, 1, 7);
      const g = ctx.createGain(); g.gain.value = (o.level ?? 0.8) / Math.sqrt(n); g.connect(target);
      const list = [];
      for (let i = 0; i < n; i++) {
        const osc = ctx.createOscillator(); this.setWave(osc, o.wave, i);
        osc.frequency.value = f0 * mult;
        // Outer copies sit at ±spread; inner ones wander a little each note, so the beating never settles
        // into a regular pulse.
        const pos = n > 1 ? (i / (n - 1) - 0.5) * 2 : 0;
        const jit = n > 2 && i > 0 && i < n - 1 ? (Math.random() - 0.5) * 0.6 / (n - 1) : 0;
        osc.detune.value = (o.fine || 0) + (pos + jit) * (o.spread || 0);
        v.ps.connect(osc.detune); osc.connect(g); osc.start(t); v.srcs.push(osc); list.push(osc);
      }
      return list;
    };
    const m1 = Math.pow(2, (S.osc1.oct || 0) + (S.osc1.semi || 0) / 12), m2 = Math.pow(2, (S.osc2.oct || 0) + (S.osc2.semi || 0) / 12);
    const mode2 = S.osc2.mode || 'mix';
    if (mode2 === 'fm') {
      const car = mk(S.osc1, m1, mix);
      const mod = ctx.createOscillator(); this.setWave(mod, S.osc2.wave); mod.frequency.value = f0 * m1 * (S.osc2.ratio || 1);
      v.ps.connect(mod.detune);
      const mg = ctx.createGain(); mg.gain.value = 0; mod.connect(mg); car.forEach(c => mg.connect(c.frequency));
      const e = new Env(mg.gain, { a: 0.002, d: S.osc2.fmDecay || 0.5, s: S.osc2.fmSus ?? 0.2, r: 0.4 }, (S.osc2.depth || 1) * f0 * m1 * (0.4 + 0.6 * vel), 0);
      e.start(t); v.envs.push(e);
      mod.start(t); v.srcs.push(mod);
    } else if (mode2 === 'ring' && S.osc2.level > 0) {
      const ring = ctx.createGain(); ring.gain.value = 0; ring.connect(mix);
      mk(S.osc1, m1, ring); mk(S.osc2, m2, ring.gain);
    } else {
      if (S.osc1.level > 0) mk(S.osc1, m1, mix);
      if (S.osc2.level > 0) mk(S.osc2, m2, mix);
    }
    if (S.sub > 0) mk({ wave: 'sine', level: S.sub }, m1 / 2, mix);
    if (S.noise > 0) {
      const ns = ctx.createBufferSource(); ns.buffer = noiseBuffer(ctx); ns.loop = true;
      const ng = ctx.createGain(); ng.gain.value = S.noise * 0.5; ns.connect(ng); ng.connect(mix);
      ns.start(t, Math.random() * 1.5); v.srcs.push(ns);
    }
    const amp = new Env(v.out.gain, d.amp, this.velGain(vel)); amp.start(t); v.envs.push(amp);
    this.hookLfo(v, t, filt);
    return v;
  }
}

class SamplerInst extends Inst {
  constructor(ctx, def, out, offline) { super(ctx, def, out, offline); this.zones = []; this.ready = this.load(); }
  async load() {
    const d = this.def;
    try {
      if (d.kind === 'builtin') this.zones = RW.DSP.builtinZones(d.preset);
      else if (d.kind === 'sf2') {
        const sf = await RW.assets.getSF2(d.assetId);
        const pr = RW.SF2.findPreset(sf, d.bank ?? 0, d.program ?? 0);
        this.zones = pr ? await RW.SF2.loadZones(sf, pr.index) : [];
        this.sfMode = true; this.fill = !!d.fill;
      } else if (d.kind === 'sampler') {
        // Big SFZ libraries have hundreds of zones over many files: decode a few at a time.
        const src = d.zones || [], zs = new Array(src.length);
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(6, src.length) }, async () => {
          while (next < src.length) { const k = next++, z = src[k]; try { zs[k] = Object.assign({}, z, { buffer: await RW.assets.getBuffer(z.assetId) }); } catch (e) { console.warn(e); } }
        }));
        this.zones = zs.filter(Boolean);
        // Hand-built samplers stretch the nearest sample to unmapped keys; SFZ maps are exact.
        this.fill = !d.sfz;
      } else if (d.kind === 'drums') await this.loadPads();
    } catch (e) { console.warn(e); this.error = e.message; RW.bus.emit('inst-error', e.message); }
  }
  async loadPads() {
    const d = this.def, zs = [], cache = new Map();
    // Kits from a SoundFont: each pad plays one key (p.sound) of a drum preset (p.sf, or the kit's own preset).
    let sf = null;
    if (d.assetId) { try { sf = await RW.assets.getSF2(d.assetId); } catch (e) { console.warn(e); this.error = e.message; RW.bus.emit('inst-error', e.message); } }
    const presetZones = async ref => {
      if (!cache.has(ref)) { const [b, n] = ref.split(':').map(Number), pr = RW.SF2.findPreset(sf, b, n); cache.set(ref, pr ? await RW.SF2.loadZones(sf, pr.index) : []); }
      return cache.get(ref);
    };
    for (const p of d.pads || []) {
      let buf = null;
      if (p.assetId) { try { buf = await RW.assets.getBuffer(p.assetId); } catch { buf = null; } }
      else if (sf && !p.own) {
        const key = p.sound ?? p.pitch, hit = (await presetZones(p.sf || d.bank + ':' + d.program)).filter(z => key >= z.loKey && key <= z.hiKey);
        for (const z of hit) zs.push(Object.assign({}, z, { loKey: p.pitch, hiKey: p.pitch, fixed: true, tune: (key - z.root) * (z.scale ?? 100) + (z.tune || 0) + (p.tune || 0) * 100,
          gain: (z.gain ?? 1) * (p.gain ?? 1), pan: RW.clamp((z.pan || 0) + (p.pan || 0), -1, 1), oneShot: !z.loop, excl: p.choke ? 1000 + p.choke : z.excl || 0 }));
        if (hit.length) continue;
      }
      if (!buf) buf = RW.DSP.kitSound(d.kit || 'electro', p.sound ?? p.pitch);
      zs.push({ buffer: buf, loKey: p.pitch, hiKey: p.pitch, loVel: 0, hiVel: 127, root: p.pitch, fixed: true, tune: (p.tune || 0) * 100, gain: p.gain ?? 1, pan: p.pan || 0, oneShot: true, excl: p.choke ? 1000 + p.choke : 0 });
    }
    this.zones = zs;
  }
  pick(p, vel) {
    const v = Math.round(vel * 127);
    let zs = this.zones.filter(z => p >= z.loKey && p <= z.hiKey && v >= z.loVel && v <= z.hiVel);
    if (!zs.length) zs = this.zones.filter(z => p >= z.loKey && p <= z.hiKey);
    // SFZ round robins (seq_position) and random layers (lorand/hirand): one of them per note.
    if (zs.length > 1 && zs.some(z => z.seq || z.rand)) {
      const n = this.rr = (this.rr || 0) + 1, r = Math.random();
      const f = zs.filter(z => (!z.seq || (n - 1) % z.seq[1] === z.seq[0] - 1) && (!z.rand || (r >= z.rand[0] && r < z.rand[1])));
      zs = f.length ? f : [zs[0]];
    }
    if (!zs.length && this.fill && this.zones.length) {
      let best = null, bd = 1e9;
      for (const z of this.zones) { const dd = p < z.loKey ? z.loKey - p : p - z.hiKey; if (dd < bd) { bd = dd; best = z; } }
      zs = [best];
    }
    return zs;
  }
  makeVoice(t, pitch, vel) {
    const zs = this.pick(pitch, vel);
    if (!zs.length) return null;
    const ctx = this.ctx, d = this.def;
    const v = new Voice(this, t, pitch, vel);
    const filt = this.makeFilter(v, t, pitch, vel);
    const dest = filt || v.out;
    const fileEnv = this.sfMode ? d.useFileEnv !== false : d.kind === 'sampler' ? d.useFileEnv === true : d.kind === 'drums' && d.useFileEnv === true && zs.some(z => z.env);
    let natEnd = t, maxRel = 0.05;
    for (const z of zs) {
      if (!z.buffer) continue;
      if (z.excl) { for (const o of this.voices) if (o.excl === z.excl && !o.dead) o.kill(t); v.excl = z.excl; }
      // SFZ group / off_by: this zone's group silences voices that are "off by" it (open/closed hi-hat).
      if (z.grp) for (const o of this.voices) if (o.offBy === z.grp && !o.dead && o !== v) o.kill(t);
      if (z.offBy) v.offBy = z.offBy;
      const src = ctx.createBufferSource(); src.buffer = z.buffer;
      let cents;
      if (z.fixed) cents = z.tune || 0;
      else if (z.scale != null && z.scale !== 100) cents = (pitch + (d.transpose || 0) - z.root) * z.scale + (z.tune || 0) + (d.fine || 0);
      else cents = 1200 * Math.log2(this.freq(pitch) / (440 * Math.pow(2, (z.root - 69) / 12))) + (z.tune || 0);
      const rate = Math.pow(2, cents / 1200);
      src.playbackRate.value = rate;
      if (!z.fixed) v.ps.connect(src.detune);
      const lg = ctx.createGain();
      const zg = z.gain ?? 1;
      if (fileEnv && z.env) { const e = new Env(lg.gain, z.env, zg); e.start(t); v.envs.push(e); maxRel = Math.max(maxRel, z.env.r); } else lg.gain.value = zg;
      src.connect(lg);
      let node = lg;
      if (z.pan) { const pn = ctx.createStereoPanner(); pn.pan.value = z.pan; lg.connect(pn); node = pn; }
      node.connect(dest);
      const off = RW.clamp(z.offset || 0, 0, z.buffer.duration - 0.001);
      const endT = z.endTime && z.endTime > off ? Math.min(z.endTime, z.buffer.duration) : z.buffer.duration;
      if (z.loop && !z.oneShot && z.loopEnd > z.loopStart) {
        src.loop = true; src.loopStart = z.loopStart; src.loopEnd = Math.min(z.loopEnd, z.buffer.duration);
        src.start(t, off); natEnd = Infinity;
      } else {
        src.start(t, off, endT - off);
        natEnd = Math.max(natEnd, t + (endT - off) / rate + 0.02);
      }
      v.srcs.push(src);
    }
    v.oneShot = zs.every(z => z.oneShot);
    v.natEnd = natEnd;
    if (fileEnv) { const e = new Env(v.out.gain, { a: 0.001, d: 1, s: 1, r: maxRel * 2 }, this.velGain(vel)); e.start(t); v.envs.push(e); }
    else { const e = new Env(v.out.gain, d.amp, this.velGain(vel)); e.start(t); v.envs.push(e); }
    if (v.oneShot) v.end = natEnd;
    this.hookLfo(v, t, filt);
    return v;
  }
}

RW.createInstrument = (ctx, def, out, offline) => {
  const d = RW.normalizeDef(def);
  return d.kind === 'synth' ? new SynthInst(ctx, d, out, offline) : new SamplerInst(ctx, d, out, offline);
};
})();
