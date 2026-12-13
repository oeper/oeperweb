/* oneBand — its place in the one suite: the File page, the song list on one's home screen, open/new requests, and what epic AI may see. */
(() => {
'use strict';
const RW = window.RW, h = RW.h, ui = RW.ui;
const host = (RW.host = {});
const ms = n => h('span', { class: 'ms', 'aria-hidden': 'true' }, n);

/* ---------- the song list one's home screen reads ---------- */
let indexing = 0;
const index = () => {
  clearTimeout(indexing);
  indexing = setTimeout(async () => {
    try {
      const docs = {};
      for (const p of await RW.idb.all('projects')) {
        let tracks = 0; try { tracks = JSON.parse(p.data).tracks.length; } catch { /* unreadable: still list it */ }
        docs[p.id] = { title: p.name, updated: p.updated, tracks };
      }
      ONE.store.set('om-lib', { docs });
    } catch { /* storage unavailable */ }
  }, 250);
};

/* ---------- the File page ---------- */
const close = () => ONE.backstage.close();
const openSong = async id => {
  if (id !== RW.project.id) { ui.pause(); await RW.saveProject(); await RW.loadProjectById(id); }
  close();
};
const songList = (holder, q = '') => RW.listProjects().then(all => {
  const list = all.filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  const def = (ui.defaultSong() || {}).id;
  holder.replaceChildren(list.length ? h('div', { class: 'list' }, ...list.map(p => h('div', { class: 'list-item' }, ms('graphic_eq'),
    h('button', { class: 'grow song-open', type: 'button', onclick: () => openSong(p.id) }, h('b', null, p.name + (p.id === RW.project.id ? ' · open now' : '')), h('small', null, new Date(p.updated).toLocaleString())),
    h('button', { class: 'tb-btn' + (p.id === def ? ' on' : ''), type: 'button', title: p.id === def ? 'Default song. Press to stop using it' : 'Make this the default song', 'aria-label': 'Default song', 'aria-pressed': String(p.id === def),
      onclick: () => { ui.setDefaultSong(p.id === def ? null : p.id, p.name); songList(holder, q); } }, ms('star')),
    p.id === RW.project.id ? null : h('button', { class: 'tb-btn', type: 'button', title: 'Delete', 'aria-label': 'Delete ' + p.name, onclick: async () => {
      if (!await RW.confirm('Delete song?', `Delete “${p.name}” from this browser? This cannot be undone.`, 'Delete', true)) return;
      await RW.idb.del('projects', p.id); if ((ui.defaultSong() || {}).id === p.id) RW.ls.set('defaultSong', null);
      index(); songList(holder, q);
    } }, ms('delete')))))
    : h('p', { class: 'home-empty' }, q ? 'No songs match that search.' : 'No songs yet. Start one above.'));
});
const pick = async (accept, many, then) => { const fs = await RW.pickFiles(accept, many); if (fs.length) { close(); then(fs); } };
const tile = (icon, title, text, fn) => h('button', { class: 'tile', type: 'button', onclick: fn }, RW.ic(icon), h('b', null, title), h('span', null, text));
const importTiles = () => h('div', { class: 'tiles' },
  tile('upload', 'Audio, MIDI, SoundFont or .zip', 'Added to the open song at the playhead', () => pick('audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a,.mid,.midi,.sf2,.sf3,.sfz,.zip', true, fs => ui.importFiles(fs, { beat: RW.state.playhead }))),
  tile('folder', 'Open a song file', 'A .oneband.zip (or an older .riff.zip)', () => pick('.zip', false, fs => RW.importZip(fs[0]).then(index).catch(e => RW.toast(e.message, 'err')))),
  tile('wave', 'Import from BandLab', 'Rebuild a BandLab song from its downloads', () => { close(); RW.bandlab.open(); }),
  tile('sparkle', 'Find a song', 'Search the web and copy it into the studio', () => { close(); RW.find.open(); }));
const exportRow = (icon, title, text, fn) => h('div', { class: 'list-item' }, ms(icon), h('span', { class: 'grow' }, h('b', null, title), h('small', null, text)),
  h('button', { class: 'btn tonal', type: 'button', onclick: () => { close(); fn(); } }, 'Export'));

const pages = [
  { id: 'home', label: 'Home', icon: 'home', render: b => {
    const hr = new Date().getHours(), holder = h('div');
    const search = h('input', { placeholder: 'Search your songs', 'aria-label': 'Search your songs', oninput: () => songList(holder, search.value) });
    b.append(h('div', { class: 'home-hero' }, h('h1', null, hr < 5 ? 'Up late' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'), h('label', { class: 'home-search' }, ms('search'), search)),
      h('h3', null, 'New'), h('div', { class: 'tiles' }, ...ui.newTiles(close), tile('sparkle', 'Find a song', 'Search the web and copy it in', () => { close(); RW.find.open(); })),
      h('h3', null, 'Your songs'), holder);
    songList(holder);
  } },
  { id: 'open', label: 'Open', icon: 'folder_open', render: b => {
    const holder = h('div');
    b.append(h('h1', null, 'Open and import'), importTiles(), h('h3', null, 'Your songs'), holder);
    songList(holder);
  } },
  { id: 'info', label: 'Info', icon: 'info', render: b => {
    const P = RW.project, bars = Math.ceil(RW.songEnd(P) / RW.bpb(P)), isDef = (ui.defaultSong() || {}).id === P.id;
    const cell = (k, v) => [h('span', null, k), h('span', null, v)];
    b.append(h('h1', null, 'Info'), h('div', { class: 'info' }, ...cell('Song', P.name), ...cell('Tracks', String(P.tracks.length)), ...cell('Length', `${bars} bar${bars === 1 ? '' : 's'} · ${RW.fmtClock(RW.songEnd(P) * RW.spb(P))}`),
      ...cell('Tempo', `${P.bpm} BPM · ${P.sig.join('/')}`), ...cell('Key', `${RW.NOTE_NAMES[P.key]} ${P.scale}`)),
    h('div', { class: 'bs-row' },
      h('button', { class: 'btn filled', type: 'button', onclick: async () => { await RW.saveProject(); index(); RW.toast('Saved in this browser'); } }, 'Save now'),
      h('button', { class: 'btn outlined', type: 'button', onclick: async () => { if (isDef) ui.setDefaultSong(null); else { await RW.saveProject(); ui.setDefaultSong(P.id, P.name); } ONE.backstage.show('info'); } },
        isDef ? 'Stop using as default song' : 'Make this the default song')),
    h('p', { class: 'muted-p' }, 'Songs and their recordings are kept in this browser. Export a song file with samples to keep a copy or move to another computer.'));
  } },
  { id: 'export', label: 'Export', icon: 'ios_share', render: b => b.append(h('h1', null, 'Export'), h('div', { class: 'list' },
    exportRow('audio_file', 'Mixdown (.wav)', 'The whole song or the loop as one file', () => ui.exportDialog()),
    exportRow('library_music', 'Stems (.zip)', 'One WAV for each track', () => ui.exportStems()),
    exportRow('piano', 'MIDI (.mid)', 'Instrument and drum parts', () => ui.exportMidi()),
    exportRow('folder_zip', 'Song file with samples', 'Everything, to open again in oneBand', () => RW.exportProjectZip()))) },
  '-',
  { id: 'settings', label: 'Settings', icon: 'settings', render: b => b.append(h('h1', null, 'Settings'), h('div', { class: 'bs-row' },
    h('button', { class: 'btn filled', type: 'button', onclick: () => { close(); ui.settings(); } }, 'Open settings'),
    h('button', { class: 'btn outlined', type: 'button', onclick: () => { close(); ui.shortcuts(); } }, 'Keyboard shortcuts'))) },
];

/* ---------- what epic AI may see and do here ----------
   It can read the song's settings and search for existing songs. It gets no note data and has no way to write into the song:
   composing is left to the person. */
const summary = () => {
  const P = RW.project, bpb = RW.bpb(P), fx = list => (list || []).filter(f => f.on !== false).map(f => (RW.FX_TYPES[f.type] || {}).name || f.type).join(', ') || 'none';
  const lines = [`Song: ${P.name}`, `Tempo ${P.bpm} BPM, ${P.sig.join('/')}, key ${RW.NOTE_NAMES[P.key]} ${P.scale}, swing ${Math.round((P.swing || 0) * 100)}%, ${Math.ceil(RW.songEnd(P) / bpb)} bars`,
    `Master volume ${Math.round(P.masterVol * 100)}%, limiter ${P.limiter ? 'on' : 'off'}, master effects: ${fx(P.masterFx)}`, 'Tracks:'];
  for (const t of P.tracks) lines.push(`- ${t.name} (${t.kind === 'audio' ? 'audio' : t.kind === 'drums' ? 'drum machine' : 'instrument'}${t.instrument && t.instrument.name ? ': ' + t.instrument.name : ''}), volume ${Math.round(t.volume * 100)}%, pan ${Math.round(t.pan * 100)}, ${t.mute ? 'muted, ' : ''}${t.solo ? 'solo, ' : ''}${t.regions.length} region${t.regions.length === 1 ? '' : 's'}, effects: ${fx(t.fx)}`);
  if (!P.tracks.length) lines.push('- none yet');
  return lines.join('\n').slice(0, 6000);
};
window.OBAI = {
  summary,
  search: q => RW.find.search(q),
  sites: q => RW.find.sites(q),
  importSong: async (r, how) => { await RW.find.import(r, how); close(); },
  openFind: q => { close(); RW.find.open(q); },
};

/* ---------- start, after the studio is on screen ---------- */
host.start = () => {
  ONE.boot('om', 'band');
  ONE.backstage(pages);
  // canvases read their colours when they are drawn: redraw when the theme or the app colour changes
  let pending = 0;
  const repaint = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => ui.repaint()); };
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
  repaint();
  if (document.fonts) document.fonts.ready.then(repaint);
  RW.bus.on('saved', index); RW.bus.on('songs', index); index();
  const pendingId = ONE.pendingOpen(); if (pendingId) openSong(pendingId);
  ONE.onOpenRequest = id => openSong(id);
  ONE.onNewRequest = () => { close(); ui.newProject(); };
  // one hides this app when you go to another one: stop the sound and keep the work
  addEventListener('message', e => { const m = e.data; if (ONE.embedded && e.source === window.parent && m && m.one && m.to === 'band' && m.type === 'hidden') { if (RW.engine.playing) ui.pause(); RW.live.allOff(); RW.saveProject(); } });
};
})();
