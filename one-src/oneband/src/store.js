/* oneBand — storage (IndexedDB), assets, history, project lifecycle */
(() => {
'use strict';
const RW = window.RW;

/* ---------- IndexedDB (optional: everything degrades to memory) ---------- */
RW.idb = {
  db: null,
  open() {
    if (this.p) return this.p;
    this.p = new Promise(res => {
      try {
        const r = indexedDB.open('riffwright', 2);
        r.onupgradeneeded = () => {
          const d = r.result;
          for (const s of ['assets', 'assetMeta', 'projects', 'library']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
        };
        r.onsuccess = () => res(this.db = r.result);
        r.onerror = () => res(null);
        r.onblocked = () => res(null);
      } catch { res(null); }
    });
    return this.p;
  },
  async run(store, mode, fn) {
    const db = await this.open();
    if (!db) return undefined;
    return new Promise(res => {
      try {
        const t = db.transaction(store, mode); const req = fn(t.objectStore(store));
        t.oncomplete = () => res(req && req.result); t.onerror = () => res(undefined); t.onabort = () => res(undefined);
      } catch { res(undefined); }
    });
  },
  get(s, id) { return this.run(s, 'readonly', st => st.get(id)); },
  put(s, v) { return this.run(s, 'readwrite', st => st.put(v)); },
  del(s, id) { return this.run(s, 'readwrite', st => st.delete(id)); },
  async all(s) { return (await this.run(s, 'readonly', st => st.getAll())) || []; },
};

/* ---------- audio context ---------- */
RW.audioCtx = () => {
  if (!RW._ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    RW._ctx = new AC({ latencyHint: 'interactive' });
  }
  return RW._ctx;
};
RW.decodeAudio = ab => new Promise((res, rej) => {
  try { const p = RW.audioCtx().decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); } catch (e) { rej(e); }
});

/* ---------- assets: user samples and soundfonts ---------- */
const AUDIO_EXT = /\.(wav|wave|mp3|ogg|oga|flac|m4a|aac|aif|aiff|opus|webm)$/i;
RW.assets = {
  meta: new Map(), raw: new Map(), buffers: new Map(), resolved: new Map(), sf2: new Map(), peaks: new Map(),
  async init() {
    const rows = await RW.idb.all('assetMeta');
    for (const m of rows) this.meta.set(m.id, m);
  },
  kindOf(name) { return /\.sf[23]$/i.test(name) ? 'sf2' : AUDIO_EXT.test(name) ? 'audio' : null; },
  list(kind) { return [...this.meta.values()].filter(m => !kind || m.kind === kind).sort((a, b) => (b.added || 0) - (a.added || 0)); },
  // Keeps a file in IndexedDB. Browsers refuse single values over about 128 MB, so big SoundFonts go in as a Blob. False = it could not be saved.
  async keep(id, data) {
    if (!(await RW.idb.open())) return true; // no storage at all: everything lives in memory
    return (await RW.idb.put('assets', { id, data: data.byteLength > 64 * 1048576 ? new Blob([data]) : data })) !== undefined;
  },
  async add(name, kind, data, id, extra) {
    // The same file added twice (re-imported pack, re-uploaded sample) reuses the stored copy.
    const hash = RW.crc32(new Uint8Array(data));
    if (!id) for (const m of this.meta.values()) if (m.kind === kind && m.size === data.byteLength && m.hash === hash) {
      // Listed but its data is gone (an earlier save failed): this copy brings it back.
      if (!this.raw.has(m.id) && await RW.idb.run('assets', 'readonly', st => st.count(m.id)) === 0) { this.raw.set(m.id, data); await this.keep(m.id, data); RW.bus.emit('assets'); }
      return m.id;
    }
    id = id || RW.uid('a_');
    const meta = Object.assign({ id, name, kind, size: data.byteLength, hash, added: Date.now() }, extra || {});
    this.meta.set(id, meta); this.raw.set(id, data);
    if (await this.keep(id, data)) await RW.idb.put('assetMeta', meta);
    else RW.toast(`“${name}” is too big for this browser's storage. It works until you close this page.`, 'err');
    RW.bus.emit('assets');
    return id;
  },
  async addFile(file) {
    const kind = this.kindOf(file.name);
    if (!kind) throw new Error(file.name + ' is not an audio file or SoundFont.');
    const data = await file.arrayBuffer();
    const id = await this.add(file.name, kind, data);
    if (kind === 'audio') {
      try { await this.getBuffer(id); } catch (e) { await this.remove(id); throw new Error('Could not decode ' + file.name + '. Try WAV, MP3, OGG or FLAC.'); }
    } else {
      try { await RW.SF2.checkDecodable(await this.getSF2(id)); } catch (e) { await this.remove(id); throw e; }
    }
    return id;
  },
  // Store an audio file that has already been decoded, so it is not decoded twice.
  async addDecoded(name, data, audioBuffer, extra) {
    const id = await this.add(name, 'audio', data, null, extra);
    if (!this.resolved.has(id)) { this.buffers.set(id, Promise.resolve(audioBuffer)); this.resolved.set(id, audioBuffer); }
    if (data.byteLength > 256 * 1024) this.raw.delete(id); // stored in IndexedDB; the decoded copy is what plays
    return id;
  },
  async addBuffer(name, audioBuffer) {
    const wav = RW.encodeWav(audioBuffer, 16);
    const id = await this.add(name, 'audio', wav);
    this.buffers.set(id, Promise.resolve(audioBuffer)); this.resolved.set(id, audioBuffer);
    return id;
  },
  async remove(id) {
    this.meta.delete(id); this.raw.delete(id); this.buffers.delete(id); this.resolved.delete(id); this.sf2.delete(id); this.peaks.delete(id);
    await RW.idb.del('assets', id); await RW.idb.del('assetMeta', id);
    RW.bus.emit('assets');
  },
  async rename(id, name) { const m = this.meta.get(id); if (!m) return; m.name = name; await RW.idb.put('assetMeta', m); RW.bus.emit('assets'); },
  async getRaw(id) {
    if (this.raw.has(id)) return this.raw.get(id);
    const r = await RW.idb.get('assets', id);
    if (r && r.data) { const data = r.data instanceof Blob ? await r.data.arrayBuffer() : r.data; this.raw.set(id, data); return data; }
    return null;
  },
  getBuffer(id) {
    if (this.buffers.has(id)) return this.buffers.get(id);
    const p = (async () => {
      const raw = await this.getRaw(id);
      if (!raw) throw new Error('A sample used by this project is missing from this browser.');
      const b = await RW.decodeAudio(raw.slice(0));
      this.resolved.set(id, b);
      // The decoded copy is what plays; the original stays in IndexedDB (getRaw reloads it).
      if (raw.byteLength > 256 * 1024) this.raw.delete(id);
      return b;
    })();
    this.buffers.set(id, p);
    p.catch(() => this.buffers.delete(id));
    return p;
  },
  getSF2(id) {
    if (this.sf2.has(id)) return this.sf2.get(id);
    const p = (async () => {
      const raw = await this.getRaw(id);
      if (!raw) throw new Error(`${this.meta.has(id) ? `The SoundFont “${this.name(id)}”` : 'A SoundFont this song uses'} is missing from this browser. Load its file again to bring it back.`);
      return RW.SF2.parse(raw);
    })();
    this.sf2.set(id, p);
    p.catch(() => this.sf2.delete(id));
    return p;
  },
  name(id) { const m = this.meta.get(id); return m ? m.name.replace(/\.[^.]+$/, '') : 'Missing sample'; },
  peaksFor(id, buf) {
    if (this.peaks.has(id)) return this.peaks.get(id);
    const per = Math.max(1, Math.floor(buf.sampleRate / 400));
    const n = Math.ceil(buf.length / per); const out = new Float32Array(n);
    const chs = []; for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    for (let i = 0; i < n; i++) {
      let m = 0; const s = i * per, e = Math.min(buf.length, s + per);
      for (const d of chs) for (let j = s; j < e; j += 2) { const a = d[j] < 0 ? -d[j] : d[j]; if (a > m) m = a; }
      out[i] = m;
    }
    const pk = { data: out, rate: buf.sampleRate / per };
    this.peaks.set(id, pk);
    return pk;
  },
};
const reversed = new WeakMap();
RW.reversedBuffer = buf => {
  if (reversed.has(buf)) return reversed.get(buf);
  const r = RW.audioCtx().createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) { const s = buf.getChannelData(c), d = r.getChannelData(c); for (let i = 0, n = s.length; i < n; i++) d[i] = s[n - 1 - i]; }
  reversed.set(buf, r);
  return r;
};

/* ---------- which assets a project needs ---------- */
RW.projectAssetIds = P => {
  const ids = new Set();
  const inst = d => {
    if (!d) return;
    if (d.assetId) ids.add(d.assetId);
    (d.zones || []).forEach(z => z.assetId && ids.add(z.assetId));
    (d.pads || []).forEach(p => p.assetId && ids.add(p.assetId));
  };
  for (const t of P.tracks) { inst(t.instrument); t.regions.forEach(r => r.asset && ids.add(r.asset)); }
  return [...ids];
};

/* ---------- history ---------- */
RW.history = {
  undo: [], redo: [], open: false,
  begin() { // one snapshot per gesture
    if (this.open) return;
    this.open = true;
    this.undo.push(JSON.stringify(RW.project));
    if (this.undo.length > 200) this.undo.shift();
    this.redo.length = 0;
    queueMicrotask(() => { this.open = false; });
  },
  restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(RW.project));
    RW.project = JSON.parse(from.pop());
    RW.ensureSelection();
    RW.changed('all');
  },
  doUndo() { this.restore(this.undo, this.redo); },
  doRedo() { this.restore(this.redo, this.undo); },
  clear() { this.undo.length = 0; this.redo.length = 0; },
};
RW.begin = () => {
  if (RW.project) delete RW.project.starter; // edited: no longer the untouched demo song
  RW.history.begin();
};
// scope: 'all' | 'tracks' | 'regions' | 'notes' | 'param' | 'meta' | 'fx' | 'inst' | 'auto'
RW.changed = (scope = 'all', from = null) => {
  RW.bus.emit('project', scope, from);
  RW.saveSoon();
};
RW.commit = (fn, scope = 'all', from = null) => { RW.begin(); fn(); RW.changed(scope, from); };

