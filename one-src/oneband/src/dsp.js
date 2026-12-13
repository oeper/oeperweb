/* oneBand — offline DSP: built-in sounds, impulse responses, pitch detection, MIDI files */
(() => {
'use strict';
const RW = window.RW;
const DSP = RW.DSP = {};
const SR = 44100;
const TAU = Math.PI * 2;

const rng = seed => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 * 2 - 1; };
function biquad(x, type, f, q = 0.707) {
  const w = TAU * Math.min(f, SR * 0.45) / SR, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2; const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
  if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const xi = x[i]; const y = B0 * xi + B1 * x1 + B2 * x2 - A1 * y1 - A2 * y2; x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
const normalize = (x, peak = 0.9) => { let m = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } if (m > 0) { const g = peak / m; for (let i = 0; i < x.length; i++) x[i] *= g; } return x; };
const fadeEnd = (x, ms = 30) => { const n = Math.min(x.length, Math.floor(SR * ms / 1000)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; };
const toBuffer = (data) => { const b = RW.audioCtx().createBuffer(1, data.length, SR); b.getChannelData(0).set(data); return b; };
const noise = (n, seed) => { const r = rng(seed), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r(); return o; };

/* ---------- drums ---------- */
function metal(n, mult, seed) {
  const fr = [205.3, 304.4, 369.6, 522.7, 540, 800].map(f => f * mult);
  const o = new Float32Array(n); const ph = fr.map(() => 0);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 6; k++) { ph[k] += fr[k] / SR; s += (ph[k] % 1) < 0.5 ? 1 : -1; } o[i] = s / 6; }
  const nz = noise(n, seed); for (let i = 0; i < n; i++) o[i] = o[i] * 0.6 + nz[i] * 0.4;
  return o;
}
const DRUMS = {
  kick808(v) {
    const n = Math.floor(SR * 1.2), o = new Float32Array(n); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; const f = 46 + 120 * Math.exp(-t * 30); ph += TAU * f / SR; const env = Math.exp(-t * (v === 'lofi' ? 4 : 2.6)) * Math.min(1, t / 0.002); o[i] = Math.tanh(1.8 * Math.sin(ph) * env); }
    const c = noise(Math.floor(SR * 0.004), 3); for (let i = 0; i < c.length; i++) o[i] += c[i] * 0.25 * (1 - i / c.length);
    return o;
  },
  kick() {
    const n = Math.floor(SR * 0.55), o = new Float32Array(n); let ph = 0;
    const nz = biquad(noise(n, 7), 'lp', 3000);
    for (let i = 0; i < n; i++) { const t = i / SR; const f = 50 + 95 * Math.exp(-t * 38); ph += TAU * f / SR; o[i] = Math.tanh(1.4 * Math.sin(ph) * Math.exp(-t * 8.5)) + nz[i] * Math.exp(-t * 220) * 0.6; }
    return o;
  },
  snare(v) {
    const n = Math.floor(SR * 0.4), o = new Float32Array(n);
    const nz = biquad(biquad(noise(n, 11), 'hp', v === 'electro' ? 1800 : 1200), 'lp', 9000);
    const dec = v === 'electro' ? 18 : 12;
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] = Math.sin(TAU * 185 * t) * Math.exp(-t * 24) * 0.55 + Math.sin(TAU * 330 * t) * Math.exp(-t * 30) * 0.3 + nz[i] * Math.exp(-t * dec) * 0.8; }
    return o;
  },
  clap() {
    const n = Math.floor(SR * 0.45), o = biquad(biquad(noise(n, 23), 'bp', 1150, 1.1), 'hp', 600);
    for (let i = 0; i < n; i++) { const t = i / SR; let e; if (t < 0.035) { const k = (t % 0.0115) / 0.0115; e = Math.exp(-k * 7); } else e = Math.exp(-(t - 0.035) * 13); o[i] *= e; }
    return o;
  },
  hatC() { const n = Math.floor(SR * 0.12), o = biquad(biquad(metal(n, 1.6, 31), 'bp', 10000, 0.9), 'hp', 7000); for (let i = 0; i < n; i++) o[i] *= Math.exp(-i / SR * 48); return o; },
  hatO() { const n = Math.floor(SR * 0.7), o = biquad(biquad(metal(n, 1.6, 37), 'bp', 10000, 0.9), 'hp', 7000); for (let i = 0; i < n; i++) o[i] *= Math.exp(-i / SR * 5.5); return o; },
  tom(v, f0) {
    const n = Math.floor(SR * 0.7), o = new Float32Array(n); let ph = 0; const nz = biquad(noise(n, 41), 'lp', 2500);
    for (let i = 0; i < n; i++) { const t = i / SR; const f = f0 * (1 + 0.55 * Math.exp(-t * 18)); ph += TAU * f / SR; o[i] = Math.sin(ph) * Math.exp(-t * 6.5) + nz[i] * Math.exp(-t * 60) * 0.25; }
    return o;
  },
  crash() { const n = Math.floor(SR * 2.2), o = biquad(metal(n, 2.4, 51), 'hp', 4500); const nz = biquad(noise(n, 53), 'hp', 5000); for (let i = 0; i < n; i++) { const t = i / SR; o[i] = (o[i] * 0.5 + nz[i] * 0.7) * Math.exp(-t * 2.1) * Math.min(1, t / 0.003); } return o; },
  ride() { const n = Math.floor(SR * 1.8), o = biquad(metal(n, 3.1, 61), 'hp', 6000); for (let i = 0; i < n; i++) { const t = i / SR; o[i] = (o[i] * 0.55 + Math.sin(TAU * 3150 * t) * 0.18 * Math.exp(-t * 6)) * Math.exp(-t * 2.4); } return o; },
  rim() { const n = Math.floor(SR * 0.09), o = biquad(noise(n, 71), 'bp', 1700, 3); for (let i = 0; i < n; i++) { const t = i / SR; o[i] = o[i] * Math.exp(-t * 90) + Math.sin(TAU * 820 * t) * Math.exp(-t * 70) * 0.7; } return o; },
  cowbell() { const n = Math.floor(SR * 0.5), o = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; const s = ((t * 540) % 1 < 0.5 ? 1 : -1) + ((t * 800) % 1 < 0.5 ? 1 : -1); o[i] = s * (Math.exp(-t * 14) * 0.7 + Math.exp(-t * 4) * 0.3); } return biquad(o, 'bp', 900, 1.6); },
  shaker() { const n = Math.floor(SR * 0.16), o = biquad(noise(n, 81), 'hp', 6000); for (let i = 0; i < n; i++) { const t = i / SR; o[i] *= t < 0.015 ? t / 0.015 : Math.exp(-(t - 0.015) * 32); } return o; },
};
const KIT_MAP = {
  35: (v) => v === 'electro' ? DRUMS.kick() : DRUMS.kick808(v), 36: v => v === 'electro' ? DRUMS.kick808(v) : DRUMS.kick(),
  37: DRUMS.rim, 38: DRUMS.snare, 39: DRUMS.clap, 42: DRUMS.hatC, 44: DRUMS.hatC, 46: DRUMS.hatO,
  41: v => DRUMS.tom(v, v === 'electro' ? 80 : 95), 45: v => DRUMS.tom(v, v === 'electro' ? 120 : 140), 48: v => DRUMS.tom(v, v === 'electro' ? 170 : 195),
  49: DRUMS.crash, 51: DRUMS.ride, 56: DRUMS.cowbell, 70: DRUMS.shaker,
};
const kitCache = new Map();
DSP.kitSound = (kit, pitch) => {
  const key = kit + ':' + pitch;
  if (kitCache.has(key)) return kitCache.get(key);
  const f = KIT_MAP[pitch] || KIT_MAP[38];
  let d = f(kit);
  if (kit === 'lofi') { // crunchy: lowpass, sample-and-hold, 8-bit
    biquad(d, 'lp', 5200);
    for (let i = 0; i < d.length; i++) { const j = i - (i % 3); d[i] = Math.round(d[j] * 48) / 48; }
  }
  d = normalize(fadeEnd(d, 10), 0.85);
  const b = toBuffer(d);
  kitCache.set(key, b);
  return b;
};
RW.DRUM_PADS = [
  { pitch: 36, name: 'Kick' }, { pitch: 38, name: 'Snare' }, { pitch: 39, name: 'Clap' }, { pitch: 37, name: 'Rim' },
  { pitch: 42, name: 'Closed Hat', choke: 1 }, { pitch: 46, name: 'Open Hat', choke: 1 }, { pitch: 41, name: 'Low Tom' },
  { pitch: 45, name: 'Mid Tom' }, { pitch: 48, name: 'High Tom' }, { pitch: 49, name: 'Crash' }, { pitch: 51, name: 'Ride' },
  { pitch: 56, name: 'Cowbell' }, { pitch: 70, name: 'Shaker' }, { pitch: 35, name: 'Kick 2' },
];

