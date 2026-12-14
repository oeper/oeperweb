/* oneBand — default instrument set.
   Pick a SoundFont, or a mix of several, as "the" set and the app takes its instruments from it: new tracks, the drum
   machine, MIDI and BandLab imports, the instrument list. Sounds are matched by General MIDI number when the file is
   numbered that way, otherwise by preset name (game rips rarely follow GM), and every choice can be overridden by hand. */
(() => {
'use strict';
const RW = window.RW, h = RW.h;
const IS = RW.iset = { id: null, off: false, on: false, maps: {}, mixes: {}, loading: null };
const BUILTIN = 'builtin';

/* ---------- what a preset is, from its name ---------- */
const norm = n => String(n || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// First match wins, so the order matters: "bass clarinet" is a wind, "steel drums" a mallet, "nylon string guitar" a guitar.
const FAMILY = [
  ['perc', /\b(ride bells?|cow ?bells?)\b/],
  ['mallet', /\b(marimbas?|xylo\w*|vibra\w*|vibes?|glock\w*|celest\w*|music ?box|kalimba|mbira|tubular|dulcimer|steel (drums?|pans?)|mallets?|crotales|bala?fon|barafon|tinkle|bells?)\b/],
  ['wind', /\b(flutes?|pic+olos?|recorders?|pan ?pipes?|ocarinas?|shakuhachi|whistles?|clarinets?|clar|oboes?|bassoons?|bsn|sax|saxes|saxophones?|english horn|cor anglais|bagpipes?|shanai|shenai|duduk|woodwinds?|winds|reeds?|bottle)\b/],
  ['perc', /\b(kicks?|bass ?drum|bd|snares?|snr|sd|rim ?shots?|side ?sticks?|rim|claps?|(hi|open|closed) ?hats?|hh|hats?|toms?|crash|ride|cymbals?|cym|splash|cowbells?|shakers?|maracas?|tambourines?|tamb|cabasa|congas?|bongos?|timbales?|wood ?blocks?|triangle(?! wave)|guiro|claves?|castanets?|agogo|taikos?|timpani|timp|synth drum)\b/],
  ['kit', /\b(drums?|drum ?kits?|drum ?sets?|percussions?|perc|kits?|beats?)\b/],
  ['brass', /\b(brass|trumpets?|tpt|trombones?|tbn|tubas?|horns?|cornets?|flugel\w*|euphonium)\b/],
  ['choir', /\b(choirs?|choral|voices?|vox|vocals?|aahs?|oohs?|humans?)\b/],
  ['bass', /\b(bass|basses|contra ?bass|bs|fretless|slap)\b/],
  ['guitar', /\b(guitars?|gtrs?|gts?|banjos?|ukuleles?|uke|mandolins?|sitars?|shamisen|koto|lute|oud|dobro|distortion|overdriven?)\b/],
  ['strings', /\b(strings?|str|strs|violins?|vln|violas?|vla|cellos?|celli|vlc|fiddles?|pizz\w*|tremolo|harps?|orchestra\w*|orch|ensemble)\b/],
  ['organ', /\b(organs?|hammond|accordions?|accordian|harmonicas?|harmonium|bandoneon|melodica)\b/],
  ['piano', /\b(pianos?|pno|grand|e p|ep|rhodes|wurl\w*|clav|clavi|clavinet|harpsi\w*|honky ?tonk|keys|keyboard)\b/],
  ['fx', /\b(fx|sfx|noise|gun\w*|helicopter|applause|telephone|seashore|birds?|explosion|laser|groans?|goblins?|rain|echoes)\b/],
  ['pad', /\b(pads?|sweep|atmos\w*|ambien\w*|halo|new ?age|drone|polysynth|soundtrack|crystal|brightness|sci fi|fantasia|bowed|star theme)\b/],
  ['lead', /\b(leads?|saws?|sawtooth|squares?|pulse|chip\w*|calliope|sine|triangle wave|theremin|solo|arps?|plucks?|synths?|syn)\b/],
];
const familyOf = n => { const s = norm(n); for (const [f, rx] of FAMILY) if (rx.test(s)) return f; return null; };
const GM_NAMES = ('acoustic grand piano|bright acoustic piano|electric grand piano|honky tonk piano|electric piano 1|electric piano 2|harpsichord|clavinet|celesta|glockenspiel|music box|vibraphone|marimba|xylophone|tubular bells|dulcimer|' +
  'drawbar organ|percussive organ|rock organ|church organ|reed organ|accordion|harmonica|tango accordion|acoustic guitar nylon|acoustic guitar steel|electric guitar jazz|electric guitar clean|electric guitar muted|overdriven guitar|distortion guitar|guitar harmonics|' +
  'acoustic bass|electric bass finger|electric bass pick|fretless bass|slap bass 1|slap bass 2|synth bass 1|synth bass 2|violin|viola|cello|contrabass|tremolo strings|pizzicato strings|harp|timpani|' +
  'string ensemble 1|string ensemble 2|synth strings 1|synth strings 2|choir aahs|voice oohs|synth voice|orchestra hit|trumpet|trombone|tuba|muted trumpet|french horn|brass section|synth brass 1|synth brass 2|' +
  'soprano sax|alto sax|tenor sax|baritone sax|oboe|english horn|bassoon|clarinet|piccolo|flute|recorder|pan flute|blown bottle|shakuhachi|whistle|ocarina|' +
  'lead square|lead sawtooth|lead calliope|lead chiff|lead charang|lead voice|lead fifths|lead bass|pad new age|pad warm|pad polysynth|pad choir|pad bowed|pad metallic|pad halo|pad sweep|' +
  'fx rain|fx soundtrack|fx crystal|fx atmosphere|fx brightness|fx goblins|fx echoes|fx sci fi|sitar|banjo|shamisen|koto|kalimba|bagpipe|fiddle|shanai|' +
  'tinkle bell|agogo|steel drums|woodblock|taiko drum|melodic tom|synth drum|reverse cymbal|guitar fret noise|breath noise|seashore|bird tweet|telephone ring|helicopter|applause|gunshot').split('|');
const gmFamily = p => p < 8 ? 'piano' : p < 16 ? 'mallet' : p < 24 ? 'organ' : p < 32 ? 'guitar' : p < 40 || p === 43 ? 'bass' : p === 47 ? 'perc' : p < 52 ? 'strings'
  : p < 55 ? 'choir' : p === 55 ? 'strings' : p < 64 ? 'brass' : p < 80 ? 'wind' : p < 88 ? 'lead' : p < 104 ? 'pad' : p < 108 ? 'guitar' : p === 108 ? 'mallet' : p === 110 ? 'strings' : p < 112 ? 'wind'
  : p === 112 || p === 114 ? 'mallet' : p < 120 ? 'perc' : 'fx';
// Where to look when the set has nothing in a family.
const NEAR = {
  piano: ['mallet', 'guitar', 'organ', 'strings'], mallet: ['piano', 'guitar', 'lead'], organ: ['piano', 'pad', 'wind', 'strings'], guitar: ['piano', 'mallet', 'strings', 'lead'],
  bass: ['guitar', 'lead', 'piano'], strings: ['choir', 'pad', 'wind', 'brass', 'organ'], choir: ['strings', 'pad', 'organ'], brass: ['wind', 'strings', 'lead'], wind: ['lead', 'brass', 'strings', 'mallet'],
  lead: ['wind', 'brass', 'organ', 'strings', 'mallet'], pad: ['strings', 'choir', 'organ', 'lead'], perc: ['mallet'], fx: ['pad'],
};
const near = (a, b) => a === b || (a === 'pad' && b === 'lead') || (a === 'lead' && b === 'pad') || (a === 'fx' && b === 'pad') || (a === 'pad' && b === 'fx');
const tokens = s => new Set(norm(s).split(' ').map(w => w.length > 3 ? w.replace(/s$/, '') : w).filter(w => w && !/^\d+$/.test(w)));
const overlap = (a, b) => { let n = 0; for (const t of a) if (b.has(t)) n++; return n; };

/* ---------- drum hits by name ---------- */
const HITS = [
  [36, /\b(kicks?|bass ?drum|bd)\b/], [37, /\b(rim ?shots?|side ?sticks?|rim)\b/], [39, /\bclaps?\b/], [38, /\b(snares?|snr|sd)\b/],
  [46, /\b(open|opened|o) ?(hi ?)?(hats?|hh)\b|\b((hi ?)?hats?|hh) ?(open|opened|o|op)\b/], [42, /\b((hi|closed) ?hats?|hats?|hh|chh)\b/],
  [41, /\b(low|lo|floor) ?toms?\b|\btoms? ?(low|lo|l)\b/], [48, /\b(high|hi) ?toms?\b|\btoms? ?(high|hi|h)\b/], [45, /\btoms?\b/],
  [51, /\bride\b/], [49, /\b(crash|cymbals?|splash)\b/], [56, /\bcowbells?\b/], [70, /\b(shakers?|maracas?|cabasa)\b/], [54, /\b(tambourines?|tamb)\b/],
  [60, /\bbongos?\b/], [63, /\bcongas?\b/], [65, /\btimbales?\b/], [75, /\bclaves?\b/], [76, /\bwood ?blocks?\b/], [81, /\btriangle(?! wave)\b/],
];
const hitOf = n => { const s = norm(n); for (const [p, rx] of HITS) if (rx.test(s)) return p; return null; };
// A missing drum borrows the nearest one the kit has.
const SWAP = {
  35: [36], 36: [35], 37: [38, 40, 39], 38: [40, 39, 37], 39: [38, 40], 40: [38, 39], 41: [43, 45, 47, 48, 50], 43: [41, 45, 47, 48], 45: [47, 43, 48, 41, 50], 47: [45, 48, 43, 50], 48: [50, 47, 45, 43], 50: [48, 47, 45],
  42: [44, 46, 51], 44: [42, 46], 46: [42, 44, 51], 49: [57, 55, 52, 51], 57: [49, 55, 52], 55: [49, 57], 52: [49, 57], 51: [59, 53, 49, 42], 59: [51, 53], 53: [51, 59], 70: [69, 82, 54, 42], 69: [70, 82, 54, 42], 82: [70, 69, 54, 42], 54: [70, 69, 42], 56: [76, 37],
};
RW.GM_DRUMS = { 35: ['Kick 2', 35], 36: ['Kick', 36], 37: ['Side stick', 37], 38: ['Snare', 38], 39: ['Clap', 39], 40: ['Snare 2', 38], 41: ['Low Tom', 41], 42: ['Closed Hat', 42], 43: ['Floor Tom', 41], 44: ['Pedal Hat', 42], 45: ['Mid Tom', 45], 46: ['Open Hat', 46], 47: ['Mid Tom 2', 45], 48: ['High Tom', 48], 49: ['Crash', 49], 50: ['High Tom 2', 48], 51: ['Ride', 51], 52: ['China', 49], 53: ['Ride Bell', 51], 54: ['Tambourine', 70], 55: ['Splash', 49], 56: ['Cowbell', 56], 57: ['Crash 2', 49], 59: ['Ride 2', 51],
  60: ['High Bongo', 48], 61: ['Low Bongo', 45], 62: ['Mute Conga', 48], 63: ['High Conga', 48], 64: ['Low Conga', 41], 65: ['High Timbale', 48], 66: ['Low Timbale', 45], 67: ['High Agogo', 56], 68: ['Low Agogo', 56], 69: ['Cabasa', 70], 70: ['Maracas', 70], 73: ['Guiro', 70], 75: ['Claves', 37], 76: ['High Block', 37], 77: ['Low Block', 37], 80: ['Mute Triangle', 51], 81: ['Triangle', 51], 82: ['Shaker', 70] };
// Keys a drum preset answers to: key -> { name, sf: 'bank:program', key }
const kitKeys = (sf, p) => {
  const keys = new Map(), ref = p.bank + ':' + p.program;
  for (const z of RW.SF2.describe(sf, p.index)) {
    const wide = z.hi - z.lo > 12; // one sample stretched over the keyboard is not a set of pads
    for (let k = z.lo; k <= z.hi; k++) if (!keys.has(k) && (!wide || (RW.GM_DRUMS[k] && k >= 35 && k <= 59))) keys.set(k, { name: z.name, sf: ref, key: k });
  }
  return keys;
};
const clean = s => s.replace(/[_]+/g, ' ').replace(/\s*[-(]?\s*(L|R|left|right)\)?$/i, '').trim().slice(0, 18);

// Build a drum track definition from a SoundFont. src: { preset } for a whole kit, or { hits: [preset, …] } for one-drum-per-preset files.
RW.sfDrumDef = (assetId, sf, src, notes = []) => {
  let keys = new Map(), gm = true;
  if (src.preset) keys = kitKeys(sf, src.preset);
  else for (const p of src.hits) { const z = RW.SF2.describe(sf, p.index)[0]; const pitch = hitOf(p.name); if (z && !keys.has(pitch)) keys.set(pitch, { name: p.name, sf: p.bank + ':' + p.program, key: RW.clamp(z.root, z.lo, z.hi) }); }
  if (!keys.size) return null;
  // Kits that aren't laid out like General MIDI are re-mapped by their sample names, so patterns and MIDI files still hit the right drum.
  if (src.preset && !(keys.has(36) && keys.has(38) && (keys.has(42) || keys.has(46)))) {
    const named = new Map(), rest = [];
    for (const e of keys.values()) { const p = hitOf(e.name); if (p != null && !named.has(p)) named.set(p, e); else rest.push(e); }
    if (named.size >= 2) {
      let free = 60; const used = new Set(named.keys());
      for (const e of rest) { while (used.has(free) && free < 127) free++; if (free >= 127) break; named.set(free, e); used.add(free); }
      keys = named;
    } else gm = false;
  }
  const find = pitch => { if (keys.has(pitch)) return keys.get(pitch); for (const k of gm ? SWAP[pitch] || [] : []) if (keys.has(k)) return keys.get(k); return null; };
  const p0 = src.preset || src.hits[0], main = p0.bank + ':' + p0.program, pads = [];
  const add = (pitch, e) => {
    if (!e || pads.some(p => p.pitch === pitch)) return;
    const std = RW.DRUM_PADS.find(p => p.pitch === pitch);
    const pad = { pitch, name: gm && (std ? std.name : RW.GM_DRUMS[pitch] && RW.GM_DRUMS[pitch][0]) || clean(e.name) || 'Pad ' + (pads.length + 1), sound: e.key, sample: clean(e.name), gain: 1, tune: 0, pan: 0, choke: gm && [42, 44, 46].includes(pitch) ? 1 : 0 };
    if (e.sf !== main) pad.sf = e.sf;
    pads.push(pad);
  };
  if (gm) for (const p of RW.DRUM_PADS) add(p.pitch, keys.get(p.pitch) || ([36, 37, 38, 39, 42, 46, 49].includes(p.pitch) ? find(p.pitch) : null));
  for (const n of [...new Set(notes.map(n => n.p))].sort((a, b) => a - b)) {
    const e = find(n); if (e) { add(n, e); continue; }
    // A drum the part plays but the SoundFont lacks: the built-in kit fills in, so no hit goes missing.
    if (!pads.some(p => p.pitch === n)) { const g = RW.GM_DRUMS[n] || ['Perc ' + n, 37]; pads.push({ pitch: n, name: g[0], sound: g[1], own: true, gain: 1, tune: 0, pan: 0, choke: 0 }); }
  }
  for (const [k, e] of keys) { if (pads.length >= (gm ? 8 : 16)) break; add(k, e); }
  return RW.normalizeDef({ kind: 'drums', name: src.preset ? src.preset.name : 'Drum kit', assetId, bank: p0.bank, program: p0.program, kit: 'acoustic', gm: 'drums', useFileEnv: true,
    velSens: 0.6, gain: 0.85, amp: { a: 0.001, d: 0.1, s: 1, r: 0.05 }, pads });
};
// Sounds of a kit that have no pad yet (for "Add pad").
RW.sfSparePads = (sf, def) => {
  const pr = RW.SF2.findPreset(sf, def.bank, def.program); if (!pr) return [];
  const used = new Set(def.pads.filter(p => !p.sf).map(p => p.sound));
  return [...kitKeys(sf, pr).values()].filter(e => !used.has(e.key)).sort((a, b) => a.key - b.key);
};
// fill: keys outside the preset's samples stretch the nearest one instead of staying silent.
RW.sf2Def = (assetId, p, extra) => RW.normalizeDef(Object.assign({ kind: 'sf2', name: p.name, assetId, bank: p.bank, program: p.program, useFileEnv: true, gain: 0.85, amp: { a: 0.002, d: 0.1, s: 1, r: 0.3 }, fill: true }, extra));

/* ---------- reading a set ---------- */
// Filler that some SoundFonts use to keep their numbering ("Unused 4", "-----").
const FILLER = /^\W*$|^\W*(unused|empty|none|blank|dummy|reserved|silence|silencer|nothing|n ?a|not used)\b/i;
// Which presets are instruments, whole drum kits, or single drum hits. Worked out once per file.
RW.sfSort = sf => {
  if (sf.sorted) return sf.sorted;
  const all = sf.presets.filter(p => !FILLER.test(p.name) && RW.SF2.describe(sf, p.index).length).map(p => ({ index: p.index, name: p.name, bank: p.bank, program: p.program, key: p.bank + ':' + p.program, fam: p.bank === 128 ? 'kit' : familyOf(p.name), tok: tokens(p.name) }));
  const kits = all.filter(p => p.bank === 128);
  // Elsewhere a kit shows by its name, or by sitting in the XG/GS drum banks, and by having several sounds on narrow key ranges.
  for (const p of all) if (p.bank !== 128 && (p.fam === 'kit' || p.bank === 127 || p.bank === 120)) {
    const z = RW.SF2.describe(sf, p.index);
    if (new Set(z.map(x => x.name)).size >= 3 && z.some(x => x.hi - x.lo <= 4)) { p.fam = 'kit'; kits.push(p); } else if (p.fam === 'kit') p.fam = 'perc';
  }
  const mel = all.filter(p => p.bank !== 128 && !kits.includes(p));
  const hits = kits.length ? [] : mel.filter(p => p.fam === 'perc' && hitOf(p.name) != null);
  const b0 = mel.filter(p => p.bank === 0 && p.program < 128), known = b0.filter(p => p.fam);
  const ok = known.filter(p => near(p.fam, gmFamily(p.program))).length;
  // Numbered like General MIDI? Judge by how many names agree with their number.
  const gm = known.length >= 3 ? ok / known.length >= (b0.length >= 100 ? 0.4 : 0.6) : b0.length >= 100;
  const byNumber = !gm && mel.filter(p => p.fam).length < mel.length * 0.4; // names say nothing: trust the numbers
  return sf.sorted = { sf, all, kits, mel, hits: hits.some(p => [36, 38].includes(hitOf(p.name))) && hits.length >= 2 ? hits : [], gm, byNumber };
};

/* ---------- the chosen set ----------
   IS.id is null (built-in sounds), a SoundFont's asset id, or the id of a mix: { name, base: main SoundFont or null, map }.
   A map holds one choice per part: nothing = automatic from the main SoundFont, 'builtin', 'assetId/' = automatic from that
   SoundFont, 'assetId/bank:program' = exactly that preset. Plain SoundFont sets only need 'bank:program'.
   IS.on says the set's SoundFonts are read and ready. */
const infos = new Map(); // asset id -> what is in that SoundFont
const isMix = (id = IS.id) => !!IS.mixes[id];
const conf = () => IS.mixes[IS.id] || (IS.id ? { base: IS.id, map: IS.maps[IS.id] || (IS.maps[IS.id] = {}) } : { base: null, map: {} });
const split = v => { const i = v.indexOf('/'); return i < 0 ? ['', v] : [v.slice(0, i), v.slice(i + 1)]; };
const fontIds = () => { const c = conf(); return [...new Set([c.base, ...Object.values(c.map).map(v => split(v)[0])])].filter(Boolean); };
IS.uses = id => fontIds().includes(id);
IS.fonts = () => fontIds().map(id => infos.get(id)).filter(Boolean);
IS.ref = p => p.asset + '/' + p.key;
IS.find = ref => { const [a, k] = split(ref), I = infos.get(a); return I && I.all.find(p => p.key === k); };
const save = () => RW.ls.set('iset', { id: IS.id, off: IS.off, auto: IS.auto, maps: IS.maps, mixes: IS.mixes });
const changed = () => { save(); RW.bus.emit('iset'); };
const loadFont = async id => {
  if (!infos.has(id)) { const I = Object.assign({}, RW.sfSort(await RW.assets.getSF2(id)), { assetId: id }); for (const p of I.all) p.asset = id; infos.set(id, I); }
  return infos.get(id);
};
const load = id => IS.loading = (async () => {
  let err = null;
  for (const f of fontIds()) { try { await loadFont(f); } catch (e) { console.warn(e); err = e; } }
  if (IS.id !== id) return;
  if (err) { RW.toast(err.message, 'err'); if (!isMix()) IS.id = null; } // a mix goes on with the SoundFonts it still has
  IS.on = !!IS.id; RW.bus.emit('iset');
})();
IS.init = () => {
  const s = RW.ls.get('iset', {}) || {};
  IS.maps = s.maps || {}; IS.mixes = s.mixes || {}; IS.off = !!s.off; IS.auto = !!s.auto;
  IS.id = s.id && (IS.mixes[s.id] || RW.assets.meta.has(s.id)) ? s.id : null;
  cleanUp();
  if (IS.id) load(IS.id);
  RW.bus.on('assets', () => {
    cleanUp();
    if (fontIds().some(a => !infos.has(a) && RW.assets.raw.has(a))) load(IS.id); // a missing SoundFont was loaded again
  });
};
// Forget SoundFonts that were deleted.
const cleanUp = () => {
  const gone = a => !!a && !RW.assets.meta.has(a);
  let dirty = false, hit = false;
  for (const a of Object.keys(IS.maps)) if (gone(a)) { delete IS.maps[a]; dirty = true; }
  for (const [id, m] of Object.entries(IS.mixes)) {
    let lost = false;
    if (gone(m.base)) { m.base = null; lost = true; }
    for (const r of Object.keys(m.map)) if (gone(split(m.map[r])[0])) { delete m.map[r]; lost = true; }
    if (lost) { dirty = true; if (id === IS.id) hit = true; }
  }
  for (const a of infos.keys()) if (gone(a)) infos.delete(a);
  if (IS.id && !isMix() && gone(IS.id)) { IS.id = null; IS.on = false; dirty = true; RW.toast('That SoundFont was your instrument set. New tracks use the built-in sounds again.'); }
  else if (hit) RW.toast(`That SoundFont was part of “${IS.name()}”. Its parts use ${conf().base ? 'the main SoundFont' : 'the built-in sounds'} now.`);
  if (dirty) changed();
};
IS.ready = async () => { if (IS.id && !IS.on) await IS.loading; return IS.on; };
IS.name = (id = IS.id) => isMix(id) ? IS.mixes[id].name : RW.assets.name(id).replace(/[_\s]+/g, ' ').trim(); // "Plants_vs._Zombies__GM_" reads better with spaces
IS.use = async (id, quiet, auto) => {
  if ((id || null) === IS.id) return;
  IS.id = id || null; IS.on = false; IS.off = !id; IS.auto = !!auto; save(); // auto: picked for them, not by them
  if (id) { await load(id); if (IS.id !== id) { save(); return; } } else RW.bus.emit('iset');
  if (!quiet) RW.toast(id ? `“${IS.name()}” is your instrument set now. New tracks and MIDI imports use its sounds.` : 'New tracks use the built-in sounds');
};
// The Plants vs. Zombies SoundFont is the starting set: it even takes over from a set that was only picked automatically.
const STARTER = /plants[\W_]*vs[\W_]*zombies|(^|[^a-z])pvz([^a-z]|$)/i;
// A SoundFont was just added: the first one with several instruments becomes the set, unless the user has chosen otherwise.
IS.added = async id => {
  const m = RW.assets.meta.get(id), starter = !!m && STARTER.test(m.name);
  if (IS.off || (IS.id && !(IS.auto && starter))) return;
  try {
    if ((await RW.assets.getSF2(id)).presets.length < 4) return;
    await IS.use(id, false, true);
    await IS.forStarter();
  } catch { /* reported by the loader */ }
};
// The demo song, while nobody has touched it, plays with the starting sounds.
IS.forStarter = async () => {
  if (!RW.project || !RW.project.starter || !IS.id) return;
  if (!IS.auto && !STARTER.test(RW.assets.name(IS.id))) return;
  if (await IS.ready()) await IS.applyToSong(true);
};
// A personal build carries the starting SoundFont inside the page (personal.py): take it in once, on first run.
IS.builtInStarter = async () => {
  const el = document.getElementById('starterFont');
  if (!el || RW.ls.get('starter', false)) return; // deleted later on purpose: it stays deleted
  try {
    const data = await (await fetch('data:application/octet-stream;base64,' + el.textContent.trim())).arrayBuffer();
    el.textContent = '';
    const id = await RW.assets.add(el.dataset.name, 'sf2', data);
    if (await RW.idb.get('assetMeta', id)) RW.ls.set('starter', true); // not saved (storage full): try again next time
    await IS.added(id);
  } catch (e) { console.warn(e); RW.toast('The built-in starting SoundFont could not be read.', 'err'); }
};

/* ---------- mixes ---------- */
// Start a mix from whatever is chosen now.
IS.newMix = () => {
  const c = conf(), id = RW.uid('mix_'), map = {}, names = new Set(Object.values(IS.mixes).map(m => m.name));
  for (const [r, v] of Object.entries(c.map)) map[r] = v === BUILTIN || v.includes('/') ? v : c.base + '/' + v;
  const stem = isMix() ? IS.name().replace(/ \d+$/, '') : IS.id ? IS.name() + ' mix' : 'My mix';
  let name = stem; for (let n = 2; names.has(name); n++) name = stem + ' ' + n;
  IS.mixes[id] = { name, base: c.base, map };
  IS.id = id; IS.off = false; IS.auto = false; IS.on = true; changed();
  return id;
};
IS.renameMix = name => { name = String(name).trim().slice(0, 60); if (isMix() && name) { IS.mixes[IS.id].name = name; changed(); } };
IS.deleteMix = async id => {
  const m = IS.mixes[id]; if (!m) return;
  if (IS.id === id) await IS.use(m.base, true);
  delete IS.mixes[id]; changed();
};
const reading = async id => { if (infos.has(id)) return true; RW.toast('Reading ' + IS.name(id) + '…'); try { await loadFont(id); return true; } catch (e) { RW.toast(e.message, 'err'); return false; } };
// The SoundFont behind every part that has no choice of its own.
IS.setBase = async id => { const at = IS.id; if (id && !(await reading(id))) return; if (IS.id !== at) return; // another set was chosen meanwhile
  if (!isMix()) IS.newMix(); IS.mixes[IS.id].base = id || null; changed(); };
// Choose where a part gets its sound (values as described above). Reaching for a second SoundFont starts a mix, so the plain set stays as it was.
IS.setPart = async (part, v) => {
  const [src, key] = split(v), at = IS.id;
  if (src && !(await reading(src))) return;
  if (IS.id !== at) return;
  if (!isMix()) { if (src && src === IS.id) v = key; else if (src || !IS.id) IS.newMix(); }
  const m = conf().map; if (v) m[part] = v; else delete m[part];
  changed();
};

/* ---------- choosing sounds ---------- */
const byKey = (I, k) => I.all.find(p => p.key === k);
// Where a part's sound comes from: { I: what is in the SoundFont, key: the exact preset or '' }, or 'builtin'.
const choice = part => {
  const c = conf(), v = c.map[part] || ''; if (v === BUILTIN) return BUILTIN;
  const [a, key] = split(v), I = infos.get(a || c.base);
  return I ? { I, key } : BUILTIN;
};
const best = (list, prog) => {
  const want = tokens(GM_NAMES[prog] || ''); let b = null, bs = -1;
  for (const p of list) { const s = overlap(want, p.tok) * 4 - (p.bank ? 1 : 0) - Math.min(1.9, Math.abs(p.program - prog) / 64); if (b == null || s > bs) { b = p; bs = s; } }
  return b;
};
const family = (I, f) => I.mel.filter(p => p.fam === f);
const auto = (I, prog, bank) => {
  const fam = gmFamily(prog);
  if (I.gm || I.byNumber) {
    const ex = (bank && I.mel.find(p => p.bank === bank && p.program === prog)) || I.mel.find(p => p.bank === 0 && p.program === prog);
    if (ex) return ex;
  }
  const want = tokens(GM_NAMES[prog]);
  for (const f of [fam, ...(NEAR[fam] || [])]) {
    const l = family(I, f); if (!l.length) continue;
    if ((f === 'perc' || f === 'fx') && !l.some(p => overlap(want, p.tok))) continue; // a kick is no stand-in for a timpani
    return best(l, prog);
  }
  return null;
};
const fallback = I => {
  for (const f of ['piano', 'mallet', 'guitar', 'organ', 'strings', 'lead', 'wind', 'pad', 'choir', 'brass', 'bass']) { const l = family(I, f); if (l.length) return best(l, 0); }
  return I.mel[0] || null;
};
const within = (c, prog, bank) => c === BUILTIN ? BUILTIN : (c.key && byKey(c.I, c.key)) || auto(c.I, prog, bank) || fallback(c.I) || BUILTIN;
/* The preset for a part: { program, bank, hasProgram, name }. Returns a preset, 'builtin', or null when no set is active. */
IS.pick = ({ program = 0, bank = 0, hasProgram = true, name = '' } = {}) => {
  if (!IS.on) return null;
  const nm = norm(name), fam = hasProgram ? gmFamily(program) : familyOf(name) || 'piano', c = choice(fam);
  if (!hasProgram && ROLE_PROG[fam] != null) program = ROLE_PROG[fam];
  if (c !== BUILTIN && !c.key && nm.length > 2) { const same = c.I.mel.find(p => norm(p.name) === nm); if (same) return same; }
  return within(c, program, bank);
};
// General MIDI program -> built-in instrument (used when no set is active, or the set hands a role back).
RW.gmBuiltinDef = prog => {
  const g = RW.DSP.gmToPreset(prog);
  const d = g.builtin ? RW.makeDef('builtin', Object.keys(RW.BUILTIN_PRESETS).find(k => RW.BUILTIN_PRESETS[k].preset === g.builtin) || 'Grand Piano') : RW.makeDef('synth', g.synth);
  d.gm = prog; return d;
};
IS.presetDef = (p, gm) => RW.sf2Def(p.asset, p, gm != null ? { gm } : null);
IS.defFor = part => { const p = IS.pick(part); return p && p !== BUILTIN ? IS.presetDef(p, part.hasProgram === false ? undefined : part.program) : RW.gmBuiltinDef(part.program || 0); };
// Drums: { I, preset } | { I, hits } | null (no drums there, or the user wants the built-in kit)
const kitFrom = (c, program = 0) => {
  if (c === BUILTIN) return null;
  const { I, key } = c, p = (key && byKey(I, key)) || (program && I.kits.find(k => k.bank === 128 && k.program === program)) || I.kits[0];
  return p ? { I, preset: p } : I.hits.length ? { I, hits: I.hits } : null;
};
IS.kit = program => IS.on ? kitFrom(choice('drums'), program) : null;
const kitDef = (k, notes) => k && RW.sfDrumDef(k.I.assetId, k.I.sf, k, notes);
IS.drumDef = (notes = [], program = 0) => kitDef(IS.kit(program), notes);
const newPreset = () => {
  if (!IS.on) return null;
  const p = within(choice(conf().map.new ? 'new' : 'piano'), 0); // nothing chosen: new tracks start with the piano
  return p === BUILTIN ? null : p;
};
IS.newDef = async () => { await IS.ready(); const p = newPreset(); return p ? IS.presetDef(p, 0) : RW.makeDef('builtin', 'Grand Piano'); };
IS.newDrumDef = async () => { await IS.ready(); return IS.drumDef() || RW.makeDef('drums', 'Electro Kit'); };
IS.newLabel = () => { const p = newPreset(); return p ? p.name : ''; };
const kitName = k => k ? (k.preset ? k.preset.name : `kit from ${k.hits.length} drum sounds`) : '';
IS.kitLabel = () => kitName(IS.kit());

/* ---------- switching a song over ---------- */
const PROGRAM_OF = {
  piano: 0, guitar: 24, electric: 27, bass: 34, sub808: 38, marimba: 12, musicbox: 10,
  'Saw Lead': 81, 'Square Lead': 80, 'Super Saw': 81, 'Warm Pad': 89, Strings: 48, Brass: 61, 'Acid Bass': 38, 'Sub Bass': 39, 'Wobble Bass': 39, Pluck: 46, 'E-Piano': 4, Bell: 14, Organ: 16, 'Chip Pulse': 80,
};
IS.programOf = d => typeof d.gm === 'number' ? d.gm : d.kind === 'builtin' ? PROGRAM_OF[d.preset] ?? null : d.kind === 'synth' ? PROGRAM_OF[d.name] ?? null : null;
// Which built-in sound a track started from, so switching back to the built-in set restores exactly that one.
const origin = d => d.from || (d.assetId ? null : d.kind === 'builtin' && RW.BUILTIN_PRESETS[d.name] ? ['builtin', d.name] : d.kind === 'synth' && RW.SYNTH_PRESETS[d.name] ? ['synth', d.name] : d.kind === 'drums' && RW.DRUM_KITS[d.name] ? ['drums', d.name] : null);
IS.applyToSong = async quiet => {
  await IS.ready();
  const plan = []; let kept = 0;
  for (const t of RW.project.tracks) {
    const d = t.instrument; if (!d) continue;
    let nd = null;
    if (d.kind === 'drums') {
      if ((d.pads || []).some(p => p.assetId) || (d.assetId && !d.gm)) { kept++; continue; } // the user's own samples
      const notes = t.regions.flatMap(r => r.notes || []);
      nd = IS.drumDef(notes) || (d.assetId ? RW.ui.drumDefFor(notes, d.from ? d.from[1] : undefined) : null);
    } else {
      const prog = IS.programOf(d);
      if (prog == null) { kept++; continue; }
      const p = IS.pick({ program: prog });
      // Built-in is the answer: a track that had a SoundFont goes back to the sound it came from, the others are right already.
      nd = p && p !== BUILTIN ? IS.presetDef(p, prog) : !d.assetId ? null : d.from ? RW.makeDef(...d.from) : RW.gmBuiltinDef(prog);
      if (nd) for (const k of ['mono', 'glide', 'glideMode', 'poly', 'transpose']) if (d[k] != null) nd[k] = d[k]; // how the part is played stays: 808 slides keep sliding
    }
    const from = origin(d); if (nd && from && nd.assetId) nd.from = from;
    if (nd && RW.instKey(nd) !== RW.instKey(RW.normalizeDef(d))) plan.push([t, nd]);
  }
  if (plan.length) RW.commit(() => { for (const [t, nd] of plan) { if (t.name === t.instrument.name && !/^drums?$/i.test(t.name)) t.name = nd.name; t.instrument = nd; } });
  const own = kept ? ` ${kept} track${kept > 1 ? 's' : ''} with your own sounds stayed as ${kept > 1 ? 'they were' : 'it was'}.` : '';
  if (!quiet) RW.toast(plan.length ? `Switched ${plan.length} track${plan.length > 1 ? 's' : ''} to ${IS.id ? '“' + IS.name() + '”' : 'the built-in sounds'}.${own} Undo brings the old sounds back.` : 'Nothing to switch in this song.' + own);
  return plan.length;
};

/* ---------- hearing a sound without a track ---------- */
let aud = null;
RW.auditionStop = () => { if (aud) aud.stop(); };
RW.audition = async (def, done) => {
  const ctx = RW.audioCtx(); ctx.resume();
  if (aud) aud.stop();
  const g = ctx.createGain(); g.gain.value = 0.8; g.connect(ctx.destination);
  const inst = RW.createInstrument(ctx, def, g), me = { stop() { if (me.over) return; me.over = true; if (aud === me) aud = null; clearTimeout(me.timer); inst.allOff(); inst.dispose(); setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, 400); done && done(); } };
  aud = me;
  try { await inst.ready; } catch (e) { me.stop(); RW.toast(e.message, 'err'); return; }
  if (aud !== me) return;
  const t = ctx.currentTime + 0.03;
  if (def.kind === 'drums') { // kick, hat, snare, hat; a kit without those plays the pads it has
    const have = (def.pads || []).map(p => p.pitch), usual = [36, 42, 38, 42].filter(p => !have.length || have.includes(p));
    (usual.length ? usual : have.slice(0, 4)).forEach((p, i) => inst.noteOn(t + i * 0.16, p, 0.85));
  }
  else if (def.mono || /bass|808|\bsub\b/i.test(def.name || '')) { // one note at a time, low for basses
    const root = /bass|808|\bsub\b/i.test(def.name || '') ? 36 : 60;
    [0, 7, 12, 7].forEach((step, i) => inst.noteOff(t + i * 0.32 + 0.3, inst.noteOn(t + i * 0.32, root + step, 0.8)));
  } else {
    const hold = (def.amp && def.amp.a > 0.25) ? 1.8 : 0.9; // slow pads need longer to be heard
    [60, 64, 67].map((p, i) => inst.noteOff(t + hold, inst.noteOn(t + i * 0.11, p, 0.75)));
  }
  me.timer = setTimeout(() => me.stop(), 2600);
};
// A short stretch of a whole MIDI file (as read by DSP.readMidi), with the sounds an import would give it. Shares the one
// preview slot with RW.audition, so starting either stops the other. load() gives the file, and the slot is held (and can be
// stopped) while it does. Notes are handed over a little ahead of time.
RW.auditionSong = async (load, done, seconds = 20) => {
  const ctx = RW.audioCtx(); ctx.resume();
  if (aud) aud.stop();
  const bus = ctx.createDynamicsCompressor(), g = ctx.createGain(); g.gain.value = 0.6; bus.connect(g); g.connect(ctx.destination);
  const parts = [];
  const me = { stop() { if (me.over) return; me.over = true; if (aud === me) aud = null; clearInterval(me.timer); for (const p of parts) { p.inst.allOff(); p.inst.dispose(); } setTimeout(() => { try { g.disconnect(); bus.disconnect(); } catch { /* */ } }, 400); done && done(); } };
  aud = me;
  try {
    const data = await load();
    await IS.ready();
    if (aud !== me) return;
    let first = Infinity; for (const t of data.tracks) for (const n of t.notes) if (n.t < first) first = n.t;
    const spb = 60 / (data.bpm || 120), events = [];
    for (const t of data.tracks) {
      const notes = t.notes.filter(n => (n.t - first) * spb < seconds);
      if (!notes.length) continue;
      const def = t.channel === 9 ? IS.drumDef(t.notes, t.program) || RW.ui.drumDefFor(t.notes)
        : IS.defFor({ program: t.program, bank: t.bank, hasProgram: t.hasProgram, name: (t.name || '').trim() });
      const inst = RW.createInstrument(ctx, def, bus);
      inst.setTempo(data.bpm || 120);
      parts.push({ inst });
      for (const n of notes) { const at = (n.t - first) * spb; events.push({ at, off: Math.min(seconds, at + n.d * spb), inst, p: n.p, v: n.v ?? 0.8 }); }
    }
    await Promise.all(parts.map(p => p.inst.ready));
    if (aud !== me) return;
    if (!events.length) throw new Error('That MIDI file has no notes');
    events.sort((a, b) => a.at - b.at);
    const start = ctx.currentTime + 0.08, end = events.reduce((m, e) => Math.max(m, e.off), 0);
    let next = 0, offs = [];
    const tick = () => {
      const until = ctx.currentTime - start + 0.3;
      while (next < events.length && events[next].at < until) { const e = events[next++]; offs.push({ e, tok: e.inst.noteOn(start + e.at, e.p, e.v) }); }
      offs = offs.filter(o => { if (o.e.off >= until) return true; o.e.inst.noteOff(start + o.e.off, o.tok); return false; });
      for (const p of parts) p.inst.commit(ctx.currentTime);
      if (ctx.currentTime - start > end + 0.8) me.stop();
    };
    me.timer = setInterval(tick, 90); tick();
  } catch (e) { if (aud !== me) return; me.stop(); RW.toast(e.message, 'err'); }
};
// ▶ beside a sound: hear it without putting it on the track. Press again to stop.
// `sound` gives back an instrument to try; `play(done)` plays something else and calls done when it ends.
RW.previewButton = (name, sound, play) => {
  const b = h('button', { class: 'ib-play', type: 'button', title: 'Preview', 'aria-label': 'Preview ' + name, 'aria-pressed': 'false' }, RW.ic('play'));
  const set = on => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.replaceChildren(RW.ic(on ? 'stop' : 'play')); };
  b.onclick = () => {
    if (b.classList.contains('on')) { RW.auditionStop(); return; }
    if (play) { RW.auditionStop(); set(true); play(() => set(false)); return; }
    const def = sound();
    if (!def) { RW.toast('That sound can’t be played', 'err'); return; }
    RW.auditionStop();
    set(true);
    RW.audition(def, () => set(false));
  };
  return b;
};

/* ---------- interface ---------- */
const ROLES = [['new', 'New instrument track', 0], ['piano', 'Piano & keys', 0], ['mallet', 'Bells & mallets', 12], ['organ', 'Organ', 16], ['guitar', 'Guitar', 24], ['bass', 'Bass', 33], ['strings', 'Strings', 48], ['choir', 'Choir & voices', 52], ['brass', 'Brass', 61], ['wind', 'Winds', 73], ['lead', 'Synth lead', 81], ['pad', 'Synth pad', 89], ['drums', 'Drums', 0]];
const ROLE_PROG = Object.fromEntries(ROLES.map(r => [r[0], r[2]]));
const fontOptions = () => RW.assets.list('sf2').map(m => ({ label: IS.name(m.id), value: m.id }));
const LOAD = { label: 'Load a SoundFont…', value: '+' };
const loadNew = async () => {
  const fs = await RW.pickFiles('.sf2,.sf3', false); if (!fs.length) return null;
  RW.toast('Reading ' + fs[0].name + '…');
  try { return await RW.assets.addFile(fs[0]); } catch (e) { RW.toast(e.message, 'err'); return null; }
};
IS.select = (onchange, attrs = {}) => {
  const mixes = Object.entries(IS.mixes).map(([id, m]) => ({ label: m.name, value: id })), fonts = fontOptions();
  const s = RW.select([{ label: 'Built-in sounds', value: '' }, ...(mixes.length ? [{ group: 'Your mixes', items: mixes }] : []), ...(fonts.length ? [{ group: 'SoundFonts', items: fonts }] : []), LOAD], IS.id || '', async v => {
    if (v === '+') { s.value = IS.id || ''; const id = await loadNew(); if (id) await IS.use(id); } else await IS.use(v || null);
    onchange && onchange();
  }, Object.assign({ 'aria-label': 'Instrument set', title: 'Where new tracks and imports get their sounds' }, attrs));
  return s;
};
IS.dialog = async () => {
  await IS.ready();
  const box = h('div', { class: 'stack' });
  const rowFor = ([part, title, prog]) => {
    const c = conf(), mix = isMix(), drums = part === 'drums', fonts = fontOptions();
    const v = c.map[part] || '', [a, key] = v === BUILTIN ? [BUILTIN, ''] : split(v);
    const src = mix || a === BUILTIN ? a : '';
    const main = !IS.id ? 'Built-in sounds' : mix ? (c.base ? 'Main SoundFont' : 'Main: built-in sounds') : IS.name();
    const play = () => {
      const k = drums && IS.kit(), p = part === 'new' ? newPreset() : drums ? null : IS.on && within(choice(part), prog);
      RW.audition(drums ? kitDef(k, []) || RW.makeDef('drums', 'Electro Kit') : p && p !== BUILTIN ? IS.presetDef(p) : part === 'new' ? RW.makeDef('builtin', 'Grand Piano') : RW.gmBuiltinDef(prog));
    };
    const set = async val => { await IS.setPart(part, val); fill(); play(); };
    const srcSel = RW.select([{ label: main, value: '' }, ...(c.base ? [{ label: 'Built-in sounds', value: BUILTIN }] : []), ...fonts.filter(f => mix || f.value !== IS.id), LOAD], src, async x => {
      if (x === '+') { srcSel.value = src; x = await loadNew(); if (!x) return; }
      await set(x === '' || x === BUILTIN ? x : x + '/');
    }, { 'aria-label': title + ': SoundFont', 'data-k': part + '-src' });
    // What "Automatic" means here: the choice without its exact preset.
    const from = IS.on ? choice(part === 'new' && !v ? 'piano' : part) : BUILTIN;
    let sound;
    if (from === BUILTIN) sound = h('select', { class: 'dd', disabled: true, 'aria-label': title + ': sound' }, h('option', null, drums ? 'Electro Kit' : part === 'new' ? 'Grand Piano' : RW.gmBuiltinDef(prog).name));
    else {
      const I = from.I, au = drums ? kitName(kitFrom({ I, key: '' })) || 'built-in kit' : (part === 'new' && !v ? newPreset() || { name: 'Grand Piano' } : within({ I, key: '' }, prog)).name;
      const item = p => ({ label: `${p.name}  (${p.key})`, value: p.key });
      const own = part === 'new' && !v ? '' : key;
      sound = RW.select([{ label: 'Auto: ' + au, value: '' }, ...(drums && I.kits.length ? [{ group: 'Drum kits', items: I.kits.map(item) }] : []), { group: 'Instruments', items: I.mel.map(item) }], own,
        x => set(src || (x && (mix || part === 'new')) ? I.assetId + '/' + x : x), { 'aria-label': title + ': sound', 'data-k': part + '-snd' });
    }
    return h('div', { class: 'ip-row' + (v ? ' own' : ''), role: 'group', 'aria-label': title }, h('span', { class: 'ip-name' }, title), srcSel, sound, RW.btn('play', 'Hear ' + title, play));
  };
  const fill = () => {
    const c = conf(), mix = isMix(), I = !mix && IS.on && infos.get(IS.id), body = box.parentElement, top = body ? body.scrollTop : 0;
    const focus = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    const refresh = fn => async (...x) => { await fn(...x); fill(); };
    box.replaceChildren(
      h('p', { class: 'muted-p' }, 'New tracks, drum machines, MIDI files and BandLab imports use these sounds. Each part can come from a different SoundFont.'),
      h('div', { class: 'row wrap iset-top' }, IS.select(fill, { class: 'dd wide', 'data-k': 'set' }),
        h('button', { class: 'btn small', type: 'button', title: mix ? 'Make a second mix that starts like this one' : 'Start a mix from these sounds', onclick: refresh(() => { IS.newMix(); }) }, RW.ic(mix ? 'copy' : 'plus'), mix ? 'Duplicate' : 'New mix'),
        I ? h('span', { class: 'pill' }, `${I.mel.length} instrument${I.mel.length === 1 ? '' : 's'} · ${I.kits.length ? I.kits.length + ' drum kit' + (I.kits.length > 1 ? 's' : '') : I.hits.length ? 'drums from single hits' : 'no drums, built-in kit used'}`) : null,
        mix ? RW.btn('trash', 'Delete this mix', async () => { const id = IS.id; if (await RW.confirm('Delete mix?', `Delete “${IS.name()}”? Your SoundFonts and songs stay as they are.`, 'Delete', true)) { await IS.deleteMix(id); fill(); } }) : null),
      ...(mix ? [h('div', { class: 'ip-mix' },
        h('label', null, h('span', null, 'Mix name'), h('input', { class: 'field', value: IS.name(), maxlength: 60, 'data-k': 'name', onchange: e => { IS.renameMix(e.target.value); fill(); } })),
        h('label', null, h('span', null, 'Main SoundFont'), RW.select([{ label: 'Built-in sounds', value: '' }, ...fontOptions()], c.base || '', refresh(x => IS.setBase(x)), { 'data-k': 'base', title: 'Every part without its own choice uses this' })))] : []),
      h('div', { class: 'ip-rows' }, ...ROLES.map(rowFor)));
    if (body) body.scrollTop = top;
    if (focus) { const el = box.querySelector(`[data-k="${focus}"]`); if (el) el.focus({ preventScroll: true }); }
  };
  fill();
  RW.dialog({ title: 'Instrument set', body: box, cls: 'iset-dlg', actions: [{ label: 'Use in this song', action: async () => { await IS.applyToSong(); } }, { label: 'Done', primary: true }] });
};
// The set's section at the top of the instrument list. A mix lists the sounds chosen for its parts; searching looks through all its SoundFonts.
IS.q = '';
IS.section = (tr, item) => {
  const d = tr.instrument, fonts = IS.on ? IS.fonts() : [], mix = isMix(), total = fonts.reduce((n, I) => n + I.all.length, 0);
  const list = h('div', { class: 'ib-set' });
  const on = p => d.assetId === p.asset && (d.bank ?? 0) === p.bank && (d.program ?? 0) === p.program;
  const notes = () => tr.regions.flatMap(r => r.notes || []);
  const defOfP = p => IS.presetDef(p, infos.get(p.asset).gm && p.program < 128 ? p.program : undefined);
  const inst = (p, sub) => item(p.name, d.kind === 'sf2' && on(p), () => RW.instPanel.setDef(tr, defOfP(p)), sub, () => defOfP(p));
  const kit = (k, sub) => item(k.preset ? k.preset.name : 'Drum kit', d.kind === 'drums' && (k.preset ? on(k.preset) : d.assetId === k.I.assetId), () => { const nd = kitDef(k, notes()); if (nd) RW.instPanel.setDef(tr, nd); else RW.toast('That kit has no sounds', 'err'); }, sub, () => kitDef(k, notes()));
  const fill = () => {
    const q = IS.q.trim().toLowerCase(), hit = p => !q || p.name.toLowerCase().includes(q), rows = [];
    if (mix && !q) {
      const seen = new Set();
      for (const [part, , prog] of ROLES) {
        if (part === 'drums') { const k = IS.kit(); if (k) rows.push(h('div', { class: 'ib-sub' }, 'Drums'), kit(k, 'kit')); continue; }
        const p = part === 'new' ? newPreset() : within(choice(part), prog);
        if (p && p !== BUILTIN && !seen.has(p)) { seen.add(p); rows.push(inst(p)); }
      }
    } else for (const I of fonts) {
      const mel = I.mel.filter(hit), kits = I.kits.filter(hit);
      if (mix && mel.length + kits.length) rows.push(h('div', { class: 'ib-sub' }, IS.name(I.assetId)));
      rows.push(...mel.map(p => inst(p)));
      if (!mix && (kits.length || (I.hits.length && !q))) rows.push(h('div', { class: 'ib-sub' }, 'Drums'));
      rows.push(...kits.map(p => kit({ I, preset: p }, 'kit')));
      if (I.hits.length && !q) rows.push(kit({ I, hits: I.hits }, 'kit'));
    }
    list.replaceChildren(...(rows.length ? rows : [h('p', { class: 'mod-note' }, q ? 'No sound with that name' : 'This mix uses the built-in sounds')]));
  };
  if (IS.on) fill();
  return h('div', { class: 'ib-sec ib-setsec' }, h('div', { class: 'ib-head' }, 'Instrument set'), IS.select(),
    !IS.id ? h('div', { class: 'ib-btns' }, h('button', { class: 'btn tiny', type: 'button', title: 'Choose which sound each kind of part gets', onclick: () => IS.dialog() }, 'Choose sounds')) : !IS.on ? h('p', { class: 'mod-note' }, 'Loading…') : [
      total > 14 ? h('input', { class: 'field ib-q', placeholder: 'Search ' + total + ' sounds', value: IS.q, 'aria-label': 'Search the instrument set', oninput: e => { IS.q = e.target.value; fill(); } }) : null,
      list,
      h('div', { class: 'ib-btns' },
        h('button', { class: 'btn tiny', type: 'button', title: 'Switch the tracks of this song to this set (you can undo it)', onclick: () => IS.applyToSong() }, 'Use in song'),
        h('button', { class: 'btn tiny', type: 'button', title: 'Choose which sound each kind of part gets', onclick: () => IS.dialog() }, 'Choose sounds'))]);
};
IS._test = { familyOf, gmFamily, hitOf, GM_NAMES, near, norm };
})();