/* ---------- project lookups ---------- */
RW.track = id => RW.project.tracks.find(t => t.id === id);
RW.regionById = id => { for (const t of RW.project.tracks) { const r = t.regions.find(x => x.id === id); if (r) return { track: t, region: r }; } return null; };
RW.bpb = (P = RW.project) => P.sig[0] * 4 / P.sig[1];
RW.spb = (P = RW.project) => 60 / P.bpm;
RW.songEnd = (P = RW.project) => { let e = 0; for (const t of P.tracks) for (const r of t.regions) e = Math.max(e, r.start + r.length); return e; };

/* ---------- persistence ---------- */
let saveTimer = null;
RW.saveSoon = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => RW.saveProject(), 1200);
  RW.bus.emit('dirty');
};
RW.saveProject = async () => {
  clearTimeout(saveTimer);
  const P = RW.project; if (!P) return;
  P.updated = Date.now();
  await RW.idb.put('projects', { id: P.id, name: P.name, updated: P.updated, data: JSON.stringify(P) });
  RW.ls.set('current', P.id);
  RW.bus.emit('saved');
};
RW.listProjects = async () => (await RW.idb.all('projects')).map(p => ({ id: p.id, name: p.name, updated: p.updated })).sort((a, b) => b.updated - a.updated);
RW.loadProjectById = async id => {
  const r = await RW.idb.get('projects', id);
  if (!r) return false;
  RW.setProject(JSON.parse(r.data));
  return true;
};
RW.setProject = P => {
  RW.migrate(P);
  if (RW.engine) RW.engine.stop();
  RW.project = P;
  RW.history.clear();
  RW.state.selTrack = P.tracks[0] ? P.tracks[0].id : null;
  RW.state.selRegions = new Set();
  RW.state.editRegion = null;
  RW.state.playhead = 0;
  RW.ls.set('current', P.id);
  RW.changed('all');
  RW.bus.emit('loaded');
};
RW.migrate = P => {
  P.v = P.v || 1;
  P.tuning = P.tuning || { a4: 440, edo: 12 };
  P.loop = P.loop || { on: false, start: 0, end: 16 };
  P.sig = P.sig || [4, 4];
  P.masterFx = P.masterFx || [];
  P.masterVol = P.masterVol ?? 0.85;
  P.swing = P.swing || 0; P.swingGrid = P.swingGrid || 0.25;
  P.key = P.key ?? 0; P.scale = P.scale || 'minor';
  for (const t of P.tracks) {
    t.fx = t.fx || []; t.auto = t.auto || []; t.regions = t.regions || [];
    t.volume = t.volume ?? 0.8; t.pan = t.pan ?? 0;
    for (const r of t.regions) { r.clipLen = r.clipLen || r.length; if (r.notes) r.notes.forEach(n => { n.v = n.v ?? 0.8; }); }
  }
  return P;
};
RW.ensureSelection = () => {
  const P = RW.project, s = RW.state;
  if (!P.tracks.find(t => t.id === s.selTrack)) s.selTrack = P.tracks[0] ? P.tracks[0].id : null;
  for (const id of [...s.selRegions]) if (!RW.regionById(id)) s.selRegions.delete(id);
  if (s.editRegion && !RW.regionById(s.editRegion)) s.editRegion = null;
};

