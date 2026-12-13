/* oneBand — find an existing song online and copy it into the studio.
   Two libraries let a page search them from the browser (BitMidi and Wikimedia Commons). MuseScore, Online Sequencer and
   BandLab don't allow automated access, so for those the person searches on the site, presses its own download button and
   oneBand picks the file up from the Downloads folder. */
(() => {
'use strict';
const RW = window.RW, h = RW.h, ui = RW.ui;
const F = (RW.find = {});
const MAX_BYTES = 8 * 1048576;
const clean = s => String(s || '').replace(/^File:/i, '').replace(/\.(mid|midi)$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 80) || 'Song';

// Where else to look. These open in a new tab; the download there is the person's own click.
F.sites = q => [
  { name: 'MuseScore', url: 'https://musescore.com/sheetmusic?text=' + encodeURIComponent(q), how: 'Download › MIDI' },
  { name: 'Online Sequencer', url: 'https://onlinesequencer.net/sequences?search=' + encodeURIComponent(q), how: 'open the sequence › Download MIDI' },
  { name: 'BandLab', url: 'https://www.bandlab.com/search?q=' + encodeURIComponent(q), how: 'fork it, then download its tracks' },
];

const get = async url => {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 15000);
  try { const r = await fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
  finally { clearTimeout(t); }
};

async function bitmidi(q) {
  const d = await (await get('https://bitmidi.com/api/midi/search?q=' + encodeURIComponent(q) + '&page=0')).json();
  return ((d.result && d.result.results) || []).filter(x => /^\/uploads\/\d+\.mid$/.test(x.downloadUrl || '')).slice(0, 10).map(x => ({
    id: 'bm' + x.id, title: clean(x.name), source: 'BitMidi', url: 'https://bitmidi.com' + x.downloadUrl,
    page: 'https://bitmidi.com' + (/^\/[\w-]+$/.test(x.url || '') ? x.url : ''), info: x.plays ? Number(x.plays).toLocaleString() + ' plays' : '',
  }));
}
async function commons(q) {
  const d = await (await get('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=' +
    encodeURIComponent('filemime:audio/midi ' + q) + '&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiextmetadatafilter=LicenseShortName')).json();
  return Object.values((d.query && d.query.pages) || {}).sort((a, b) => a.index - b.index).map(p => {
    const i = (p.imageinfo || [])[0]; if (!i || !/^https:\/\/upload\.wikimedia\.org\//.test(i.url || '')) return null;
    const lic = i.extmetadata && i.extmetadata.LicenseShortName;
    return { id: 'wc' + p.pageid, title: clean(p.title), source: 'Wikimedia Commons', url: i.url.split('?')[0], page: i.descriptionurl, info: lic ? String(lic.value).slice(0, 30) : '' };
  }).filter(Boolean);
}

// Resolves to { results, failed }: failed means neither library could be reached (offline, or a preview that blocks the web).
F.search = async q => {
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!q) return { results: [], failed: false };
  const [a, b] = await Promise.allSettled([bitmidi(q), commons(q)]);
  const x = a.status === 'fulfilled' ? a.value : [], y = b.status === 'fulfilled' ? b.value : [];
  const results = [];
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if (x[i]) results.push(x[i]); if (y[i]) results.push(y[i]); }
  return { results: results.slice(0, 14), failed: a.status === 'rejected' && b.status === 'rejected' };
};

const isEmpty = () => !RW.project.tracks.some(t => t.regions.length);

// Copy one result into the studio. how: 'new' = its own song, 'add' = new tracks in the open song.
F.import = async (r, how = 'new') => {
  const res = await get(r.url);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error('That file is too big to import.');
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (String.fromCharCode(...head) !== 'MThd') throw new Error('That download isn’t a MIDI file.');
  const file = new File([buf], r.title.replace(/[\\/:*?"<>|]+/g, ' ') + '.mid', { type: 'audio/midi' });
  if (how === 'add') await ui.importMidi(file); else await ui.songFromMidi(file);
};

// Files that arrived in a watched folder (or were chosen): each MIDI file becomes a song, sound files go into the open song.
let queue = Promise.resolve();
F.takeFiles = files => {
  queue = queue.then(async () => {
    for (const f of files) {
      if (/\.(mid|midi)$/i.test(f.name)) { await ui.songFromMidi(f); RW.toast(`“${clean(f.name)}” is in the studio`); }
      else await ui.importFiles([f], { beat: isEmpty() ? 0 : RW.state.playhead });
    }
  }).catch(e => RW.toast(e.message || 'That file could not be imported', 'err'));
  return queue;
};

// One search result as a row with its two buttons (used by the dialog).
const row = (r, done) => {
  const go = (label, how, primary) => {
    const b = h('button', { class: 'btn small' + (primary ? ' primary' : ''), type: 'button', onclick: async () => {
      b.disabled = true; b.textContent = 'Importing…';
      try { await F.import(r, how); done(); RW.toast(how === 'new' ? `“${r.title}” is in the studio` : `Added “${r.title}” to this song`); }
      catch (e) { b.disabled = false; b.textContent = label; RW.toast(e.message === 'Failed to fetch' ? 'That file couldn’t be downloaded here.' : e.message, 'err'); }
    } }, label);
    return b;
  };
  return h('div', { class: 'fs-row' },
    h('div', { class: 'fs-info' }, h('b', null, r.title),
      h('small', null, h('a', { href: r.page, target: '_blank', rel: 'noopener noreferrer' }, r.source), r.info ? ' · ' + r.info : '')),
    go('New song', 'new', true), go('Add', 'add'));
};

F.open = (first = '') => {
  const input = h('input', { class: 'field', type: 'search', placeholder: 'Song, artist or composer', 'aria-label': 'Search for a song', value: first, spellcheck: 'false' });
  const list = h('div', { class: 'fs-list', 'aria-live': 'polite' });
  const more = h('div', { class: 'fs-more', hidden: true });
  let run = 0;
  const search = async () => {
    const q = input.value.trim(); if (!q) { input.focus(); return; }
    const mine = ++run;
    list.replaceChildren(h('p', { class: 'muted-p' }, 'Searching…'));
    more.hidden = false;
    more.replaceChildren(h('b', null, 'Not there? Look on'), h('div', { class: 'fs-sites' }, ...F.sites(q).map(s => h('a', { class: 'btn small', href: s.url, target: '_blank', rel: 'noopener noreferrer', title: s.how }, s.name))),
      h('small', null, 'Turn on “Watch my downloads” below, then use the site’s own download (MIDI works best). The song opens here by itself.'));
    const got = await F.search(q);
    if (mine !== run) return;
    if (got.failed) list.replaceChildren(h('p', { class: 'muted-p' }, 'Song search can’t reach the web from here. Use the site buttons below, then drop or choose the downloaded file.'));
    else if (!got.results.length) list.replaceChildren(h('p', { class: 'muted-p' }, 'Nothing found. Try just the song’s name, or look on the sites below.'));
    else list.replaceChildren(...got.results.map(r => row(r, () => d.close())));
  };
  const form = h('form', { class: 'fs-form', onsubmit: e => { e.preventDefault(); search(); } }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Search'));
  const watch = RW.watchPanel({ match: /\.(mid|midi|mp3|wav|m4a|ogg|flac)$/i, onFiles: fs => { F.takeFiles(fs); } });
  const body = h('div', { class: 'fs' }, form, list, more, watch,
    h('p', { class: 'muted-p' }, 'These are files people shared online. Songs belong to their writers: use them to practise and learn unless the licence says otherwise.'));
  const d = RW.dialog({ title: 'Find a song', wide: true, body, onClose: () => watch.stop(), actions: [{ label: 'Close' }] });
  setTimeout(() => input.focus(), 30);
  if (first) search();
  return d;
};
})();