/* ---------- pitched built-ins (rendered once, then played by the sampler) ---------- */
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function renderPiano(midi) {
  const f = mtof(midi);
  const dur = RW.clamp(1.5 + (96 - midi) * 0.055, 1.2, 5);
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  const B = 0.00006 * Math.pow(2, (midi - 21) / 16);
  const base = RW.clamp(5 - (midi - 21) * 0.05, 0.45, 5);
  for (let k = 1; k <= 26; k++) {
    const fk = f * k * Math.sqrt(1 + B * k * k);
    if (fk > 15000) break;
    let amp = (Math.abs(Math.sin(Math.PI * k * 0.121)) + 0.08) / Math.pow(k, 0.9);
    amp /= 1 + Math.pow(fk / 3800, 2);
    const d1 = base / (1 + 0.45 * (k - 1)), d2 = d1 * 3.2;
    for (const det of [0, 0.0009 + 0.00005 * k]) {
      const w = TAU * fk * (1 + det) / SR, c = 2 * Math.cos(w);
      let y1 = Math.sin(-w), y2 = Math.sin(-2 * w);
      const e1 = Math.exp(-1 / (d1 * SR)), e2 = Math.exp(-1 / (d2 * SR));
      let g1 = 0.36 * amp, g2 = 0.14 * amp;
      for (let i = 0; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; out[i] += y * (g1 + g2); g1 *= e1; g2 *= e2; }
    }
  }
  const hn = Math.floor(SR * 0.03), hz = biquad(noise(hn, midi), 'lp', 1800 + midi * 25);
  for (let i = 0; i < hn; i++) out[i] += hz[i] * 0.05 * (1 - i / hn);
  for (let i = 0; i < 90; i++) out[i] *= i / 90;
  return normalize(fadeEnd(out, 60), 0.8);
}
function renderKS(midi, { t60 = 3, bright = 0.6, dur = 3, seed = 5, lp = 6000, pick = 0.18 } = {}) {
  const f = mtof(midi);
  // The loop below averages y[n-N] and y[n-N+1], so one period is N - 0.5 samples.
  const N = Math.max(2, Math.round(SR / f + 0.5));
  const fAct = SR / (N - 0.5);
  const d = new Float32Array(N); const r = rng(seed + midi);
  let y = 0;
  for (let i = 0; i < N; i++) { y += bright * (r() - y); d[i] = y; }
  const pk = Math.max(1, Math.round(N * pick)); const tmp = d.slice();
  for (let i = 0; i < N; i++) d[i] = tmp[i] - 0.7 * tmp[(i + pk) % N];
  const rho = Math.min(0.99995, Math.pow(0.001, 1 / (fAct * t60)) / Math.max(0.5, Math.cos(Math.PI * fAct / SR)));
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  let idx = 0;
  for (let i = 0; i < n; i++) { const a = d[idx], b = d[(idx + 1) % N]; out[i] = a; d[idx] = rho * 0.5 * (a + b); idx = (idx + 1) % N; }
  biquad(out, 'lp', lp); biquad(out, 'hp', 40);
  for (let i = 0; i < 40; i++) out[i] *= i / 40;
  return { data: normalize(fadeEnd(out, 50), 0.8), tune: -1200 * Math.log2(fAct / f) };
}
function renderModal(midi, ratios, amps, decays, dur, mallet = 0.25) {
  const f = mtof(midi), n = Math.floor(dur * SR), out = new Float32Array(n);
  ratios.forEach((ra, k) => {
    const fk = f * ra; if (fk > 16000) return;
    const w = TAU * fk / SR, e = Math.exp(-1 / (decays[k] * SR)); let g = amps[k];
    for (let i = 0; i < n; i++) { out[i] += Math.sin(w * i) * g; g *= e; }
  });
  const mn = Math.floor(SR * 0.006), mz = biquad(noise(mn, midi + 99), 'lp', 4000);
  for (let i = 0; i < mn; i++) out[i] += mz[i] * mallet * (1 - i / mn);
  for (let i = 0; i < 30; i++) out[i] *= i / 30;
  return normalize(fadeEnd(out, 40), 0.8);
}
function render808(midi) {
  const f = mtof(midi), n = Math.floor(SR * 3), out = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * f * (1 + 0.6 * Math.exp(-t * 40)) / SR; out[i] = Math.tanh(1.5 * Math.sin(ph)) * Math.min(1, t / 0.003) * Math.exp(-t * 0.5); }
  return normalize(fadeEnd(out, 80), 0.85);
}
const BUILTINS = {
  piano: { label: 'Grand Piano', roots: range(21, 108, 4), render: m => ({ data: renderPiano(m) }) },
  guitar: { label: 'Nylon Guitar', roots: range(40, 88, 4), render: m => renderKS(m, { t60: 2.6, bright: 0.45, dur: 3, lp: 5200, pick: 0.15 }) },
  electric: { label: 'Clean Electric', roots: range(40, 88, 4), render: m => renderKS(m, { t60: 4, bright: 0.85, dur: 3.5, lp: 7000, pick: 0.25, seed: 9 }) },
  bass: { label: 'Picked Bass', roots: range(28, 64, 4), render: m => renderKS(m, { t60: 3, bright: 0.35, dur: 3, lp: 2600, pick: 0.2, seed: 13 }) },
  marimba: { label: 'Marimba', roots: range(45, 96, 6), render: m => ({ data: renderModal(m, [1, 3.93, 9.2], [1, 0.3, 0.1], [0.6 * Math.pow(2, (60 - m) / 24), 0.18, 0.06], 1.6, 0.35) }) },
  musicbox: { label: 'Music Box', roots: range(60, 108, 6), render: m => ({ data: renderModal(m, [1, 2, 3.01, 5.42], [1, 0.25, 0.12, 0.1], [1.4, 0.6, 0.3, 0.15], 2.2, 0.15) }) },
  sub808: { label: '808 Bass', roots: [24, 31, 38, 45], render: m => ({ data: render808(m) }) },
};
function range(a, b, s) { const o = []; for (let i = a; i <= b; i += s) o.push(i); return o; }
const builtinCache = new Map();
DSP.builtinZones = name => {
  if (builtinCache.has(name)) return builtinCache.get(name);
  const B = BUILTINS[name] || BUILTINS.piano;
  const roots = B.roots;
  const zones = roots.map((root, i) => {
    const r = B.render(root);
    const lo = i === 0 ? 0 : Math.floor((roots[i - 1] + root) / 2) + 1;
    const hi = i === roots.length - 1 ? 127 : Math.floor((root + roots[i + 1]) / 2);
    return { buffer: toBuffer(r.data), root, tune: r.tune || 0, loKey: lo, hiKey: hi, loVel: 0, hiVel: 127, gain: 1, pan: 0 };
  });
  builtinCache.set(name, zones);
  return zones;
};
DSP.BUILTINS = BUILTINS;

