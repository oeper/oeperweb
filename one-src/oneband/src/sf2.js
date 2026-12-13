/* oneBand — SoundFont reader: .sf2 and .sf3 (Ogg Vorbis compressed samples) */
(() => {
'use strict';
const RW = window.RW;
// Generators that are absolute (not summed between preset and instrument level)
const NONADD = new Set([0, 1, 2, 3, 4, 12, 41, 43, 44, 45, 46, 47, 50, 53, 54, 57, 58]);

function parse(buf) {
  const dv = new DataView(buf);
  const cc = o => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  const cstr = (o, n) => { let s = ''; for (let i = 0; i < n; i++) { const c = dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); } return s.trim(); };
  if (buf.byteLength < 12 || cc(0) !== 'RIFF' || cc(8) !== 'sfbk') throw new Error('This file is not a SoundFont (.sf2 or .sf3).');
  const chunks = {};
  const end = Math.min(buf.byteLength, 8 + dv.getUint32(4, true));
  let pos = 12;
  while (pos + 8 <= end) {
    const id = cc(pos), size = dv.getUint32(pos + 4, true);
    if (id === 'LIST') {
      const lend = Math.min(end, pos + 8 + size);
      let p = pos + 12;
      while (p + 8 <= lend) {
        const cid = cc(p), cs = dv.getUint32(p + 4, true);
        chunks[cid] = { off: p + 8, size: Math.min(cs, lend - (p + 8)) };
        p += 8 + cs + (cs & 1);
      }
    }
    pos += 8 + size + (size & 1);
  }
  for (const k of ['phdr', 'pbag', 'pgen', 'inst', 'ibag', 'igen', 'shdr', 'smpl'])
    if (!chunks[k]) throw new Error('This SoundFont is damaged (missing ' + k + ').');
  const recs = (c, sz, fn) => { const out = [], n = Math.floor(c.size / sz); for (let i = 0; i < n; i++) out.push(fn(c.off + i * sz)); return out; };
  const phdr = recs(chunks.phdr, 38, o => ({ name: cstr(o, 20), program: dv.getUint16(o + 20, true), bank: dv.getUint16(o + 22, true), bag: dv.getUint16(o + 24, true) }));
  const bag = o => ({ gen: dv.getUint16(o, true) });
  const gen = o => ({ op: dv.getUint16(o, true), s: dv.getInt16(o + 2, true), u: dv.getUint16(o + 2, true), lo: dv.getUint8(o + 2), hi: dv.getUint8(o + 3) });
  const sf = {
    name: chunks.INAM ? cstr(chunks.INAM.off, chunks.INAM.size) : '',
    phdr, pbag: recs(chunks.pbag, 4, bag), pgen: recs(chunks.pgen, 4, gen),
    inst: recs(chunks.inst, 22, o => ({ name: cstr(o, 20), bag: dv.getUint16(o + 20, true) })),
    ibag: recs(chunks.ibag, 4, bag), igen: recs(chunks.igen, 4, gen),
    shdr: recs(chunks.shdr, 46, o => ({ name: cstr(o, 20), start: dv.getUint32(o + 20, true), end: dv.getUint32(o + 24, true), ls: dv.getUint32(o + 28, true), le: dv.getUint32(o + 32, true), rate: dv.getUint32(o + 36, true), pitch: dv.getUint8(o + 40), corr: dv.getInt8(o + 41), type: dv.getUint16(o + 44, true) })),
    bufCache: new Map(), decoding: new Map(),
  };
  const sm = chunks.smpl;
  sf.smpl = sm.off % 2 === 0 ? new Int16Array(buf, sm.off, sm.size >> 1) : new Int16Array(buf.slice(sm.off, sm.off + (sm.size & ~1)));
  // .sf3: each sample is its own Ogg Vorbis stream; start/end are byte offsets into smpl,
  // loop points are frames relative to the sample start.
  sf.compressed = sf.shdr.some(x => x.type & 0x10);
  if (sf.compressed) { sf.raw = buf; sf.smplOff = sm.off; sf.smplEnd = sm.off + sm.size; }
  sf.presets = [];
  for (let i = 0; i < phdr.length - 1; i++) sf.presets.push({ index: i, name: phdr[i].name || 'Preset ' + i, bank: phdr[i].bank, program: phdr[i].program });
  sf.presets.sort((a, b) => a.bank - b.bank || a.program - b.program || a.index - b.index);
  // Some ripped files give several presets the same number. Move the extras to free numbers so each one can be picked.
  const used = new Set(), key = p => p.bank * 1000 + p.program, taken = new Set(sf.presets.map(key));
  for (const p of sf.presets) {
    if (used.has(key(p))) {
      const drums = p.bank === 128, n0 = p.program;
      for (let i = 1; taken.has(key(p)); i++) { p.program = (n0 + i) % 128; if (i % 128 === 0 && !drums) p.bank = p.bank === 127 ? 129 : p.bank + 1; if (i > 4096) break; }
      taken.add(key(p));
    }
    used.add(key(p));
  }
  sf.presets.sort((a, b) => a.bank - b.bank || a.program - b.program || a.index - b.index);
  return sf;
}

function zonesOf(bags, gens, from, to) {
  const zones = [];
  for (let b = from; b < to && b < bags.length; b++) {
    const g0 = bags[b].gen, g1 = b + 1 < bags.length ? bags[b + 1].gen : gens.length;
    const z = {};
    for (let g = g0; g < g1 && g < gens.length; g++) {
      const r = gens[g];
      z[r.op] = r.op === 43 || r.op === 44 ? [r.lo, r.hi] : r.op === 41 || r.op === 53 ? r.u : r.s;
    }
    zones.push(z);
  }
  return zones;
}
const isect = (a, b) => { const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]); return lo <= hi ? [lo, hi] : null; };
const tc = x => (x <= -12000 ? 0.001 : Math.min(40, Math.pow(2, x / 1200)));

