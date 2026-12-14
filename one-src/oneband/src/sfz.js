/* oneBand — SFZ instrument loader (.sfz text + its sample files -> a sampler instrument) */
(() => {
'use strict';
const RW = window.RW, h = RW.h;
const SFZ = RW.SFZ = {};

/* ---------- paths ---------- */
const normPath = p => {
  const out = [];
  for (const seg of String(p || '').replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else out.push('..'); } else out.push(seg);
  }
  return out.join('/');
};
const dirOf = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); };
const baseOf = p => p.slice(p.lastIndexOf('/') + 1);
SFZ.normPath = normPath;

/* ---------- values ---------- */
const NOTE_BASE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
// SFZ note: a MIDI number or a name like c4 / C#4 / db4 (c4 = 60)
const noteOf = (v, off) => {
  if (v == null) return null;
  v = String(v).trim();
  let n;
  if (/^-?\d+$/.test(v)) n = parseInt(v, 10);
  else {
    const m = /^([a-g])(#|b|♯|♭)?(-?\d+)$/i.exec(v);
    if (!m) return null;
    n = (parseInt(m[3], 10) + 1) * 12 + NOTE_BASE[m[1].toLowerCase()] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0);
  }
  return n + (off || 0);
};
const num = (v, d) => { if (v == null || v === '') return d; const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
// Older and ARIA spellings of the opcodes oneBand reads
const ALIAS = { loopmode: 'loop_mode', loopstart: 'loop_start', loopend: 'loop_end', offby: 'off_by', pitch: 'tune', polyphony_group: 'group', sample_fadeout: 'ampeg_release', gain: 'volume' };

/* ---------- parser ---------- */
// Returns { regions: [{ ...opcodes, _ctl: { default_path, note_offset } }], control }
// opts.include(path) -> text or null, for #include lines.
SFZ.parse = (text, opts = {}) => {
  const defines = {};
  const lines = [];
  const expand = (src, depth) => {
    src = src.replace(/\/\*[\s\S]*?\*\//g, ' ');
    for (let line of src.split(/\r?\n|\r/)) {
      const c = line.indexOf('//'); if (c >= 0) line = line.slice(0, c);
      const keys = Object.keys(defines).sort((a, b) => b.length - a.length);
      const sub = s => { for (const k of keys) if (s.includes(k)) s = s.split(k).join(defines[k]); return s; };
      const def = /^\s*#define\s+(\$\w+)\s+(.*?)\s*$/.exec(line);
      if (def) { defines[def[1]] = sub(def[2]); continue; }
      const inc = /^\s*#include\s+"([^"]+)"/.exec(line);
      if (inc) {
        if (depth < 8 && opts.include) { const t = opts.include(sub(inc[1])); if (t != null) expand(t, depth + 1); else (opts.missingIncludes || []).push(inc[1]); }
        continue;
      }
      if (line.trim()) lines.push(keys.length ? sub(line) : line);
    }
  };
  expand(text, 0);

  const control = { default_path: '', note_offset: 0, octave_offset: 0 };
  let global = {}, master = {}, group = {}, own = null, level = null;
  const regions = [];
  const finish = () => { own = null; };
  const tok = /<(\w+)>|([A-Za-z][A-Za-z0-9_]*)=/g;
  for (const line of lines) {
    const ms = [...line.matchAll(tok)];
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (m[1]) {
        const hd = m[1].toLowerCase();
        finish();
        if (hd === 'control') level = 'control';
        else if (hd === 'global') { global = {}; master = {}; group = {}; level = 'global'; }
        else if (hd === 'master') { master = {}; group = {}; level = 'master'; }
        else if (hd === 'group') { group = {}; level = 'group'; }
        else if (hd === 'region') {
          own = {};
          regions.push({ base: Object.assign({}, global, master, group), own, ctl: { default_path: control.default_path, note_offset: control.note_offset + 12 * control.octave_offset } });
          level = 'region';
        } else level = 'other';
        continue;
      }
      const end = i + 1 < ms.length ? ms[i + 1].index : line.length;
      let name = m[2].toLowerCase(); name = ALIAS[name] || name;
      const val = line.slice(m.index + m[0].length, end).trim();
      if (level === 'control') { if (name === 'default_path') control.default_path = val; else if (name === 'note_offset' || name === 'octave_offset') control[name] = num(val, 0); }
      else if (level === 'global') global[name] = val;
      else if (level === 'master') master[name] = val;
      else if (level === 'group') group[name] = val;
      else if (level === 'region' && own) own[name] = val;
    }
  }
  return { regions: regions.map(r => Object.assign(r.base, r.own, { _ctl: r.ctl })), control };
};

/* ---------- region filtering ---------- */
// Turns opcode maps into playable region descriptions; skips what this sampler can't play yet.
SFZ.regions = parsed => {
  const out = [], skipped = { release: 0, keyswitch: 0, cc: 0, generator: 0, nosample: 0, unmapped: 0 };
  const sws = new Set(); let swDefault = null;
  for (const o of parsed.regions) {
    const off = o._ctl.note_offset;
    if (o.sw_last != null) { const s = noteOf(o.sw_last, off); if (s != null) sws.add(s); if (swDefault == null && o.sw_default != null) swDefault = noteOf(o.sw_default, off); }
  }
  if (sws.size && swDefault == null) swDefault = Math.min(...sws);
  for (const o of parsed.regions) {
    const off = o._ctl.note_offset;
    const sample = o.sample;
    if (!sample) { skipped.nosample++; continue; }
    if (sample.trim().startsWith('*')) { skipped.generator++; continue; }
    const trig = (o.trigger || 'attack').toLowerCase();
    if (trig === 'release' || trig === 'release_key') { skipped.release++; continue; }
    if (o.sw_last != null && noteOf(o.sw_last, off) !== swDefault) { skipped.keyswitch++; continue; }
    if (o.sw_down != null || o.sw_up != null || o.sw_previous != null) { skipped.keyswitch++; continue; }
    let ccGate = false;
    for (const k in o) {
      if (/^on_(lo|hi)cc\d+$/.test(k)) ccGate = true;
      else if (/^locc\d+$/.test(k) && num(o[k], 0) > 0) ccGate = true;
    }
    if (num(o.lochan, 1) > 1) ccGate = true;
    if (ccGate) { skipped.cc++; continue; }
    let lo = noteOf(o.lokey, off), hi = noteOf(o.hikey, off), center = o.pitch_keycenter;
    const key = noteOf(o.key, off);
    if (key != null) { lo = lo ?? key; hi = hi ?? key; if (center == null) center = String(key - off); }
    lo = lo ?? 0; hi = hi ?? 127;
    if (hi < 0 || hi < lo || lo > 127) { skipped.unmapped++; continue; }
    const r = {
      sample: normPath(o._ctl.default_path + sample.trim()),
      lo: RW.clamp(lo, 0, 127), hi: RW.clamp(hi, 0, 127),
      center: center != null && String(center).toLowerCase() === 'sample' ? 'sample' : noteOf(center ?? 60, center != null ? off : 0) ?? 60,
      loVel: RW.clamp(num(o.lovel, 0), 0, 127), hiVel: RW.clamp(num(o.hivel, 127), 0, 127),
      tune: num(o.tune, 0) + 100 * num(o.transpose, 0),
      keytrack: num(o.pitch_keytrack, 100),
      gain: Math.pow(10, num(o.volume, 0) / 20) * num(o.amplitude, 100) / 100,
      pan: RW.clamp(num(o.pan, 0) / 100, -1, 1),
      offset: Math.max(0, num(o.offset, 0)), end: num(o.end, 0),
      loopMode: o.loop_mode ? o.loop_mode.toLowerCase() : null,
      loopStart: o.loop_start != null ? num(o.loop_start, 0) : null, loopEnd: o.loop_end != null ? num(o.loop_end, 0) : null,
      seq: Math.round(num(o.seq_position, 1)), seqLen: Math.round(num(o.seq_length, 1)),
      lorand: num(o.lorand, 0), hirand: num(o.hirand, 1),
      group: Math.round(num(o.group, 0)), offBy: Math.round(num(o.off_by, 0)),
      env: { delay: num(o.ampeg_delay, 0), a: num(o.ampeg_attack, 0), h: num(o.ampeg_hold, 0), d: num(o.ampeg_decay, 0), s: RW.clamp(num(o.ampeg_sustain, 100), 0, 100) / 100, r: Math.max(0.02, num(o.ampeg_release, 0.001)) },
      velTrack: num(o.amp_veltrack, 100),
    };
    if (r.end < 0) { skipped.unmapped++; continue; }
    out.push(r);
  }
  return { regions: out, skipped };
};

/* ---------- sample file facts (native rate, root note, loop) ---------- */
SFZ.audioInfo = ab => {
  const dv = new DataView(ab), n = ab.byteLength, info = {};
  const tag = o => (o + 4 <= n ? String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3)) : '');
  try {
    if (tag(0) === 'RIFF' && tag(8) === 'WAVE') {
      let p = 12;
      while (p + 8 <= n) {
        const id = tag(p), sz = dv.getUint32(p + 4, true), d = p + 8;
        if (id === 'fmt ' && d + 8 <= n) info.rate = dv.getUint32(d + 4, true);
        else if (id === 'smpl' && d + 36 <= n) {
          const unity = dv.getUint32(d + 12, true);
          if (unity <= 127) info.root = unity;
          const frac = dv.getUint32(d + 16, true);
          if (frac) info.cents = Math.round(frac / 4294967296 * 100);
          if (dv.getUint32(d + 28, true) > 0 && d + 60 <= n) {
            const ls = dv.getUint32(d + 44, true), le = dv.getUint32(d + 48, true);
            if (le > ls) info.loop = { start: ls, end: le };
          }
        }
        p = d + sz + (sz & 1);
      }
    } else if (tag(0) === 'FORM' && (tag(8) === 'AIFF' || tag(8) === 'AIFC')) {
      let p = 12;
      while (p + 8 <= n) {
        const id = tag(p), sz = dv.getUint32(p + 4), d = p + 8;
        if (id === 'COMM' && d + 18 <= n) { const ex = dv.getUint16(d + 8) & 0x7fff, hi = dv.getUint32(d + 10); info.rate = Math.round(hi * Math.pow(2, ex - 16383 - 31)); }
        else if (id === 'INST' && d + 1 <= n) { const b = dv.getUint8(d); if (b <= 127) info.root = b; }
        p = d + sz + (sz & 1);
      }
    } else if (tag(0) === 'fLaC' && n > 21) {
      info.rate = (dv.getUint8(18) << 12) | (dv.getUint8(19) << 4) | (dv.getUint8(20) >> 4);
    } else if (tag(0) === 'OggS' && n > 27) {
      const q = 27 + dv.getUint8(26);
      if (dv.getUint8(q) === 1 && tag(q + 1) === 'vorb' && q + 16 <= n) info.rate = dv.getUint32(q + 12, true);
      else if (tag(q) === 'Opus') info.rate = 48000;
      else if (dv.getUint8(q) === 0x7f && tag(q + 1) === 'FLAC' && q + 30 <= n) { const b = q + 13 + 8 + 10; info.rate = (dv.getUint8(b) << 12) | (dv.getUint8(b + 1) << 4) | (dv.getUint8(b + 2) >> 4); }
    }
  } catch { /* partial info is fine */ }
  if (!(info.rate >= 1000 && info.rate <= 768000)) delete info.rate;
  return info;
};