/* ---------- reverb impulse ---------- */
DSP.impulse = (ctx, seconds, damp = 0.5) => {
  const sr = ctx.sampleRate, n = Math.max(1, Math.floor(sr * seconds));
  const b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), r = rng(1234 + c * 77);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const k = 0.15 + 0.85 * (1 - damp * t);
      lp += k * (r() - lp);
      d[i] = lp * Math.pow(1 - t, 2.2) * (i < sr * 0.004 ? i / (sr * 0.004) : 1);
    }
  }
  return b;
};

/* ---------- pitch detection (YIN) for auto root notes ---------- */
DSP.detectPitch = buf => {
  const d = buf.getChannelData(0), sr = buf.sampleRate;
  const W = 4096, maxTau = Math.min(2048, Math.floor(sr / 40)), minTau = Math.floor(sr / 2000);
  if (d.length < W + maxTau) return null;
  // pick the loudest window after the attack
  let best = 0, bestE = -1;
  for (let s = Math.floor(sr * 0.05); s + W + maxTau < d.length && s < sr * 2; s += 1024) {
    let e = 0; for (let i = s; i < s + W; i += 4) e += d[i] * d[i];
    if (e > bestE) { bestE = e; best = s; }
  }
  if (bestE <= 1e-6) return null;
  const df = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) { let s = 0; for (let i = 0; i < W; i++) { const x = d[best + i] - d[best + i + tau]; s += x * x; } df[tau] = s; }
  let run = 0; const cm = new Float32Array(maxTau + 1); cm[0] = 1;
  for (let tau = 1; tau <= maxTau; tau++) { run += df[tau]; cm[tau] = df[tau] * tau / (run || 1); }
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) if (cm[t] < 0.15) { while (t + 1 <= maxTau && cm[t + 1] < cm[t]) t++; tau = t; break; }
  if (tau < 0) { let m = 1; for (let t = minTau; t <= maxTau; t++) if (cm[t] < m) { m = cm[t]; tau = t; } if (m > 0.35) return null; }
  const a = cm[tau - 1] || cm[tau], b = cm[tau], c = cm[tau + 1] || cm[tau];
  const den = a + c - 2 * b; const shift = den ? (a - c) / (2 * den) : 0;
  const f = sr / (tau + shift);
  const midi = 69 + 12 * Math.log2(f / 440);
  return { freq: f, midi, note: Math.round(midi), cents: Math.round((midi - Math.round(midi)) * 100) };
};
// Transient detection for "slice to keys"
DSP.transients = (buf, max = 16) => {
  const d = buf.getChannelData(0), sr = buf.sampleRate, hop = 512;
  const env = [];
  for (let i = 0; i + hop < d.length; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += d[j] * d[j]; env.push(Math.sqrt(e / hop)); }
  const flux = env.map((e, i) => Math.max(0, e - (env[i - 1] || 0)));
  const mean = flux.reduce((s, x) => s + x, 0) / (flux.length || 1);
  const cands = [];
  for (let i = 1; i < flux.length - 1; i++) if (flux[i] > mean * 3 && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1]) cands.push({ t: i * hop / sr, s: flux[i] });
  cands.sort((a, b) => b.s - a.s);
  const picked = [];
  for (const c of cands) { if (picked.every(p => Math.abs(p - c.t) > 0.06)) picked.push(c.t); if (picked.length >= max) break; }
  if (!picked.some(p => p < 0.03)) picked.push(0);
  return picked.sort((a, b) => a - b).slice(0, max);
};