function findPreset(sf, bank, program) {
  return sf.presets.find(p => p.bank === bank && p.program === program) || sf.presets[0];
}

// Visit every (preset zone, instrument zone) pair of one preset.
function walk(sf, presetIndex, fn) {
  const ph = sf.phdr[presetIndex], nx = sf.phdr[presetIndex + 1];
  if (!ph || !nx) return;
  const pz = zonesOf(sf.pbag, sf.pgen, ph.bag, nx.bag);
  let pglob = {};
  if (pz.length && pz[0][41] === undefined) pglob = pz.shift();
  for (const pr of pz) {
    if (pr[41] === undefined) continue;
    const p = Object.assign({}, pglob, pr);
    const ins = sf.inst[p[41]], insN = sf.inst[p[41] + 1];
    if (!ins || !insN) continue;
    const iz = zonesOf(sf.ibag, sf.igen, ins.bag, insN.bag);
    let iglob = {};
    if (iz.length && iz[0][53] === undefined) iglob = iz.shift();
    for (const ir of iz) {
      if (ir[53] === undefined) continue;
      const g = Object.assign({}, iglob, ir);
      const kr = isect(p[43] || [0, 127], g[43] || [0, 127]);
      const vr = isect(p[44] || [0, 127], g[44] || [0, 127]);
      if (!kr || !vr) continue;
      const s = sf.shdr[g[53]];
      if (!s || (s.type & 0x8000) || s.end <= s.start) continue;
      fn(p, g, kr, vr, s);
    }
  }
}

// Key ranges and sample names of one preset, without touching the audio.
function describe(sf, presetIndex) {
  const out = [];
  walk(sf, presetIndex, (p, g, kr, vr, s) => { let root = g[58] !== undefined && g[58] >= 0 ? g[58] : s.pitch; if (root > 127) root = 60; out.push({ lo: kr[0], hi: kr[1], root, name: s.name }); });
  return out;
}

// Flatten one preset into sampler zones (buffers attached). For .sf3 call prepare() first.
function buildZones(sf, presetIndex) {
  const out = [];
  walk(sf, presetIndex, (p, g, kr, vr, s) => {
    const v = (op, def) => (g[op] !== undefined ? g[op] : def) + (!NONADD.has(op) && p[op] !== undefined ? p[op] : 0);
    const iv = op => g[op] || 0;
    const rate = s.rate || 44100;
    const buffer = sampleBuffer(sf, g[53]);
    if (!buffer) return;
    // Sample-relative frame positions. Compressed samples start at 0 and keep relative loop points.
    const ogg = (s.type & 0x10) !== 0;
    const base = ogg ? 0 : s.start;
    const sEnd = ogg ? Math.round(buffer.duration * rate) : s.end;
    const start = base + iv(0) + 32768 * iv(4);
    const end = sEnd + iv(1) + 32768 * iv(12);
    const ls = s.ls + iv(2) + 32768 * iv(45), le = s.le + iv(3) + 32768 * iv(50);
    let root = g[58] !== undefined && g[58] >= 0 ? g[58] : s.pitch;
    if (root > 127) root = 60;
    const mode = (g[54] || 0) & 3;
    const z = {
      sample: g[53], loKey: kr[0], hiKey: kr[1], loVel: vr[0], hiVel: vr[1], root,
      tune: v(51, 0) * 100 + v(52, 0) + s.corr, scale: v(56, 100),
      loop: mode === 1 || mode === 3,
      loopStart: (ls - base) / rate, loopEnd: (le - base) / rate,
      offset: Math.max(0, start - base) / rate, endTime: Math.max(0, end - base) / rate,
      env: { delay: tc(v(33, -12000)), a: tc(v(34, -12000)), h: tc(v(35, -12000)), d: tc(v(36, -12000)), s: Math.pow(10, -RW.clamp(v(37, 0), 0, 1440) / 200), r: Math.max(0.02, tc(v(38, -12000))) },
      pan: RW.clamp(v(17, 0) / 500, -1, 1),
      gain: Math.pow(10, -Math.max(0, v(48, 0)) * 0.4 / 200),
      cutoff: v(8, 13500), q: v(9, 0), excl: g[57] || 0,
    };
    if (z.loop && !(z.loopEnd > z.loopStart + 0.0005)) z.loop = false;
    z.buffer = buffer;
    out.push(z);
  });
  return out;
}