/* ---------- file sets ---------- */
// Everything is normalised to { path, name, size, read() -> ArrayBuffer }.
const entryFromFile = f => ({ path: normPath(f.rwPath || f.webkitRelativePath || f.name), name: f.name, size: f.size, read: () => f.arrayBuffer() });
const entryFromZip = (e, prefix) => ({ path: normPath(prefix + e.name), name: baseOf(e.name), size: e.data.byteLength, read: async () => e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength) });
SFZ.entries = async files => {
  const out = [];
  for (const f of files) {
    if (f.read) { out.push(f); continue; }
    if (/\.zip$/i.test(f.name)) {
      const zs = await RW.unzip(await f.arrayBuffer());
      for (const e of zs) out.push(entryFromZip(e, ''));
    } else out.push(entryFromFile(f));
  }
  return out;
};
SFZ.zipEntries = es => es.map(e => entryFromZip(e, ''));
SFZ.hasSfz = files => files.some(f => /\.sfz$/i.test(f.name || f.path || ''));

// Folders dragged in from the desktop: walk them (Chrome, Edge, Firefox, Safari).
RW.filesFromDrop = async dt => {
  const items = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!items.some(e => e.isDirectory)) return [...(dt.files || [])];
  const out = [];
  const fileOf = e => new Promise((res, rej) => e.file(res, rej));
  const readAll = dir => new Promise(res => { const r = dir.createReader(), acc = []; const step = () => r.readEntries(b => { if (!b.length) res(acc); else { acc.push(...b); step(); } }, () => res(acc)); step(); });
  const walk = async e => {
    if (e.isFile) { try { const f = await fileOf(e); f.rwPath = e.fullPath.replace(/^\//, ''); out.push(f); } catch { /* unreadable */ } }
    else if (e.isDirectory) for (const c of await readAll(e)) await walk(c);
  };
  for (const e of items) await walk(e);
  return out;
};
RW.pickFolder = () => new Promise(res => {
  const i = h('input', { type: 'file', multiple: true, style: { display: 'none' } });
  i.webkitdirectory = true;
  i.addEventListener('change', () => { res([...i.files]); i.remove(); });
  document.body.append(i); i.click();
});

/* ---------- loading ---------- */
const decodeText = ab => {
  const u8 = new Uint8Array(ab);
  const t = new TextDecoder('utf-8').decode(u8);
  // A U+FFFD replacement char means the file was not UTF-8 (older libraries): read it as Windows-1252.
  return t.includes(String.fromCharCode(0xfffd)) ? new TextDecoder('windows-1252').decode(u8) : t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
};
const pool = async (list, n, fn) => {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
};
const busy = label => {
  const txt = h('span', null, label);
  const box = h('div', { class: 'busy-cover', role: 'status' }, h('div', { class: 'spinner' }), txt);
  document.body.append(box);
  return { set: s => { txt.textContent = s; }, close: () => box.remove() };
};
SFZ.instrumentName = path => baseOf(path).replace(/\.sfz$/i, '').replace(/[_]+/g, ' ').trim() || 'SFZ instrument';

// Build a sampler definition from one .sfz entry and the files around it.
SFZ.build = async (sfzEntry, entries, progress) => {
  const index = new Map();
  for (const e of entries) index.set(e.path.toLowerCase(), e);
  const dir = dirOf(sfzEntry.path);
  const texts = new Map();
  for (const e of entries) if (/\.(sfz|sfzh|txt)$/i.test(e.path) && e.size < 4e6) texts.set(e.path.toLowerCase(), e);
  const incText = new Map();
  for (const [k, e] of texts) incText.set(k, decodeText(await e.read()));
  const missingIncludes = [];
  const parsed = SFZ.parse(incText.get(sfzEntry.path.toLowerCase()) ?? decodeText(await sfzEntry.read()), {
    include: p => { const k = normPath(dir + p).toLowerCase(); if (incText.has(k)) return incText.get(k); const alt = [...incText.keys()].find(x => x.endsWith('/' + normPath(p).replace(/^(\.\.\/)+/, '').toLowerCase())); return alt ? incText.get(alt) : null; },
    missingIncludes,
  });
  const { regions, skipped } = SFZ.regions(parsed);
  if (!regions.length) throw new Error('No playable regions in ' + sfzEntry.name + '.');

  // sample path -> file entry
  const byBase = new Map();
  for (const e of entries) { const b = baseOf(e.path).toLowerCase(); if (!byBase.has(b)) byBase.set(b, []); byBase.get(b).push(e); }
  const resolve = rel => {
    const full = normPath(dir + rel).toLowerCase();
    if (index.has(full)) return index.get(full);
    const tail = rel.replace(/^(\.\.\/)+/, '').toLowerCase();
    for (const [k, e] of index) if (k === tail || k.endsWith('/' + tail)) return e;
    const c = byBase.get(baseOf(rel).toLowerCase());
    return c && c.length === 1 ? c[0] : c && c.length ? c.find(e => e.path.toLowerCase().startsWith(dir.toLowerCase())) || c[0] : null;
  };
  const files = new Map(); const missing = new Set();
  for (const r of regions) { if (files.has(r.sample) || missing.has(r.sample)) continue; const e = resolve(r.sample); if (e) files.set(r.sample, e); else missing.add(r.sample); }
  if (!files.size) {
    const err = new Error(`The samples for ${sfzEntry.name} were not found. Choose the instrument's whole folder (or a .zip of it), not just the .sfz file.`);
    err.missing = [...missing]; throw err;
  }

  // store + decode each sample once
  const pack = SFZ.instrumentName(sfzEntry.path);
  const loaded = new Map(); let done = 0, failed = 0;
  const list = [...files.entries()];
  await pool(list, 4, async ([rel, e]) => {
    try {
      const ab = await e.read();
      const info = SFZ.audioInfo(ab);
      const buf = await RW.decodeAudio(ab.slice(0));
      const id = await RW.assets.addDecoded(baseOf(e.path), ab, buf, { pack });
      loaded.set(rel, { id, info, buf });
    } catch (err) { console.warn('SFZ sample failed', rel, err); failed++; }
    done++; if (progress) progress(done, list.length);
  });
  if (!loaded.size) throw new Error('None of the samples for ' + sfzEntry.name + ' could be decoded.');

  const zones = [];
  let anyVel = false;
  for (const r of regions) {
    const s = loaded.get(r.sample); if (!s) continue;
    const rate = s.info.rate || s.buf.sampleRate;
    const fileLoop = s.info.loop;
    // SFZ: no loop_mode means loop only when the sample file itself carries a loop.
    const mode = r.loopMode || (fileLoop ? 'loop_continuous' : 'no_loop');
    const ls = r.loopStart ?? (fileLoop ? fileLoop.start : 0), le = r.loopEnd ?? (fileLoop ? fileLoop.end : 0);
    const root = r.center === 'sample' ? (s.info.root ?? 60) : r.center;
    const z = {
      assetId: s.id, root, tune: r.tune - (r.center === 'sample' && s.info.cents ? s.info.cents : 0),
      loKey: r.lo, hiKey: r.hi, loVel: r.loVel, hiVel: r.hiVel, gain: +r.gain.toFixed(5), pan: r.pan,
      loop: (mode === 'loop_continuous' || mode === 'loop_sustain') && le > ls,
      loopStart: +(ls / rate).toFixed(6), loopEnd: +((le + 1) / rate).toFixed(6),
      offset: +(r.offset / rate).toFixed(6), endTime: r.end > 0 ? +((r.end + 1) / rate).toFixed(6) : 0,
      oneShot: mode === 'one_shot', env: r.env,
    };
    if (r.keytrack === 0) z.fixed = true; else if (r.keytrack !== 100) z.scale = r.keytrack;
    if (r.seqLen > 1) z.seq = [RW.clamp(r.seq, 1, r.seqLen), r.seqLen];
    if (r.lorand > 0 || r.hirand < 1) z.rand = [r.lorand, r.hirand];
    if (r.group) z.grp = r.group;
    if (r.offBy) z.offBy = r.offBy;
    if (r.velTrack !== 0) anyVel = true;
    zones.push(z);
  }
  // Velocity layers = the most distinct velocity ranges stacked on any one key.
  let layers = 1;
  for (let k = 0; k < 128; k++) { const vs = new Set(); for (const z of zones) if (k >= z.loKey && k <= z.hiKey) vs.add(z.loVel + '-' + z.hiVel); layers = Math.max(layers, vs.size); }
  const def = RW.normalizeDef({
    kind: 'sampler', name: pack, zones, useFileEnv: true,
    sfz: { file: sfzEntry.name, layers },
    amp: { a: 0.002, d: 0.2, s: 1, r: 0.3 }, gain: 0.85, velSens: anyVel ? 0.75 : 0,
  });
  return { def, missing: [...missing], failed, skipped, missingIncludes, samples: loaded.size, layers };
};

// Report what was left out, in words.
const skipNote = (res) => {
  const parts = [];
  const s = res.skipped;
  if (s.release) parts.push('release samples');
  if (s.keyswitch) parts.push('other key-switch articulations');
  if (s.cc) parts.push('pedal/CC-triggered layers');
  if (s.generator) parts.push('built-in generator regions');
  return parts.length ? 'Not loaded (not supported yet): ' + parts.join(', ') + '.' : '';
};

// Load an SFZ instrument and put it on a track (or the selected track, or the instrument library).
SFZ.load = async (sfzEntry, entries, opts = {}) => {
  const b = busy('Reading ' + sfzEntry.name + '…');
  let res;
  try {
    res = await SFZ.build(sfzEntry, entries, (d, n) => b.set(`Loading samples ${d} / ${n}…`));
  } catch (e) { b.close(); RW.toast(e.message || String(e), 'err'); return null; }
  b.close();
  const def = res.def;
  if (opts.library) { await RW.library.save(def.name, def); RW.toast('Saved “' + def.name + '” to Your instruments'); }
  else if (opts.track) RW.instPanel.setDef(opts.track, def);
  else { const t = RW.ui.newInstrumentTrack(def); RW.ui.previewChord(t); }
  const msg = `${def.name}: ${res.samples} sample${res.samples === 1 ? '' : 's'}${res.layers > 1 ? `, ${res.layers} velocity layers` : ''}.`;
  const warn = [];
  if (res.missing.length) warn.push(`${res.missing.length} sample file${res.missing.length === 1 ? ' was' : 's were'} not found (e.g. ${baseOf(res.missing[0])}).`);
  if (res.failed) warn.push(`${res.failed} could not be decoded.`);
  if (res.missingIncludes.length) warn.push(`Missing #include: ${res.missingIncludes[0]}.`);
  const sk = skipNote(res); if (sk) warn.push(sk);
  RW.toast(msg + (warn.length ? ' ' + warn.join(' ') : ''), res.missing.length || res.failed ? 'err' : '');
  if (!opts.library) RW.ui.showDock('instrument');
  return res;
};

// Entry point for any set of files that contains .sfz files.
SFZ.open = async (files, opts = {}) => {
  let entries;
  try { entries = await SFZ.entries(files); } catch (e) { RW.toast(e.message, 'err'); return; }
  const sfzs = entries.filter(e => /\.sfz$/i.test(e.path)).sort((a, b) => a.path.localeCompare(b.path));
  if (!sfzs.length) { RW.toast('No .sfz file found. Choose the folder (or .zip) that holds the instrument’s .sfz file and samples.', 'err'); return; }
  if (sfzs.length === 1) return SFZ.load(sfzs[0], entries, opts);
  return SFZ.chooser(sfzs, entries, opts);
};

SFZ.chooser = (sfzs, entries, opts) => {
  let chosen = sfzs[0];
  const common = (() => { let c = dirOf(sfzs[0].path); for (const s of sfzs) while (c && !s.path.startsWith(c)) c = dirOf(c.slice(0, -1)); return c; })();
  const label = e => e.path.slice(common.length).replace(/\.sfz$/i, '');
  const search = h('input', { class: 'field', placeholder: 'Search instruments', 'aria-label': 'Search instruments', id: 'sfz-search' });
  const list = h('div', { class: 'preset-list', role: 'listbox', 'aria-label': 'Instruments' });
  let dlg;
  const fill = () => {
    const q = search.value.toLowerCase();
    list.replaceChildren(...sfzs.filter(e => !q || label(e).toLowerCase().includes(q)).map(e => h('button', {
      class: 'preset' + (e === chosen ? ' on' : ''), type: 'button', role: 'option', 'aria-selected': String(e === chosen),
      onclick: () => { chosen = e; fill(); }, ondblclick: () => { chosen = e; dlg.close(); SFZ.load(chosen, entries, opts); },
    }, RW.ic('piano'), h('span', null, label(e)))));
  };
  search.addEventListener('input', fill);
  fill();
  dlg = RW.dialog({ title: 'Choose an SFZ instrument', body: h('div', { class: 'stack' }, h('p', { class: 'muted-p' }, `${sfzs.length} instruments in this folder. Double-click one to load it.`), search, list),
    actions: [{ label: 'Cancel' }, { label: opts.library ? 'Save instrument' : opts.track ? 'Use on track' : 'Add track', primary: true, action: () => { SFZ.load(chosen, entries, opts); } }] });
  return dlg;
};

// "SFZ instrument" picker: folder, .zip, or drop.
SFZ.dialog = (track) => {
  const go = fs => { if (!fs.length) return; dlg.close(); SFZ.open(fs, { track }); };
  const drop = h('div', { class: 'bl-drop sfz-drop', tabindex: '0', role: 'button', 'aria-label': 'Drop an SFZ instrument folder or .zip here' },
    RW.ic('upload'), h('div', { class: 'bl-drop-text' }, h('b', null, 'Drop the instrument folder or .zip here'), h('small', null, 'It should hold the .sfz file and its samples (WAV, FLAC or OGG)')));
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async e => { e.preventDefault(); drop.classList.remove('over'); go(await RW.filesFromDrop(e.dataTransfer)); });
  const body = h('div', { class: 'stack' },
    h('p', { class: 'muted-p' }, 'SFZ instruments are a .sfz text file plus a folder of samples. Free libraries such as VSCO 2 Community Edition, VCSL and the Salamander piano come this way. oneBand reads the key and velocity mapping, tuning, loops, envelopes and round robins.'),
    drop,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn primary', type: 'button', onclick: async () => go(await RW.pickFolder()) }, RW.ic('folder'), 'Choose folder…'),
      h('button', { class: 'btn', type: 'button', onclick: async () => go(await RW.pickFiles('.zip,.sfz,audio/*,.wav,.flac,.ogg,.aif,.aiff', true)) }, RW.ic('upload'), 'Choose .zip or files…')),
    h('p', { class: 'mod-note' }, 'Samples are copied into this browser, so big libraries need room: load one instrument at a time.'));
  const dlg = RW.dialog({ title: 'Load an SFZ instrument', body, actions: [{ label: 'Cancel' }] });
  return dlg;
};
})();
