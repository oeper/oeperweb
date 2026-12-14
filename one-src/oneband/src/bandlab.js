/* oneBand — rebuild a song exported from BandLab.
   BandLab has no project-file export, but it can download every track as a WAV/M4A stem (all starting at the top
   of the song), each MIDI track as a .mid, and a mixdown. This takes any mix of those (or the .zip BandLab gives
   from the Library) and turns them into a song: stems become audio tracks lined up at bar 1, MIDI becomes editable
   instrument tracks, a mixdown becomes a muted reference. Tempo and key come from the MIDI or are detected. */
(() => {
'use strict';
const RW = window.RW, h = RW.h, ui = RW.ui;
const BL = RW.bandlab = {};

const AUDIO_RX = /\.(wav|wave|mp3|m4a|mp4|aac|ogg|oga|flac|aif|aiff|opus|webm)$/i;
const MIDI_RX = /\.(mid|midi)$/i;
const DRUM_RX = /(^|[^a-z])(drums?|beats?|kit|perc|percussion|hats?|hi-?hats?|kicks?|snares?|claps?|toms?|cymbals?|groove)([^a-z]|$)/i;
const MIX_RX = /(^|[^a-z])(mix ?down|master(ed)?|full ?mix|final mix|stereo mix|bounce)([^a-z]|$)/i;
const SIGS = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '12/8'];

const base = n => n.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
// "Night Drive - Bass", "Night Drive - Keys", "Night Drive" → shared prefix "Night Drive", cut where every name has a word break.
const SEP = /[\s_\-.–—()[\]]/;
const commonPrefix = names => {
  if (names.length < 2) return '';
  let p = names[0];
  for (const n of names) { let i = 0; while (i < p.length && i < n.length && p[i].toLowerCase() === n[i].toLowerCase()) i++; p = p.slice(0, i); }
  const boundary = len => names.every(n => n.length === len || SEP.test(n[len]) || SEP.test(n[len - 1]));
  let len = p.length; while (len > 0 && !boundary(len)) len--;
  p = p.slice(0, len);
  if (p.replace(/[\s_\-.–—(\[]+$/, '').length < 2) return '';
  // keep whole names when the "prefix" is really the instrument ("Vocal 1", "Vocal 2")
  if (names.some(n => { const rest = n.slice(len).replace(/^[\s_\-.–—)\]]+/, ''); return rest && /^\d{1,2}$/.test(rest); })) return '';
  return p;
};
const cleanName = (n, prefix) => {
  let s = n;
  if (prefix && s.toLowerCase().startsWith(prefix.toLowerCase())) s = s.slice(prefix.length);
  s = s.replace(/_/g, ' ').replace(/^[\s\-.–—)\]]+/, '').replace(/^(0\d{1,2}|\d{1,2}(?=\s*[.)\-–]))\s*[.)\-–]?\s*/, '').replace(/\s*[\-–(\[]?\s*(stems?|wav|m4a|audio|midi)\s*[)\]]?\s*$/i, '');
  return s.replace(/\s+/g, ' ').trim();
};