function sampleBuffer(sf, idx) {
  if (sf.bufCache.has(idx)) return sf.bufCache.get(idx);
  const s = sf.shdr[idx];
  if (s.type & 0x10) return null; // compressed and not decoded yet (see prepare)
  const end = Math.min(s.end, sf.smpl.length);
  const len = end - s.start;
  if (len <= 1) return null;
  const rate = RW.clamp(s.rate || 44100, 3000, 192000);
  const ab = RW.audioCtx().createBuffer(1, len, rate);
  const ch = ab.getChannelData(0), src = sf.smpl;
  for (let i = 0; i < len; i++) ch[i] = src[s.start + i] / 32768;
  sf.bufCache.set(idx, ab);
  return ab;
}

// Byte range of one compressed sample. Walks the Ogg pages to the end-of-stream page, so it
// does not matter whether a converter wrote an inclusive or exclusive end offset.
function oggRange(sf, s) {
  const u8 = new Uint8Array(sf.raw), from = sf.smplOff + s.start, limit = sf.smplEnd;
  let p = from;
  while (p + 27 <= limit && u8[p] === 0x4f && u8[p + 1] === 0x67 && u8[p + 2] === 0x67 && u8[p + 3] === 0x53) {
    const flags = u8[p + 5], nseg = u8[p + 26];
    let len = 27 + nseg;
    for (let i = 0; i < nseg; i++) len += u8[p + 27 + i];
    p += len;
    if (flags & 4) break;
  }
  if (p === from) p = sf.smplOff + s.end; // not Ogg-framed; trust the header
  return [from, Math.min(p, limit)];
}

function decodeSample(sf, idx) {
  if (sf.bufCache.has(idx)) return Promise.resolve(sf.bufCache.get(idx));
  if (sf.decoding.has(idx)) return sf.decoding.get(idx);
  const s = sf.shdr[idx];
  const [a, b] = oggRange(sf, s);
  const pr = RW.decodeAudio(sf.raw.slice(a, b)).then(ab => { sf.bufCache.set(idx, ab); return ab; },
    e => { console.warn('SF3 sample ' + s.name + ' could not be decoded', e); sf.bufCache.set(idx, null); sf.failed = (sf.failed || 0) + 1; return null; });
  sf.decoding.set(idx, pr);
  return pr;
}

// Decode the compressed samples one preset needs (no-op for .sf2).
async function prepare(sf, presetIndex) {
  if (!sf.compressed) return;
  const need = new Set();
  walk(sf, presetIndex, (p, g, kr, vr, s) => { if (s.type & 0x10) need.add(g[53]); });
  const list = [...need];
  // A few at a time keeps memory and the audio thread calm on big orchestral presets.
  for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(k => decodeSample(sf, k)));
  if (list.length && list.every(k => !sf.bufCache.get(k))) throw new Error(sfDecodeError);
}
const sfDecodeError = 'This .sf3 SoundFont uses Ogg Vorbis compressed samples, which this browser could not decode. Try Chrome, Edge or Firefox, or the .sf2 version of the SoundFont.';

// Can this browser decode the file's compressed samples? Checks the first one.
async function checkDecodable(sf) {
  if (!sf.compressed) return;
  const idx = sf.shdr.findIndex(s => (s.type & 0x10) && s.end > s.start);
  if (idx >= 0 && !(await decodeSample(sf, idx))) throw new Error(sfDecodeError);
}

async function loadZones(sf, presetIndex) { await prepare(sf, presetIndex); return buildZones(sf, presetIndex); }

RW.SF2 = { parse, buildZones, loadZones, prepare, checkDecodable, findPreset, describe };
})();