/* ---------- Standard MIDI files ---------- */
DSP.readMidi = ab => {
  const d = new Uint8Array(ab); let p = 0;
  const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d[p + i]); p += n; return s; };
  const u32 = () => { const v = (d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3]) >>> 0; p += 4; return v; };
  const u16 = () => { const v = d[p] << 8 | d[p + 1]; p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = d[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80 && p < d.length); return v; };
  if (str(4) !== 'MThd') throw new Error('This is not a MIDI file.');
  const hl = u32(); u16(); const ntr = u16(); const div = u16(); p += hl - 6;
  if (div & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported.');
  const ppq = div || 480;
  let bpm = 120, sig = [4, 4], hasTempo = false, hasSig = false;
  const tracks = [], chProg = {}; // chProg: program of a channel set in another track (common in format 1 files)
  for (let t = 0; t < ntr && p < d.length; t++) {
    if (str(4) !== 'MTrk') break;
    const len = u32(), end = p + len;
    let tick = 0, rs = 0, name = '';
    const chans = {}; const open = {};
    const ch = c => chans[c] || (chans[c] = { channel: c, program: null, bank: 0, cur: null, curBank: 0, notes: [] });
    while (p < end) {
      tick += vlq();
      let st = d[p];
      if (st & 0x80) { p++; rs = st < 0xf0 ? st : rs; } else st = rs;
      if (st === 0xff) {
        const type = d[p++], l = vlq(), s = p;
        if (type === 0x51 && l === 3) { if (!hasTempo || tick === 0) bpm = Math.round(60000000 / (d[s] << 16 | d[s + 1] << 8 | d[s + 2]) * 100) / 100; hasTempo = true; }
        else if (type === 0x58 && l >= 2) { if (!hasSig || tick === 0) sig = [d[s], Math.pow(2, d[s + 1])]; hasSig = true; }
        else if (type === 0x03) { name = ''; for (let i = 0; i < l; i++) name += String.fromCharCode(d[s + i]); }
        p = s + l;
      } else if (st === 0xf0 || st === 0xf7) { p += vlq(); }
      else {
        const type = st & 0xf0, c = st & 0x0f;
        const a = d[p++], b = (type === 0xc0 || type === 0xd0) ? 0 : d[p++];
        const key = c * 128 + a;
        if (type === 0x90 && b > 0) { const k = ch(c); if (k.program == null && k.cur != null) { k.program = k.cur; k.bank = k.curBank; } (open[key] || (open[key] = [])).push({ t: tick, v: b }); }
        else if (type === 0x80 || type === 0x90) {
          const o = open[key] && open[key].shift();
          if (o) ch(c).notes.push({ p: a, t: o.t / ppq, d: Math.max(1 / 64, (tick - o.t) / ppq), v: Math.round(o.v / 127 * 100) / 100 });
        } else if (type === 0xb0 && (a === 0 || a === 32)) { if (a === 0 || !ch(c).curBank) ch(c).curBank = b; }
        else if (type === 0xc0) { const k = ch(c); k.cur = a; if (!chProg[c]) chProg[c] = { program: a, bank: k.curBank }; }
      }
    }
    p = end;
    for (const c of Object.values(chans)) if (c.notes.length) tracks.push({ name: name || ('Track ' + (tracks.length + 1)), channel: c.channel, program: c.program, bank: c.bank, notes: c.notes });
  }
  for (const t of tracks) { const g = chProg[t.channel]; t.hasProgram = t.program != null || !!g; if (t.program == null) { t.program = g ? g.program : 0; t.bank = g ? g.bank : 0; } }
  return { bpm, sig, tracks, hasTempo, hasSig };
};
DSP.writeMidi = (P, tracks) => {
  const ppq = 480; const out = [];
  const bytes = arr => { for (let i = 0; i < arr.length; i++) out.push(arr[i]); };
  const vlq = v => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
  const chunk = (id, data) => { bytes([...id].map(c => c.charCodeAt(0))); const l = data.length; bytes([l >>> 24 & 255, l >>> 16 & 255, l >>> 8 & 255, l & 255]); bytes(data); };
  const head = [0, 1, 0, tracks.length + 1, ppq >> 8, ppq & 255];
  chunk('MThd', head);
  const us = Math.round(60000000 / P.bpm);
  const t0 = [0, 0xff, 0x51, 3, us >> 16 & 255, us >> 8 & 255, us & 255, 0, 0xff, 0x58, 4, P.sig[0], Math.round(Math.log2(P.sig[1])), 24, 8, 0, 0xff, 0x2f, 0];
  chunk('MTrk', t0);
  let nextCh = 0;
  tracks.forEach(tr => {
    // Channel 10 (index 9) is reserved for drums; melodic tracks take the other 15 in turn.
    let ch = 9;
    if (!tr.drums) { ch = nextCh % 15; if (ch >= 9) ch++; nextCh++; }
    const evs = [];
    for (const n of tr.notes) {
      const s = Math.round(n.t * ppq), e = Math.max(s + 1, Math.round((n.t + n.d) * ppq));
      evs.push({ t: s, b: [0x90 | ch, RW.clamp(n.p, 0, 127), RW.clamp(Math.round(n.v * 127), 1, 127)] });
      evs.push({ t: e, b: [0x80 | ch, RW.clamp(n.p, 0, 127), 0], off: 1 });
    }
    evs.sort((a, b) => a.t - b.t || (b.off || 0) - (a.off || 0));
    const data = [0, 0xff, 0x03, ...vlq(tr.name.length), ...[...tr.name].map(c => c.charCodeAt(0) & 127)];
    let last = 0;
    for (const e of evs) { data.push(...vlq(e.t - last), ...e.b); last = e.t; }
    data.push(0, 0xff, 0x2f, 0);
    chunk('MTrk', data);
  });
  return new Uint8Array(out);
};
// General MIDI program -> a sensible built-in sound
DSP.gmToPreset = prog => {
  if (prog < 8) return { builtin: 'piano' };
  if (prog < 16) return { builtin: prog === 12 || prog === 13 ? 'marimba' : 'musicbox' };
  if (prog < 24) return { synth: 'Organ' };
  if (prog < 26) return { builtin: 'guitar' };
  if (prog < 32) return { builtin: 'electric' };
  if (prog < 40) return prog === 38 || prog === 39 ? { synth: 'Acid Bass' } : { builtin: 'bass' };
  if (prog < 56) return { synth: 'Strings' };
  if (prog < 64) return { synth: 'Brass' };
  if (prog < 80) return { synth: 'Square Lead' };
  if (prog < 88) return { synth: 'Saw Lead' };
  if (prog < 96) return { synth: 'Warm Pad' };
  return { synth: 'Bell' };
};

