/* oneBand — find an existing song online and copy it into the studio.
   Two libraries let a page search them from the browser (BitMidi and Wikimedia Commons). MidiWorld doesn't let a page read
   it, and MuseScore, Online Sequencer and BandLab don't allow automated access, so for those the person searches on the site,
   presses its own download button and oneBand picks the file up from the Downloads folder. */
(() => {
'use strict';
const RW = window.RW, h = RW.h, ui = RW.ui;
const F = (RW.find = {});
const MAX_BYTES = 8 * 1048576;
const clean = s => String(s || '').replace(/^File:/i, '').replace(/\.(mid|midi)$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 80) || 'Song';

// Where else to look. These open in a new tab; the download there is the person's own click.
F.sites = q => [
  { name: 'MidiWorld', url: 'https://www.midiworld.com/search/?q=' + encodeURIComponent(q), how: 'press download' },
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
  const page = async n => (await (await get('https://bitmidi.com/api/midi/search?q=' + encodeURIComponent(q) + '&page=' + n)).json()).result || {};
  const first = await page(0);
  const second = first.pageTotal > 1 ? await page(1).catch(() => ({})) : {}; // the best match isn't always on the first page
  return [...(first.results || []), ...(second.results || [])].filter(x => /^\/uploads\/\d+\.mid$/.test(x.downloadUrl || '')).map(x => ({
    id: 'bm' + x.id, plays: Number(x.plays) || 0, title: clean(x.name), source: 'BitMidi', url: 'https://bitmidi.com' + x.downloadUrl,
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

/* Both libraries match loosely ("graze the roof" returns everything with "roof"), so results are judged again here:
   a title has to hold the words that matter (small typos allowed) to count as the song that was asked for. */
const STOP = new Set('a an and the of to in on my your for from with by is it song theme midi mid'.split(' '));
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const near = (a, b) => { // at most one letter added, missing, changed or swapped
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
};
F.rank = (q, list) => {
  const all = norm(q).split(' ').filter(Boolean), key = all.filter(w => !STOP.has(w)), words = key.length ? key : all, squash = all.join('');
  const scored = list.map((r, n) => {
    const toks = norm(r.title).split(' '), whole = toks.join('');
    const at = words.map(w => toks.findIndex(k => k === w || (w.length >= 3 && k.startsWith(w)) || (w.length >= 5 && near(w, k))));
    const phrase = squash.length >= 4 && whole.includes(squash);
    const found = phrase ? 1 : at.filter(i => i >= 0).length / words.length;
    const inOrder = at.every((i, j) => i >= 0 && (!j || i > at[j - 1]));
    const score = found * 100 + (phrase ? 40 : 0) + (inOrder ? 10 : 0) - Math.min(20, toks.length) + Math.log10((r.plays || 0) + 1) * 4 - n * 0.01;
    return { r, score, good: found === 1 || (words.length >= 4 && found >= 0.75) };
  }).sort((a, b) => b.score - a.score);
  return { results: scored.filter(s => s.good).map(s => s.r), loose: scored.filter(s => !s.good).map(s => s.r) };
};

// Resolves to { results, loose, failed }: results are real matches, loose only share a word or so. failed means neither library could be reached (offline, or a preview that blocks the web).
F.search = async q => {
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!q) return { results: [], loose: [], failed: false };
  const [a, b] = await Promise.allSettled([bitmidi(q), commons(q)]);
  const x = a.status === 'fulfilled' ? a.value : [], y = b.status === 'fulfilled' ? b.value : [];
  const { results, loose } = F.rank(q, [...x, ...y]);
  return { results: results.slice(0, 14), loose: loose.slice(0, 10), failed: a.status === 'rejected' && b.status === 'rejected' };
};

const isEmpty = () => !RW.project.tracks.some(t => t.regions.length);

// The bytes of a result, kept for a while so hearing it and then importing it downloads it once.
const files = new Map();
const download = async r => {
  let buf = files.get(r.url);
  if (buf) return buf;
  buf = await (await get(r.url)).arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error('That file is too big to import.');
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (String.fromCharCode(...head) !== 'MThd') throw new Error('That download isn’t a MIDI file.');
  files.set(r.url, buf);
  if (files.size > 8) files.delete(files.keys().next().value);
  return buf;
};
const offline = e => e.message === 'Failed to fetch' || e.name === 'AbortError' ? 'That file couldn’t be downloaded here.' : e.message;

// Hear the start of a result before taking it. done() runs when it stops, for whatever reason.
F.preview = (r, done) => RW.auditionSong(async () => {
  try { return RW.DSP.readMidi(await download(r)); } catch (e) { throw new Error(offline(e)); }
}, done);

// Copy one result into the studio. how: 'new' = its own song, 'add' = new tracks in the open song.
F.import = async (r, how = 'new') => {
  const buf = await download(r);
  RW.auditionStop();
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
      catch (e) { b.disabled = false; b.textContent = label; RW.toast(offline(e), 'err'); }
    } }, label);
    return b;
  };
  return h('div', { class: 'fs-row' }, RW.previewButton(r.title, null, end => F.preview(r, end)),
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
    RW.auditionStop();
    list.replaceChildren(h('p', { class: 'muted-p' }, 'Searching…'));
    more.hidden = false;
    more.replaceChildren(h('b', null, 'Not there? Look on'), h('div', { class: 'fs-sites' }, ...F.sites(q).map(s => h('a', { class: 'btn small', href: s.url, target: '_blank', rel: 'noopener noreferrer', title: s.how }, s.name))),
      h('small', null, 'Turn on “Watch my downloads” below, then use the site’s own download (MIDI works best). The song opens here by itself.'));
    const got = await F.search(q);
    if (mine !== run) return;
    if (got.failed) list.replaceChildren(h('p', { class: 'muted-p' }, 'Song search can’t reach the web from here. Use the site buttons below, then drop or choose the downloaded file.'));
    else {
      const rows = rs => rs.map(r => row(r, () => d.close()));
      const out = got.results.length ? rows(got.results) : [h('p', { class: 'muted-p' }, `These libraries don’t have “${q}”. The sites below have more.`)];
      if (got.loose.length) {
        const show = h('button', { class: 'btn small fs-loose', type: 'button', onclick: () => show.replaceWith(h('p', { class: 'muted-p' }, 'These only match some of your words:'), ...rows(got.loose)) }, `Show ${got.loose.length} loosely related`);
        out.push(show);
      }
      list.replaceChildren(...out);
    }
  };
  const form = h('form', { class: 'fs-form', onsubmit: e => { e.preventDefault(); search(); } }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Search'));
  const watch = RW.watchPanel({ match: /\.(mid|midi|mp3|wav|m4a|ogg|flac)$/i, onFiles: fs => { F.takeFiles(fs); } });
  const body = h('div', { class: 'fs' }, form, list, more, watch,
    h('p', { class: 'muted-p' }, 'These are files people shared online. Songs belong to their writers: use them to practise and learn unless the licence says otherwise.'));
  const d = RW.dialog({ title: 'Find a song', wide: true, body, onClose: () => { watch.stop(); RW.auditionStop(); }, actions: [{ label: 'Close' }] });
  setTimeout(() => input.focus(), 30);
  if (first) search();
  return d;
};
})();