/* ---------- export / import of whole projects (zip with samples) ---------- */
RW.exportProjectZip = async () => {
  const P = RW.project; const enc = new TextEncoder();
  const files = [{ name: 'project.json', data: enc.encode(JSON.stringify(P, null, 1)) }];
  const index = {};
  for (const id of RW.projectAssetIds(P)) {
    const raw = await RW.assets.getRaw(id); const m = RW.assets.meta.get(id);
    if (!raw || !m) continue;
    const fname = 'samples/' + id + '__' + RW.safeName(m.name);
    index[id] = { file: fname, name: m.name, kind: m.kind };
    files.push({ name: fname, data: new Uint8Array(raw) });
  }
  files.push({ name: 'samples.json', data: enc.encode(JSON.stringify(index)) });
  await RW.saveFile(RW.safeName(P.name) + '.oneband.zip', RW.zip(files));
};
RW.importZip = async (file, opts = {}) => {
  const entries = await RW.unzip(await file.arrayBuffer());
  const projEntry = entries.find(e => /(^|\/)project\.json$/.test(e.name));
  const dec = new TextDecoder();
  if (projEntry) {
    const P = JSON.parse(dec.decode(projEntry.data));
    const idxE = entries.find(e => /(^|\/)samples\.json$/.test(e.name));
    const index = idxE ? JSON.parse(dec.decode(idxE.data)) : {};
    for (const id in index) {
      const e = entries.find(x => x.name.endsWith(index[id].file));
      if (e && !RW.assets.meta.has(id)) await RW.assets.add(index[id].name, index[id].kind, e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength), id);
    }
    P.id = RW.uid('p_');
    RW.setProject(P);
    RW.toast('Opened ' + P.name);
    return 'project';
  }
  // an SFZ instrument (or a library of them)
  if (RW.SFZ && entries.some(e => /\.sfz$/i.test(e.name))) { await RW.SFZ.open(RW.SFZ.zipEntries(entries), opts); return 'sfz'; }
  // otherwise treat it as a sample pack
  let n = 0;
  for (const e of entries) {
    const base = e.name.split('/').pop();
    const kind = RW.assets.kindOf(base);
    if (!kind) continue;
    try { await RW.assets.add(base, kind, e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength)); n++; } catch { /* skip */ }
  }
  RW.toast(n ? `Added ${n} sound${n > 1 ? 's' : ''} from ${file.name}` : 'No audio files or SoundFonts found in ' + file.name, n ? '' : 'err');
  return 'pack';
};

/* ---------- instrument library (saved presets, across projects) ---------- */
RW.library = {
  items: [],
  async init() { this.items = (await RW.idb.all('library')).sort((a, b) => a.name.localeCompare(b.name)); },
  async save(name, def) {
    const it = { id: RW.uid('i_'), name, def: RW.clone(def), added: Date.now() };
    it.def.name = name;
    this.items.push(it); this.items.sort((a, b) => a.name.localeCompare(b.name));
    await RW.idb.put('library', it); RW.bus.emit('library');
    return it;
  },
  async remove(id) { this.items = this.items.filter(i => i.id !== id); await RW.idb.del('library', id); RW.bus.emit('library'); },
};
})();