/* ---------- song analysis: tempo and key ---------- */
// Mono mix of an AudioBuffer, decimated by an integer factor (box filter), at most maxSec long.
function monoDecimated(buf, factor, maxSec = 600) {
  const n = Math.min(buf.length, Math.floor(maxSec * buf.sampleRate));
  const m = Math.floor(n / factor), out = new Float32Array(m), chs = buf.numberOfChannels, g = 1 / (factor * chs);
  for (let c = 0; c < chs; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0, j = 0; i < m; i++) { let s = 0; for (let k = 0; k < factor; k++) s += d[j++]; out[i] += s * g; }
  }
  return out;
}
// Onset strength at `fps` frames per second: rectified rise of compressed energy in a low band (kicks, bass) and a high band (hats, snares, attacks).
function onsetEnvelope(buf, fps) {
  const factor = Math.max(1, Math.round(buf.sampleRate / 11025)), sr = buf.sampleRate / factor;
  const x = monoDecimated(buf, factor), hop = sr / fps, frames = Math.floor(x.length / hop);
  const lo = new Float32Array(frames), hi = new Float32Array(frames);
  const a = Math.exp(-2 * Math.PI * 150 / sr);
  let lp = 0, prev = 0, el = 0, eh = 0, f = 0, next = hop;
  for (let i = 0; i < x.length && f < frames; i++) {
    lp = a * lp + (1 - a) * x[i]; const hp = x[i] - prev; prev = x[i];
    el += lp * lp; eh += hp * hp;
    if (i + 1 >= next) { lo[f] = el; hi[f] = eh; el = eh = 0; f++; next += hop; }
  }
  const env = new Float32Array(frames);
  for (const band of [lo, hi]) {
    let mean = 0; for (let i = 0; i < frames; i++) mean += band[i]; mean = mean / frames || 1e-12;
    let pl = 0;
    for (let i = 0; i < frames; i++) { const L = Math.log(1 + 100 * band[i] / mean); if (i) env[i] += Math.max(0, L - pl); pl = L; }
  }
  // remove the slow trend (~0.4 s window) and normalise, so every stem counts about the same
  const w = Math.max(1, Math.round(fps * 0.2)), out = new Float32Array(frames);
  let run = 0; const cs = new Float64Array(frames + 1);
  for (let i = 0; i < frames; i++) { run += env[i]; cs[i + 1] = run; }
  let sum = 0, sq = 0;
  for (let i = 0; i < frames; i++) { const s0 = Math.max(0, i - w), s1 = Math.min(frames, i + w + 1); const v = Math.max(0, env[i] - (cs[s1] - cs[s0]) / (s1 - s0)); out[i] = v; sum += v; sq += v * v; }
  const sd = Math.sqrt(Math.max(1e-12, sq / frames - (sum / frames) ** 2));
  for (let i = 0; i < frames; i++) out[i] /= sd;
  return out;
}
DSP.onsetEnvelope = onsetEnvelope;
// Tempo in BPM from one or more time-aligned buffers (stems or a mixdown). Returns { bpm, confidence } or null.
DSP.detectTempo = (buffers, opts = {}) => {
  const fps = 100;
  let env = null;
  for (const b of buffers) {
    if (!b || b.duration < 4) continue;
    const e = onsetEnvelope(b, fps);
    if (!env) env = e; else { const n = Math.min(env.length, e.length); const s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = env[i] + e[i]; env = s; }
  }
  return env ? DSP.tempoFromEnvelope(env, fps, opts) : null;
};
DSP.tempoFromEnvelope = (env, fps, { min = 60, max = 200, weights = [1, 1, 1, 1, 0.8, 0.8, 0.6, 0.6], half = 0.25, center = 120, width = 1 } = {}) => {
  if (env.length < fps * 4) return null;
  const N = env.length, maxLag = Math.min(N - 1, Math.ceil(16 * 60 * fps / min) + 2), A = new Float64Array(maxLag + 2);
  for (let l = 1; l <= maxLag; l++) { let s = 0; for (let i = l; i < N; i++) s += env[i] * env[i - l]; A[l] = s / (N - l); }
  const at = x => { const i = Math.floor(x), f = x - i; return i + 1 > maxLag ? NaN : A[i] * (1 - f) + A[i + 1] * f; };
  // How strongly onsets repeat at whole-beat lags (plus a little credit for half-beat subdivisions).
  const comb = (bpm, ws) => { const per = 60 * fps / bpm; let s = 0, wt = 0; ws.forEach((w, k) => { const v = at(per * (k + 1)); if (!Number.isNaN(v)) { s += w * v; wt += w; } }); return wt ? s / wt : 0; };
  const scoreOf = bpm => comb(bpm, weights) + half * (at(30 * fps / bpm) || 0);
  let best = min, bestS = -Infinity; const all = [];
  for (let bpm = min; bpm <= max + 1e-9; bpm += 0.1) {
    const s = scoreOf(bpm) * Math.exp(-0.5 * Math.pow(Math.log2(bpm / center) / width, 2)); all.push(s);
    if (s > bestS) { bestS = s; best = bpm; }
  }
  // Refine around the winner with many beat multiples: the error shrinks as the lag grows.
  const many = Array.from({ length: 16 }, () => 1);
  let fine = best, fineS = -Infinity;
  for (let bpm = best * 0.985; bpm <= best * 1.015; bpm += 0.01) { const s = comb(bpm, many); if (s > fineS) { fineS = s; fine = bpm; } }
  all.sort((a, b) => a - b);
  const median = all[all.length >> 1] || 1e-9;
  let bpm = Math.round(fine * 100) / 100;
  if (Math.abs(bpm - Math.round(bpm)) < 0.3) bpm = Math.round(bpm);
  return { bpm, confidence: Math.max(0, Math.min(1, (bestS / median - 1) / 2)) };
};
// Krumhansl–Kessler key profiles
const KEY_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KEY_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
// Key from audio (pitched parts only, not drums) and/or MIDI notes. Returns { key: 0-11, scale: 'major'|'minor', confidence } or null.
// Bass notes and the opening/closing of the song count extra: they usually sit on the home chord, which separates
// a minor key from its relative major (A minor vs C major share every note).
DSP.detectKey = ({ buffers = [], notes = [] } = {}, { bassWeight = 1.5, edgeWeight = 2, edge = 0.1 } = {}) => {
  const chroma = new Float64Array(12);
  const addNorm = c => { let t = 0; for (const v of c) t += v; if (t > 0) for (let i = 0; i < 12; i++) chroma[i] += c[i] / t; };
  if (notes.length) {
    const c = new Float64Array(12); let end = 0; for (const n of notes) end = Math.max(end, n.t + n.d);
    for (const n of notes) { const w = (n.p < 55 ? bassWeight : 1) * (n.t < end * edge || n.t > end * (1 - edge) ? edgeWeight : 1); c[((n.p % 12) + 12) % 12] += n.d * (n.v ?? 0.8) * w; }
    addNorm(c);
  }
  const bufs = buffers.filter(b => b && b.duration > 2);
  if (bufs.length) {
    const sr0 = bufs[0].sampleRate, factor = Math.max(1, Math.round(sr0 / 5512)), sr = sr0 / factor;
    let x = null;
    for (const b of bufs) { const m = monoDecimated(b, factor); if (!x) x = m; else { const n = Math.max(x.length, m.length), s = new Float32Array(n); s.set(x); for (let i = 0; i < m.length; i++) s[i] += m[i]; x = s; } }
    const N = 4096, frames = Math.min(160, Math.floor(x.length / N));
    if (frames > 0) {
      const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
      const coef = []; for (let m = 36; m < 84; m++) coef.push(2 * Math.cos(2 * Math.PI * (440 * Math.pow(2, (m - 69) / 12)) / sr));
      const step = (x.length - N) / Math.max(1, frames - 1), c = new Float64Array(12), fr = new Float32Array(N);
      for (let k = 0; k < frames; k++) {
        const o = Math.floor(k * step); let e = 0;
        for (let i = 0; i < N; i++) { const v = x[o + i] * win[i]; fr[i] = v; e += v * v; }
        if (e < 1e-6) continue;
        const up = new Float64Array(12), lo = new Float64Array(12); let mu = 0, ml = 0;
        for (let j = 0; j < coef.length; j++) {
          const cf = coef[j]; let s1 = 0, s2 = 0;
          for (let i = 0; i < N; i++) { const s0 = fr[i] + cf * s1 - s2; s2 = s1; s1 = s0; }
          const mag = Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - cf * s1 * s2));
          if (j + 36 < 55) { lo[(j + 36) % 12] += mag; ml = Math.max(ml, mag); } else { up[(j + 36) % 12] += mag; mu = Math.max(mu, mag); }
        }
        const fw = k < frames * edge || k >= frames * (1 - edge) ? edgeWeight : 1;
        for (let i = 0; i < 12; i++) c[i] += fw * ((mu > 0 ? up[i] / mu : 0) + bassWeight * (ml > 0 ? lo[i] / ml : 0));
      }
      addNorm(c);
    }
  }
  if (chroma.every(v => v === 0)) return null;
  const corr = (prof, rot) => {
    let ma = 0, mb = 0; for (let i = 0; i < 12; i++) { ma += chroma[i]; mb += prof[i]; } ma /= 12; mb /= 12;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { const a = chroma[(i + rot) % 12] - ma, b = prof[i] - mb; num += a * b; da += a * a; db += b * b; }
    return num / Math.sqrt(da * db || 1);
  };
  const res = [];
  for (let k = 0; k < 12; k++) { res.push({ key: k, scale: 'major', r: corr(KEY_MAJOR, k) }); res.push({ key: k, scale: 'minor', r: corr(KEY_MINOR, k) }); }
  res.sort((a, b) => b.r - a.r);
  return { key: res[0].key, scale: res[0].scale, confidence: Math.max(0, Math.min(1, (res[0].r - res[1].r) * 5 + 0.2)), alt: { key: res[1].key, scale: res[1].scale } };
};
})();