const songNameFrom = prefix => prefix.replace(/[\s_\-.–—(\[]+$/, '').replace(/[\s_\-.–—]*(track|stem|part)s?$/i, '').replace(/[\s_\-.–—(\[]+$/, '').trim();

/* ---------- instrument choice for MIDI parts ---------- */
// Values: 'builtin:…', 'synth:…', 'drums:…', and for the default instrument set 'set:assetId/bank:program' / 'drums:set'.
const setGroups = () => {
  const IS = RW.iset, fonts = IS.on ? IS.fonts() : [], kit = IS.kit() ? ['drums:set'] : [], refs = I => I.mel.map(p => 'set:' + IS.ref(p));
  if (fonts.length === 1) return [[IS.name(), [...kit, ...refs(fonts[0])]]];
  return [...(kit.length ? [[IS.name(), kit]] : []), ...fonts.map(I => [IS.name(I.assetId), refs(I)])];
};
const instLabel = v => {
  if (v === 'drums:set') return 'Drums: ' + RW.iset.kitLabel();
  const rest = v.slice(v.indexOf(':') + 1), p = v.startsWith('set:') && RW.iset.find(rest);
  return p ? p.name : rest;
};
const INST_GROUPS = () => [
  ...setGroups(),
  ['Sampled', Object.keys(RW.BUILTIN_PRESETS).map(k => 'builtin:' + k)],
  ['Synths', Object.keys(RW.SYNTH_PRESETS).map(k => 'synth:' + k)],
  ['Drum kits', Object.keys(RW.DRUM_KITS).map(k => 'drums:' + k)],
];
const instExists = v => INST_GROUPS().some(([, vs]) => vs.includes(v));
// With an instrument set active the guess is translated into the set's closest sound.
BL.guessInstrument = (name, mt) => {
  const v = guessBuiltin(name, mt), IS = RW.iset;
  if (!IS.on) return v;
  if (v.startsWith('drums:')) return IS.kit(mt && mt.program) ? 'drums:set' : v;
  const nm = v.slice(v.indexOf(':') + 1), named = guessBuiltin(name, null) !== 'builtin:Grand Piano' || /piano|keys|grand/i.test(name), known = mt && mt.hasProgram;
  const p = IS.pick({ name, bank: mt ? mt.bank : 0, hasProgram: true, program: known && !named ? mt.program : IS.programOf(RW.makeDef(v.slice(0, v.indexOf(':')), nm)) ?? (mt ? mt.program : 0) });
  return p && p !== 'builtin' ? 'set:' + IS.ref(p) : v;
};
const guessBuiltin = (name, mt) => {
  const n = name.toLowerCase();
  const pick = v => instExists(v) ? v : 'builtin:Grand Piano';
  if ((mt && mt.channel === 9) || DRUM_RX.test(n)) return pick('drums:' + (/lo-?fi/.test(n) ? 'Lo-Fi Kit' : /808|trap|electro|edm|house|techno/.test(n) ? 'Electro Kit' : 'Studio Kit'));
  const rules = [[/808/, 'builtin:808 Bass'], [/\bsub\b/, 'synth:Sub Bass'], [/acid|303/, 'synth:Acid Bass'], [/wobble|dubstep|growl/, 'synth:Wobble Bass'], [/bass/, 'builtin:Picked Bass'],
    [/rhodes|e-?piano|electric piano|\bep\b|wurl/, 'synth:E-Piano'], [/piano|keys|grand/, 'builtin:Grand Piano'], [/(electric|elec|clean).*(gtr|guitar)|(gtr|guitar).*(electric|elec|clean)/, 'builtin:Clean Electric'],
    [/guitar|gtr|acoustic|nylon/, 'builtin:Nylon Guitar'], [/organ/, 'synth:Organ'], [/string|violin|viola|cello|orch/, 'synth:Strings'], [/brass|horn|trumpet|trombone|sax/, 'synth:Brass'],
    [/pad|choir|atmos|ambient|drone/, 'synth:Warm Pad'], [/music ?box/, 'builtin:Music Box'], [/bell|glock|celest/, 'synth:Bell'], [/marimba|mallet|xylo|vibe/, 'builtin:Marimba'],
    [/pluck|harp|arp/, 'synth:Pluck'], [/super ?saw|trance/, 'synth:Super Saw'], [/chip|8-?bit|square|pulse/, 'synth:Chip Pulse'], [/lead|synth|saw/, 'synth:Saw Lead']];
  for (const [rx, v] of rules) if (rx.test(n)) return pick(v);
  if (mt && mt.program) {
    const g = RW.DSP.gmToPreset(mt.program);
    if (g.synth) return pick('synth:' + g.synth);
    const k = Object.keys(RW.BUILTIN_PRESETS).find(k => RW.BUILTIN_PRESETS[k].preset === g.builtin);
    return pick('builtin:' + (k || 'Grand Piano'));
  }
  return 'builtin:Grand Piano';
};
const instSelect = (value, onchange) => {
  const s = h('select', { class: 'dd', 'aria-label': 'Instrument', onchange: () => onchange(s.value) },
    ...INST_GROUPS().map(([label, vs]) => h('optgroup', { label }, ...vs.map(v => h('option', { value: v }, instLabel(v))))));
  s.value = value;
  return s;
};

// The instrument a dropdown value stands for, given the part that will play it (used for importing and for ▶).
const soundDef = (value, midi) => {
  const cat = value.slice(0, value.indexOf(':')), nm = value.slice(value.indexOf(':') + 1);
  if (cat === 'drums') return (nm === 'set' && RW.iset.drumDef(midi.notes, midi.program)) || RW.ui.drumDefFor(midi.notes, nm === 'set' ? 'Studio Kit' : nm);
  const pre = cat === 'set' && RW.iset.find(nm);
  if (pre) return RW.iset.presetDef(pre, midi.hasProgram ? midi.program : undefined);
  return RW.makeDef(cat === 'set' ? 'builtin' : cat, cat === 'set' ? 'Grand Piano' : nm);
};

/* ---------- reading files ---------- */
// Expand .zip files (BandLab's Library "Download Stems" and other bundles) into their entries.
const expand = async files => {
  const out = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      let entries; try { entries = await RW.unzip(await f.arrayBuffer()); } catch (e) { out.push({ name: f.name, error: 'Could not open this .zip' }); continue; }
      for (const e of entries) {
        const nm = e.name.split('/').pop();
        if (!nm || nm.startsWith('.') || e.name.includes('__MACOSX')) continue;
        if (!AUDIO_RX.test(nm) && !MIDI_RX.test(nm)) continue;
        const buf = e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength);
        out.push({ name: nm, arrayBuffer: async () => buf });
      }
    } else out.push(f);
  }
  return out;
};

BL.open = (initialFiles) => {
  const st = { items: [], name: '', nameTouched: false, bpm: RW.project.bpm, bpmTouched: false, bpmNote: '', sig: '4/4', sigTouched: false,
    key: RW.project.key, scale: RW.project.scale, keyTouched: false, keyNote: '', dest: 'new', busy: 0 };
  let seq = 0;

  /* ----- layout ----- */
  const step = (title, ...kids) => h('li', null, h('b', null, title), ' ', ...kids);
  const path = t => h('span', { class: 'bl-path' }, t);
  const how = h('details', { class: 'bl-how', open: true },
    h('summary', null, 'How to get your song out of BandLab'),
    h('ol', null,
      step('Watch.', 'Press ', h('b', null, 'Watch my downloads'), ' below and pick your Downloads folder.'),
      step('Download the tracks.', h('a', { class: 'linkish', href: 'https://www.bandlab.com/library', target: '_blank', rel: 'noopener' }, 'Open BandLab'), '. In its Studio choose ', path('Project › Download › Tracks'), ', pick ', h('b', null, 'WAV'), ' and press Download on every track (from the Library, ', path('⋯ › Download Stems'), ' gets them in one .zip). Each file shows up here as it lands.'),
      step('MIDI and mixdown (optional).', 'For parts to edit note by note, use a track’s ', path('⋯ › Export as Audio/MIDI'), '. ', path('Project › Download › Mixdown As'), ' adds the finished mix, muted, to compare against.'),
      step('Import.', 'Stems start at the top of the song in BandLab, so they line up at bar 1 by themselves.')),
    h('p', { class: 'bl-small' }, 'BandLab doesn’t export its project file, so effects and instrument sounds come across only inside the audio stems. MIDI parts get the closest oneBand instrument, which you can change.'));
  const watch = RW.watchPanel({ onFiles: fs => add(fs) });
  const fileIn = h('button', { class: 'btn', type: 'button', onclick: async () => { const fs = await RW.pickFiles('audio/*,.wav,.m4a,.mp3,.mp4,.ogg,.flac,.mid,.midi,.zip', true); if (fs.length) add(fs); } }, RW.ic('upload'), 'Choose files');
  const drop = h('div', { class: 'bl-drop' }, RW.ic('wave'), h('div', { class: 'bl-drop-text' }, h('b', null, 'Or drop your BandLab files or folder here'), h('small', null, 'WAV or M4A tracks, MIDI files, the mixdown, or a .zip of them')), fileIn);
  const listHead = h('div', { class: 'bl-list-head' });
  const list = h('div', { class: 'bl-list', role: 'list', 'aria-label': 'Files to import' });

  const nameIn = h('input', { class: 'field', id: 'bl-name', 'aria-label': 'Song name', placeholder: 'BandLab song', oninput: () => { st.name = nameIn.value; st.nameTouched = true; } });
  const bpmIn = h('input', { class: 'num', id: 'bl-bpm', type: 'number', min: 20, max: 300, step: 0.01, 'aria-label': 'Tempo in BPM', oninput: () => { st.bpm = +bpmIn.value || st.bpm; st.bpmTouched = true; bpmNote.textContent = 'Set by you'; } });
  const bpmNote = h('div', { class: 'bl-note' });
  const scaleBpm = k => { st.bpm = Math.round(RW.clamp(st.bpm * k, 20, 300) * 100) / 100; st.bpmTouched = true; bpmIn.value = st.bpm; bpmNote.textContent = 'Set by you'; };
  const sigSel = RW.select(SIGS, st.sig, v => { st.sig = v; st.sigTouched = true; }, { 'aria-label': 'Time signature', id: 'bl-sig' });
  const keySel = RW.select(RW.NOTE_NAMES.map((n, i) => ({ label: n, value: i })), st.key, v => { st.key = +v; st.keyTouched = true; keyNote.textContent = 'Set by you'; }, { 'aria-label': 'Key' });
  const scaleSel = RW.select(Object.keys(RW.SCALES), st.scale, v => { st.scale = v; st.keyTouched = true; keyNote.textContent = 'Set by you'; }, { 'aria-label': 'Scale' });
  const keyNote = h('div', { class: 'bl-note' });
  const destNew = h('button', { class: 'seg on', type: 'button', onclick: () => setDest('new') }, 'A new song');
  const destCur = h('button', { class: 'seg', type: 'button', onclick: () => setDest('cur') }, 'This song');
  const destNote = h('div', { class: 'bl-note' });
  const songOnly = [];
  const row = (label, forId, ...kids) => { const l = h('label', forId ? { for: forId } : null, label); const c = h('div', { class: 'bl-cell' }, ...kids); return [l, c]; };
  const [nameL, nameC] = row('Song name', 'bl-name', nameIn);
  const [sigL, sigC] = row('Time signature', 'bl-sig', sigSel);
  const [keyL, keyC] = row('Key', null, h('div', { class: 'bl-inline' }, keySel, scaleSel), keyNote);
  songOnly.push(nameL, nameC, sigL, sigC, keyL, keyC);
  const settings = h('div', { class: 'form-grid bl-settings' },
    ...row('Bring into', null, h('div', { class: 'segs' }, destNew, destCur), destNote),
    nameL, nameC,
    ...row('Tempo', 'bl-bpm', h('div', { class: 'bl-inline' }, bpmIn, h('span', { class: 'muted' }, 'BPM'),
      h('button', { class: 'btn small', type: 'button', title: 'Half the tempo', onclick: () => scaleBpm(0.5) }, '½'),
      h('button', { class: 'btn small', type: 'button', title: 'Double the tempo', onclick: () => scaleBpm(2) }, '×2')), bpmNote),
    sigL, sigC, keyL, keyC);
  const body = h('div', { class: 'bl' }, how, watch, drop, listHead, list, settings);

  const setDest = v => {
    st.dest = v; destNew.classList.toggle('on', v === 'new'); destCur.classList.toggle('on', v === 'cur');
    songOnly.forEach(e => { e.hidden = v !== 'new'; });
    destNote.textContent = v === 'new' ? 'Your current song is saved first and stays in Your songs.' : `Adds the tracks to “${RW.project.name}”. Changing the tempo here changes this song’s tempo.`;
    if (v === 'cur' && !st.bpmTouched) { st.bpm = RW.project.bpm; bpmIn.value = st.bpm; bpmNote.textContent = 'This song’s tempo'; }
    if (v === 'new') analyse();
  };

  /* ----- file rows ----- */
  const renderList = () => {
    const ready = st.items.filter(i => i.status === 'ready');
    const n = k => ready.filter(i => i.kind === k && i.role !== 'skip').length;
    listHead.replaceChildren(...(st.items.length ? [h('span', null, `${st.items.length} file${st.items.length > 1 ? 's' : ''}`), h('span', { class: 'muted' }, ` · ${n('audio')} audio, ${n('midi')} MIDI`),
      st.busy ? h('span', { class: 'muted' }, ' · reading…') : ''] : []));
    list.replaceChildren(...st.items.map(it => {
      const badge = h('span', { class: 'bl-badge' + (it.kind === 'midi' ? ' midi' : '') }, it.kind === 'midi' ? 'MIDI' : 'AUDIO');
      const nm = h('input', { class: 'bl-name', value: it.name, 'aria-label': 'Track name for ' + it.file, onchange: () => { it.name = nm.value.trim() || it.name; it.named = true; } });
      const info = h('span', { class: 'bl-info', title: it.file },
        it.status === 'loading' ? 'Reading…' : it.status === 'error' ? 'Unreadable' : it.kind === 'audio' ? `${Math.floor(it.buf.duration / 60)}:${String(Math.floor(it.buf.duration % 60)).padStart(2, '0')} · ${it.buf.numberOfChannels > 1 ? 'stereo' : 'mono'}` : `${it.midi.notes.length} notes`);
      const del = RW.btn('close', 'Remove ' + it.file, () => { st.items = st.items.filter(x => x !== it); renderList(); analyse(); });
      const kids = [badge, nm, info, del];
      if (it.status === 'error') kids.push(h('div', { class: 'bl-hint err' }, it.error));
      if (it.status === 'ready') {
        const roles = it.kind === 'audio'
          ? [{ label: 'Audio track', value: 'track' }, { label: 'Reference (muted)', value: 'ref' }, { label: 'Leave out', value: 'skip' }]
          : [{ label: 'Editable notes', value: 'track' }, { label: 'Editable notes, muted', value: 'muted' }, { label: 'Leave out', value: 'skip' }];
        const opts = h('div', { class: 'bl-opts' },
          h('label', null, 'Use as', RW.select(roles, it.role, v => { it.role = v; it.roleTouched = true; it.hint = ''; renderList(); analyse(); }, { 'aria-label': 'Use ' + it.name + ' as' })),
          it.kind === 'midi' ? h('span', { class: 'bl-sound' }, h('label', null, 'Sound', instSelect(it.inst, v => { RW.auditionStop(); it.inst = v; it.instTouched = true; analyse(); })),
            RW.previewButton(it.name, () => soundDef(it.inst, it.midi))) : null,
          h('label', null, 'Starts at bar', h('input', { class: 'num bl-bar', type: 'number', min: 1, step: 1, value: it.startBar, 'aria-label': 'Start bar for ' + it.name, onchange: e => { it.startBar = Math.max(1, Math.round(+e.target.value || 1)); } })));
        kids.push(opts);
        if (it.hint) kids.push(h('div', { class: 'bl-hint' }, it.hint));
      }
      return h('div', { class: 'bl-row' + (it.role === 'skip' ? ' skip' : ''), role: 'listitem' }, ...kids);
    }));
  };

  // Names, roles and instruments are worked out again whenever files are added, until the user edits a row.
  const assignNames = () => {
    const good = st.items.filter(i => i.status !== 'error');
    const prefix = commonPrefix(good.map(i => base(i.file)));
    if (!st.nameTouched) { st.name = songNameFrom(prefix) || (good.length === 1 ? base(good[0].file) : ''); nameIn.value = st.name; }
    const audioCount = good.filter(i => i.kind === 'audio').length, midiCount = good.filter(i => i.kind === 'midi').length;
    for (const it of good) {
      const raw = base(it.file), cleaned = cleanName(raw, prefix);
      if (!it.named) it.name = it.midiName && /^track ?\d*$/i.test(cleaned) ? it.midiName : (cleaned || (it.kind === 'audio' ? 'Mixdown' : raw));
      if (it.kind === 'audio') {
        it.drum = DRUM_RX.test(it.name);
        if (it.roleTouched) continue;
        const looksMix = !cleaned || MIX_RX.test(raw);
        it.role = looksMix && (audioCount > 1 || midiCount) ? 'ref' : 'track';
        it.hint = it.role === 'ref' ? 'Looks like the full mix, so it comes in muted for reference. Switch it to “Audio track” to hear it.' : '';
      }
    }
    // A part downloaded both as audio and as MIDI: keep the audio playing, bring the MIDI in muted for editing.
    const audioNames = new Set(good.filter(i => i.kind === 'audio').map(i => i.name.toLowerCase()));
    for (const it of good) if (it.kind === 'midi') {
      if (!it.instTouched) it.inst = BL.guessInstrument(it.name, it.midi);
      if (it.roleTouched) continue;
      if (audioNames.has(it.name.toLowerCase())) { it.role = 'muted'; it.hint = 'The audio stem already plays this part, so the MIDI comes in muted for editing.'; }
      else { it.role = 'track'; it.hint = ''; }
    }
  };

  const add = async files => {
    await RW.iset.ready();
    const fs = await expand(files);
    const fresh = [];
    for (const f of fs) {
      if (st.items.some(x => x.file === f.name && x.size === f.size)) continue;
      const before = st.items.length;
      if (f.error) { st.items.push({ uid: ++seq, file: f.name, kind: 'audio', status: 'error', error: f.error, role: 'skip', name: base(f.name), startBar: 1 }); continue; }
      if (MIDI_RX.test(f.name)) {
        let data; try { data = RW.DSP.readMidi(await f.arrayBuffer()); } catch (e) { st.items.push({ uid: ++seq, file: f.name, kind: 'midi', status: 'error', error: e.message || 'Could not read this MIDI file', role: 'skip', name: base(f.name), startBar: 1 }); continue; }
        const parts = data.tracks.filter(t => t.notes.length);
        if (!parts.length) { st.items.push({ uid: ++seq, file: f.name, kind: 'midi', status: 'error', error: 'This MIDI file has no notes', role: 'skip', name: base(f.name), startBar: 1 }); continue; }
        parts.forEach((t, i) => {
          const file = parts.length > 1 ? f.name.replace(/(\.[^.]+)$/, ` ${i + 1}$1`) : f.name;
          const it = { uid: ++seq, file, kind: 'midi', status: 'ready', role: 'track', startBar: 1, midiName: t.name && !/^track ?\d*$/i.test(t.name) ? t.name : '',
            midi: { notes: t.notes, channel: t.channel, program: t.program, bank: t.bank, hasProgram: t.hasProgram, bpm: data.bpm, hasTempo: data.hasTempo, sig: data.sig, hasSig: data.hasSig } };
          st.items.push(it); fresh.push(it);
        });
      } else if (AUDIO_RX.test(f.name)) {
        const it = { uid: ++seq, file: f.name, kind: 'audio', status: 'loading', role: 'track', startBar: 1 };
        st.items.push(it); fresh.push(it);
        st.busy++;
        (async () => {
          try { it.raw = await f.arrayBuffer(); it.buf = await RW.decodeAudio(it.raw.slice(0)); it.status = 'ready'; }
          catch (e) { it.status = 'error'; it.role = 'skip'; it.error = /\.m4a$|\.mp4$|\.aac$/i.test(f.name) ? 'This browser could not decode the file. Download the tracks from BandLab as WAV instead.' : 'Could not read this audio file.'; }
          st.busy--; assignNames(); renderList(); if (!st.busy) analyse();
        })();
      } else st.items.push({ uid: ++seq, file: f.name, kind: 'audio', status: 'error', error: 'Not an audio or MIDI file', role: 'skip', name: base(f.name), startBar: 1 });
      if (st.items.length === before + 1) st.items[before].size = f.size;
    }
    if (st.items.length) how.open = false;
    assignNames(); renderList();
    if (!st.busy) analyse();
  };

  /* ----- tempo, meter and key ----- */
  let analyseTimer = 0;
  const analyse = () => {
    clearTimeout(analyseTimer);
    analyseTimer = setTimeout(() => {
      const use = st.items.filter(i => i.status === 'ready' && i.role !== 'skip');
      const midi = use.filter(i => i.kind === 'midi'), audio = use.filter(i => i.kind === 'audio');
      if (!use.length) { bpmNote.textContent = ''; keyNote.textContent = ''; return; }
      if (st.dest === 'new' && !st.bpmTouched) {
        const withTempo = midi.find(i => i.midi.hasTempo);
        if (withTempo) { st.bpm = withTempo.midi.bpm; bpmNote.textContent = 'From the MIDI file'; }
        else if (audio.length) {
          bpmNote.textContent = 'Listening for the beat…';
          const t = RW.DSP.detectTempo(audio.filter(i => i.role === 'track').map(i => i.buf).concat(audio.some(i => i.role === 'track') ? [] : audio.map(i => i.buf)));
          if (t) { st.bpm = t.bpm; bpmNote.textContent = 'Detected from the audio. Use ½ or ×2 if it feels twice too fast or slow, or type BandLab’s tempo.'; }
          else bpmNote.textContent = 'Could not hear a steady beat. Type the tempo from BandLab.';
        } else bpmNote.textContent = 'The MIDI file has no tempo. Type the tempo from BandLab.';
        bpmIn.value = st.bpm;
      }
      if (st.dest === 'new' && !st.sigTouched) { const m = midi.find(i => i.midi.hasSig); if (m) { const v = m.midi.sig.join('/'); if (SIGS.includes(v)) { st.sig = v; sigSel.value = v; } } }
      if (st.dest === 'new' && !st.keyTouched) {
        const notes = midi.filter(i => !i.inst.startsWith('drums:')).flatMap(i => i.midi.notes);
        const bufs = audio.filter(i => !i.drum).map(i => i.buf);
        const k = (notes.length || bufs.length) ? RW.DSP.detectKey({ buffers: bufs, notes }) : null;
        if (k) {
          st.key = k.key; st.scale = RW.SCALES[k.scale] ? k.scale : 'major'; keySel.value = st.key; scaleSel.value = st.scale;
          const alt = k.alt && RW.SCALES[k.alt.scale] ? k.alt : null;
          keyNote.replaceChildren((notes.length ? 'Detected from the MIDI notes' : 'Detected from the audio') + (alt ? ' · could also be ' : ''),
            alt ? h('button', { class: 'linkish', type: 'button', onclick: () => { st.key = alt.key; st.scale = alt.scale; st.keyTouched = true; keySel.value = st.key; scaleSel.value = st.scale; keyNote.textContent = 'Set by you'; } }, `${RW.NOTE_NAMES[alt.key]} ${alt.scale}`) : '');
        } else keyNote.textContent = '';
      }
    }, 60);
  };

  /* ----- build the song ----- */
  const run = async () => {
    if (st.busy) { RW.toast('Still reading your files…'); return false; }
    const use = st.items.filter(i => i.status === 'ready' && i.role !== 'skip');
    if (!use.length) { RW.toast('Add your BandLab files first', 'err'); return false; }
    const bpm = RW.clamp(+st.bpm || 120, 20, 300);
    const box = h('div', { class: 'busy-cover', role: 'status' }, h('div', { class: 'spinner' }), h('span', null, 'Building your song…'));
    document.body.append(box);
    try {
      for (const it of use) if (it.kind === 'audio' && !it.assetId) it.assetId = await RW.assets.addDecoded(it.file, it.raw, it.buf);
      const order = [...use.filter(i => i.role !== 'ref'), ...use.filter(i => i.role === 'ref')];
      const build = (P, startIndex) => order.map((it, k) => {
        const bpb = RW.bpb(P), spb = 60 / P.bpm, start = (it.startBar - 1) * bpb;
        let tr;
        if (it.kind === 'audio') {
          tr = RW.newTrack('audio', null, it.name + (it.role === 'ref' ? ' (reference)' : ''));
          const len = it.buf.duration / spb;
          tr.regions.push({ id: RW.uid('r_'), name: it.name, start, length: len, clipLen: len, asset: it.assetId, offset: 0, gain: 1 });
          tr.volume = 1; // stems already carry BandLab's mix levels
          if (it.role === 'ref') tr.mute = true;
        } else {
          const def = soundDef(it.inst, it.midi);
          tr = RW.newTrack(it.inst.startsWith('drums:') ? 'drums' : 'inst', def, it.name);
          const end = Math.max(...it.midi.notes.map(n => n.t + n.d));
          const len = Math.max(bpb, Math.ceil(end / bpb - 1e-6) * bpb);
          tr.regions.push({ id: RW.uid('r_'), name: it.name, start, length: len, clipLen: len, notes: it.midi.notes.map(n => ({ ...n })) });
          if (it.role === 'muted') tr.mute = true;
        }
        tr.color = RW.TRACK_COLORS[(startIndex + k) % RW.TRACK_COLORS.length];
        return tr;
      });
      if (st.dest === 'new') {
        await RW.saveProject();
        const P = RW.emptyProject(st.name.trim() || 'BandLab song');
        Object.assign(P, { bpm, sig: st.sig.split('/').map(Number), key: st.key, scale: st.scale });
        const prev = RW.project; RW.project = P;
        try { P.tracks = build(P, 0); } finally { RW.project = prev; }
        const bpb = RW.bpb(P);
        P.loop = { on: false, start: 0, end: Math.max(bpb * 4, Math.ceil(RW.songEnd(P) / bpb) * bpb) };
        RW.setProject(P);
        await RW.saveProject();
      } else {
        if (Math.abs(bpm - RW.project.bpm) > 1e-6) ui.setBpm(bpm);
        RW.commit(() => { const P = RW.project; for (const t of build(P, P.tracks.length)) P.tracks.push(t); }, 'tracks');
      }
      const a = order.filter(i => i.kind === 'audio').length, m = order.length - a;
      RW.toast(`Imported ${a ? a + ' audio track' + (a > 1 ? 's' : '') : ''}${a && m ? ' and ' : ''}${m ? m + ' MIDI track' + (m > 1 ? 's' : '') : ''} from BandLab`);
      ui.seek(0);
    } catch (e) {
      console.error(e); RW.toast('Import failed: ' + (e.message || e), 'err'); return false;
    } finally { box.remove(); }
  };

  const d = RW.dialog({ title: 'Import a song from BandLab', wide: true, body, onClose: () => { watch.stop(); RW.auditionStop(); }, actions: [{ label: 'Cancel' }, { label: 'Import', primary: true, action: run }] });
  // the whole dialog accepts dropped files
  const back = d.el.parentElement;
  back.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  back.addEventListener('dragleave', e => { if (!back.contains(e.relatedTarget)) drop.classList.remove('over'); });
  back.addEventListener('drop', async e => { e.preventDefault(); drop.classList.remove('over'); if (!e.dataTransfer) return; const fs = await RW.filesFromDrop(e.dataTransfer); if (fs.length) add(fs); });
  setDest('new');
  bpmIn.value = st.bpm;
  BL.current = { st, add, run, analyse, close: d.close };
  if (initialFiles && initialFiles.length) add(initialFiles);
  return BL.current;
};
})();
