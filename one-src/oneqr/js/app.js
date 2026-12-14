/* oneQR: the form, the preview, saved codes, reading a code from a picture, export. */
'use strict';
ONE.boot('oq', 'qr');
const { el, esc, icon, store, clamp } = ONE;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const A = window.OQ = {};

const LOOKS = [
  { name:'Classic', fg:'#000000', bg:'#ffffff', eyeColor:'', dots:'square', eyes:'square' },
  { name:'Ink', fg:'#1a237e', bg:'#ffffff', eyeColor:'', dots:'rounded', eyes:'rounded' },
  { name:'Forest', fg:'#1b4d2e', bg:'#f4f7ef', eyeColor:'', dots:'dots', eyes:'circle' },
  { name:'Berry', fg:'#6a1b4d', bg:'#fff5f8', eyeColor:'#ad1457', dots:'rounded', eyes:'rounded' },
  { name:'Violet', fg:'#311b92', bg:'#ffffff', eyeColor:'#5e35b1', dots:'dots', eyes:'rounded' },
  { name:'Sand', fg:'#4e342e', bg:'#fbf3e4', eyeColor:'#bf360c', dots:'square', eyes:'circle' },
];

const lib = store.get('oq-lib', null) || { current:null, docs:{} };
lib.docs = lib.docs || {};
let doc, saveTimer = 0, checkTimer = 0, checkRun = 0;

const blank = type => ({ v:1, id:ONE.uid(), title:'', named:false, type:QR.TYPES[type] ? type : 'link', data:{}, style:Object.assign({}, QR.STYLE, store.get('oq-style', {})), created:Date.now(), updated:Date.now() });
const fields = () => doc.data[doc.type] || (doc.data[doc.type] = doc.type === 'wifi' ? { sec:'WPA' } : {});
const text = () => QR.payload(doc.type, fields());
const titleOf = () => (doc.named && doc.title) || QR.title(doc.type, fields()) || 'Untitled code';
const fileName = () => titleOf().replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'code';
A.doc = () => doc;

/* a doc that came from a file or another device: keep only what oneQR knows */
function normalize(d){
  if (!d || typeof d !== 'object' || !QR.TYPES[d.type] || typeof d.data !== 'object' || !d.data) return null;
  const out = blank(d.type);
  out.id = typeof d.id === 'string' && /^[\w-]{1,40}$/.test(d.id) ? d.id : out.id;
  out.title = String(d.title || '').slice(0, 80); out.named = !!d.named;
  out.created = Number(d.created) || out.created; out.updated = Number(d.updated) || out.updated;
  Object.keys(QR.TYPES).forEach(t => { const src = d.data[t]; if (!src || typeof src !== 'object') return; const f = {}; QR.TYPES[t].fields.forEach(([k, , kind]) => { if (k in src) f[k] = kind === 'check' ? !!src[k] : String(src[k] == null ? '' : src[k]).slice(0, 3000); }); out.data[t] = f; });
  out.style = cleanStyle(Object.assign({}, QR.STYLE, d.style || {}));
  return out;
}
function cleanStyle(s){
  const d = QR.STYLE, hex = (v, or) => /^#[0-9a-f]{6}$/i.test(v) ? v : or, pick = (v, list, or) => list.includes(v) ? v : or;
  return { fg:hex(s.fg, d.fg), bg:hex(s.bg, d.bg), clear:!!s.clear, dots:pick(s.dots, ['square', 'rounded', 'dots'], d.dots), eyes:pick(s.eyes, ['square', 'rounded', 'circle'], d.eyes), eyeColor:hex(s.eyeColor, ''), ec:pick(s.ec, ['L', 'M', 'Q', 'H'], d.ec),
    margin:clamp(Math.round(Number(s.margin ?? d.margin)) || 0, 0, 8), size:pick(Number(s.size), [512, 1024, 2048, 4096], d.size), logo:/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.logo) ? s.logo : '', logoSize:clamp(Number(s.logoSize) || d.logoSize, 12, 28), caption:String(s.caption || '').slice(0, 60) };
}

/* ---------- saving ---------- */
const saveState = $('#saveState');
const worthSaving = () => !!lib.docs[doc.id] || !!text();
function save(){
  clearTimeout(saveTimer); saveTimer = 0;
  if (!worthSaving()) { saveState.classList.remove('busy'); return; }
  doc.title = titleOf(); doc.updated = Date.now();
  const ok = store.set('oq-doc-' + doc.id, doc);
  if (ok) {
    let thumb = '';
    try { if (text()) thumb = 'data:image/svg+xml,' + encodeURIComponent(QR.svg(QR.matrix(text(), doc.style.ec), Object.assign({}, doc.style, { logo:'', caption:'' }), 150)); } catch {}
    if (thumb.length > 40000) thumb = ''; // a very dense code: the list shows an icon instead
    lib.docs[doc.id] = { title:doc.title, updated:doc.updated, created:doc.created, type:doc.type, thumb };
    lib.current = doc.id; store.set('oq-lib', lib);
  }
  saveState.classList.remove('busy'); saveState.textContent = ok ? 'Saved' : 'Not saved';
  if (!ok) ONE.toast('This browser’s storage is full. Delete some files to keep saving.');
}
function dirty(){
  doc.updated = Date.now();
  if (!worthSaving()) return;
  saveState.classList.add('busy'); saveState.textContent = 'Saving';
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 500);
}
addEventListener('pagehide', () => { if (saveTimer) save(); });
addEventListener('message', e => { const m = e.data; if (m && m.one && m.to === 'qr' && m.type === 'hidden' && saveTimer) save(); });

/* ---------- the form ---------- */
const tabs = $('#tabs');
tabs.append(el('button', { class:'tab file', html:'File', onclick:() => { if (saveTimer) save(); ONE.backstage.show('home'); } }));
Object.entries(QR.TYPES).forEach(([k, t]) => tabs.append(el('button', { class:'tab', role:'tab', 'data-type':k, html:`${icon(t.icon)}${esc(t.name)}`, onclick:() => setType(k) })));

function setType(type){ if (!QR.TYPES[type] || type === doc.type) return; doc.type = type; buildForm(); render(); dirty(); }

function buildForm(){
  const t = QR.TYPES[doc.type], f = fields(), box = $('#fields');
  $$('#tabs .tab[data-type]').forEach(b => { const on = b.dataset.type === doc.type; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  const active = $('#tabs .tab.active'); if (active && active.scrollIntoView) active.scrollIntoView({ block:'nearest', inline:'nearest' });
  $('#formTitle').textContent = t.name;
  box.innerHTML = '';
  const short = { wifi:['ssid', 'pass'], contact:['first', 'last', 'phone', 'email', 'org', 'job'], event:['start', 'end'], place:['lat', 'lng'] }[doc.type] || [];
  t.fields.forEach(([key, label, kind, placeholder, choices]) => {
    let input, wrap;
    const changed = () => { f[key] = kind === 'check' ? input.checked : input.value; if (doc.type === 'wifi' && key === 'sec') buildForm(); render(); dirty(); };
    if (kind === 'check') { input = el('input', { type:'checkbox', class:'cb', id:'f-' + key, onchange:changed }); input.checked = !!f[key]; wrap = el('label', { class:'cbl wide' }, input, label); }
    else {
      if (kind === 'textarea') input = el('textarea', { class:'tf', rows:4 });
      else if (kind === 'select') { input = el('select', { class:'tf' }); choices.forEach(([v, n]) => input.append(el('option', { value:v, text:n }))); }
      else input = el('input', { class:'tf', type:kind === 'email' || kind === 'url' ? 'text' : kind, inputmode:kind === 'url' ? 'url' : kind === 'email' ? 'email' : kind === 'tel' ? 'tel' : null, autocomplete:'off', spellcheck:false });
      input.id = 'f-' + key; if (placeholder) input.placeholder = placeholder;
      input.value = f[key] != null ? f[key] : (kind === 'select' ? choices[0][0] : '');
      input.addEventListener(kind === 'select' ? 'change' : 'input', changed);
      let control = input;
      if (kind === 'password') {
        if (doc.type === 'wifi' && f.sec === 'nopass') return;
        input.autocomplete = 'new-password';
        control = el('span', { class:'pwrap' }, input, el('button', { class:'icon-btn', type:'button', title:'Show the password', 'aria-label':'Show the password', html:icon('visibility'), onclick:e => { const hide = input.type === 'text'; input.type = hide ? 'password' : 'text'; e.currentTarget.innerHTML = icon(hide ? 'visibility' : 'visibility_off'); } }));
      }
      wrap = el('label', { class:'field' + (short.includes(key) ? '' : ' wide') }, el('span', { class:'field-label', text:label }), control);
    }
    box.append(wrap);
  });
  // "3.15, 101.71" pasted into the latitude box fills both
  if (doc.type === 'place') $('#f-lat').addEventListener('input', e => { const m = /^\s*(-?[\d.]+)\s*[,;]\s*(-?[\d.]+)\s*$/.exec(e.target.value); if (!m) return; f.lat = m[1]; f.lng = m[2]; e.target.value = m[1]; $('#f-lng').value = m[2]; render(); dirty(); });
}

const STYLE_IDS = ['fg', 'bg', 'eyeColor', 'clear', 'dots', 'eyes', 'ec', 'margin', 'caption', 'logoSize', 'size'];
function syncStyle(){
  const s = doc.style;
  STYLE_IDS.forEach(id => { const i = $('#' + id); if (id === 'clear') i.checked = s.clear; else if (id === 'eyeColor') i.value = s.eyeColor || s.fg; else if (i !== document.activeElement) i.value = s[id]; });
  $('#bg').disabled = s.clear;
  $('#ec').disabled = !!s.logo; if (s.logo) $('#ec').value = 'H';
  $('#logoRemove').hidden = !s.logo; $('#logoSizeWrap').hidden = !s.logo; $('#logoLabel').textContent = s.logo ? 'Change logo' : 'Add a logo';
}
function setStyle(patch){
  Object.assign(doc.style, patch);
  const keep = Object.assign({}, doc.style); delete keep.logo; delete keep.caption; store.set('oq-style', keep); // new codes start with the last look used
  syncStyle(); render(); dirty();
}
A.setStyle = setStyle;
STYLE_IDS.forEach(id => $('#' + id).addEventListener(['dots', 'eyes', 'ec', 'clear', 'size'].includes(id) ? 'change' : 'input', e => {
  const i = e.target;
  if (id === 'logoSize' || id === 'margin' || id === 'size') return setStyle({ [id]:Number(i.value) });
  if (id === 'clear') return setStyle({ clear:i.checked });
  setStyle({ [id]:i.value });
}));
LOOKS.forEach(l => $('#presets').append(el('button', { class:'preset', title:l.name, 'aria-label':l.name + ' look', style:{ background:l.bg }, html:`<i style="background:${l.fg};border-radius:${l.dots === 'dots' ? '50%' : l.dots === 'rounded' ? '6px' : '0'};box-shadow:${l.eyeColor ? '0 0 0 4px ' + l.eyeColor + '55' : 'none'}"></i>`, onclick:() => { const { name, ...look } = l; setStyle(Object.assign({ clear:false }, look)); } })));

/* ---------- preview ---------- */
const effective = () => Object.assign({}, doc.style, doc.style.logo ? { ec:'H' } : null);
function svgNow(px){ const t = text(); if (!t) return ''; const s = effective(); return QR.svg(QR.matrix(t, s.ec), s, px); }

let ready = null;
const library = () => ready || (ready = ONE.loadScript(QR.LIB).catch(err => { ready = null; throw err; }));

async function render(){
  const t = text(), box = $('#codebox'), out = $('#code'), title = $('#docTitle');
  if (!doc.named && title !== document.activeElement) title.value = titleOf();
  $('#raw').textContent = doc.type === 'wifi' && t ? t.replace(/;P:(?:\\.|[^;])*;/, ';P:••••••;') : t;
  let problem = '';
  if (t) {
    try { await library(); } catch { problem = 'The code maker couldn’t load. Check your connection and try again.'; }
  }
  if (t !== text()) return; // typed on while the library was loading
  let svg = '';
  if (t && !problem) { try { svg = svgNow(360); } catch { problem = 'That is too much text for one code. Shorten it, or lower the error correction.'; } }
  out.innerHTML = svg;
  box.classList.toggle('has', !!svg); box.classList.toggle('clear', !!svg && doc.style.clear);
  $('#hint span:last-child').textContent = problem || 'Fill in the form to make your code';
  $$('#actions .btn').forEach(b => b.disabled = !svg);
  const warn = svg ? QR.warning(effective()) : '';
  const wc = $('#warnChip'); wc.hidden = !warn; wc.innerHTML = warn ? icon('warning') + esc(warn) : '';
  checkScan(svg, t);
}

/* draw an SVG string onto a canvas `width` pixels wide */
function raster(svg, width, white){
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = width; c.height = Math.round(width * img.height / img.width); const g = c.getContext('2d'); if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height); ok(c); };
    img.onerror = () => bad(new Error('The picture could not be drawn'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
/* the text in a picture of a code, or '' */
async function readCanvas(canvas){
  if (window.BarcodeDetector) { try { const found = await new BarcodeDetector({ formats:['qr_code'] }).detect(canvas); if (found.length) return found[0].rawValue; } catch {} }
  await ONE.loadScript(QR.READER);
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const hit = window.jsQR(d.data, d.width, d.height, { inversionAttempts:'attemptBoth' });
  return hit ? hit.data : '';
}
/* read our own preview back, so a look that doesn't scan is caught before it is printed */
function checkScan(svg, expected){
  const chip = $('#scanChip'), run = ++checkRun;
  clearTimeout(checkTimer); chip.hidden = true;
  if (!svg) return;
  checkTimer = setTimeout(async () => {
    try {
      const s = effective(), n = Number((/viewBox="0 0 (\d+)/.exec(svg) || [])[1]) || 40;
      const m = QR.matrix(expected, s.ec);
      let good = false;
      for (const px of [8, 6]) { good = await readCanvas(await raster(QR.svg(m, s, n * px), n * px, true)) === expected; if (good || run !== checkRun) break; } // the reader is fussy about some sizes
      if (run !== checkRun) return;
      chip.hidden = false; chip.className = 'chip' + (good ? '' : ' bad');
      chip.innerHTML = good ? icon('check_circle') + 'Checked: it scans' : icon('help') + 'The test read failed. Try it with your phone, or use a plainer look.';
    } catch {} // the reader couldn't load: say nothing
  }, 700);
}

/* ---------- logo ---------- */
$('#logoInput').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    setStyle({ logo:c.toDataURL('image/png') });
  } catch { ONE.toast('That picture couldn’t be opened.'); }
});

/* ---------- export ---------- */
const need = () => { if (text() && $('#codebox').classList.contains('has')) return true; ONE.toast('Fill in the form first.'); return false; };
const pngBlob = async () => { const s = effective(), c = await raster(svgNow(s.size), s.size); return new Promise((ok, bad) => c.toBlob(b => b ? ok(b) : bad(new Error('no picture')), 'image/png')); };
A.png = async () => { if (!need()) return; try { await ONE.download(fileName() + '.png', await pngBlob(), 'image/png'); } catch { ONE.toast('That picture couldn’t be made. Try a smaller width.'); } };
A.svg = () => { if (need()) ONE.download(fileName() + '.svg', svgNow(), 'image/svg+xml'); };
A.copy = async () => { if (!need()) return; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png':pngBlob() })]); ONE.toast('Picture copied.'); } catch { ONE.toast('This browser can’t copy pictures. Use PNG instead.'); } };
A.copyText = () => { if (need()) ONE.copyText(text(), 'Copied what the code says.'); };
A.print = () => { if (!need()) return; if (saveTimer) save(); $('#printArea').innerHTML = svgNow(); setTimeout(() => window.print(), 50); };
A.exportFile = () => ONE.download(fileName() + '.oneqr', JSON.stringify(Object.assign({}, doc, { title:titleOf() })), 'application/json');

/* ---------- reading a code from a picture ---------- */
async function scanFile(file){
  if (!file || !/^image\//.test(file.type)) return ONE.toast('Choose a picture of a code.');
  let got = '';
  try {
    const bmp = await createImageBitmap(file);
    for (const edge of [1600, 900, 500]) { // big photos read better scaled down
      const k = Math.min(1, edge / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      got = await readCanvas(c); if (got) break;
    }
  } catch { return ONE.toast(navigator.onLine === false ? 'Reading needs a connection the first time.' : 'That picture couldn’t be read.'); }
  if (!got) return ONE.toast('No code found in that picture. Try a sharper or closer one.');
  const parsed = QR.parse(got), web = /^https?:\/\//i.test(got);
  ONE.modal({ title:`Found a ${QR.TYPES[parsed.type].name} code`, icon:'qr_code_scanner', width:460, body:el('div', { class:'scanned' }, el('pre', { text:got }), web ? el('small', { text:'Check the address before you open it.' }) : null),
    actions:[{ label:'Close' }, { label:'Copy', on:() => ONE.copyText(got) },
      ...(web ? [{ label:'Open link', on:() => window.open(got, '_blank', 'noopener,noreferrer') }] : []),
      { label:'Edit as a new code', kind:'filled', on:() => { newCode(parsed.type, parsed.fields); } }] });
}
$('#scanInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; scanFile(f); });
addEventListener('paste', e => { const f = [...(e.clipboardData && e.clipboardData.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); scanFile(f); } });
const work = $('#work');
work.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); work.classList.add('drop'); } });
work.addEventListener('dragleave', e => { if (!work.contains(e.relatedTarget)) work.classList.remove('drop'); });
work.addEventListener('drop', e => { work.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); if (/^image\//.test(f.type)) scanFile(f); else f.text().then(t => importText(t)); });

/* ---------- documents ---------- */
function show(){ buildForm(); syncStyle(); $('#docTitle').value = titleOf(); saveState.textContent = 'Saved'; saveState.classList.remove('busy'); render(); }
function open(d){ if (saveTimer) save(); doc = d; if (lib.docs[doc.id]) { lib.current = doc.id; store.set('oq-lib', lib); } ONE.backstage.close(); show(); }
function openSaved(id){ const d = normalize(store.get('oq-doc-' + id)); if (!d) return ONE.toast('That code couldn’t be opened.'); d.id = id; open(d); }
function newCode(type, data){
  if (saveTimer) save();
  const d = blank(type); if (data) d.data[d.type] = data;
  open(d); if (data) { dirty(); return; }
  const first = $('#fields .tf'); if (first) setTimeout(() => first.focus(), 250);
}
A.newCode = newCode;
// epic AI (and its Undo) hands back a whole code: same checks as a file, then redraw and save
A.load = d => { const n = normalize(d); if (!n) return; doc = n; show(); dirty(); };
function importText(t, name){
  let d = null; try { d = normalize(JSON.parse(t)); } catch {}
  if (!d) return ONE.toast('That isn’t a oneQR code.');
  if (lib.docs[d.id]) d.id = ONE.uid();
  if (!d.title) d.title = String(name || '').replace(/\.[^.]+$/, '');
  open(d); save(); ONE.toast(`Opened “${titleOf()}”.`);
}
$('#openInput').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) importText(await f.text(), f.name); });
function remove(id){ store.del('oq-doc-' + id); delete lib.docs[id]; if (lib.current === id) lib.current = null; store.set('oq-lib', lib); if (doc.id === id) { clearTimeout(saveTimer); saveTimer = 0; doc = blank('link'); show(); } ONE.backstage.show(ONE.backstage.current || 'home'); }

const title = $('#docTitle');
title.addEventListener('input', () => { doc.named = !!title.value.trim(); doc.title = title.value.trim(); dirty(); });
title.addEventListener('change', () => { if (!title.value.trim()) title.value = titleOf(); });
title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); });

/* ---------- File ---------- */
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { day:'numeric', month:'short', year:'numeric' });
function cards(q, max = 300){
  const list = Object.entries(lib.docs).filter(([, m]) => !q || (m.title || '').toLowerCase().includes(q.toLowerCase())).sort((a, b) => b[1].updated - a[1].updated).slice(0, max);
  if (!list.length) return el('p', { class:'home-empty', text:q ? 'No codes match that search.' : 'No codes yet. Start one above.' });
  const wrap = el('div', { class:'codes' });
  list.forEach(([id, m]) => wrap.append(el('div', { class:'codec' },
    el('button', { class:'open', title:m.title, onclick:() => openSaved(id) }, el('span', { class:'pv', style:m.thumb ? { backgroundImage:`url("${m.thumb}")` } : null, html:m.thumb ? '' : icon('qr_code_2') }), el('b', { text:m.title }), el('small', { text:`${(QR.TYPES[m.type] || QR.TYPES.text).name} · ${fmtDate(m.updated)}` })),
    el('button', { class:'icon-btn x', title:'Delete', 'aria-label':'Delete ' + m.title, html:icon('delete'), onclick:() => ONE.modal({ title:`Delete “${m.title}”?`, body:'It will be removed from this browser. Codes you already printed or shared keep working.', actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:() => remove(id) }] }) }))));
  return wrap;
}
const typeCards = () => el('div', { class:'typecards' }, ...Object.entries(QR.TYPES).map(([k, t]) => el('button', { html:`${icon(t.icon)}<span>${esc(t.name)}</span>`, onclick:() => newCode(k) })));
ONE.backstage([
  { id:'home', label:'Home', icon:'home', render:b => {
    const search = el('input', { placeholder:'Search your codes', 'aria-label':'Search your codes' }), holder = el('div');
    b.append(el('div', { class:'home-hero' }, el('h1', { text:'Make a QR code' }), el('label', { class:'home-search', html:icon('search') }, search)), typeCards(), el('h3', { text:'Your codes' }), holder);
    const draw = () => { holder.innerHTML = ''; holder.append(cards(search.value)); }; search.oninput = draw; draw(); } },
  { id:'open', label:'Open', icon:'folder_open', render:b => b.append(el('h1', { text:'Open' }),
    el('div', { class:'bs-row' }, el('button', { class:'btn filled', html:`${icon('upload_file')}Open a .oneqr file…`, onclick:() => $('#openInput').click() }), el('button', { class:'btn tonal', html:`${icon('qr_code_scanner')}Read a code from a picture…`, onclick:() => { ONE.backstage.close(); $('#scanInput').click(); } })),
    el('p', { class:'bs-note', text:'You can also paste or drop a picture of a code onto the page.' }), el('h3', { text:'Recent' }), cards('', 12)) },
  { id:'info', label:'Info', icon:'info', render:b => {
    const t = text(); let size = ''; try { if (t && window.qrcode) { const m = QR.matrix(t, effective().ec); size = `${m.n} × ${m.n} squares`; } } catch {}
    b.append(el('h1', { text:'Info' }), el('div', { class:'info', html:`<span>Name</span><span>${esc(titleOf())}</span><span>Holds</span><span>${esc(QR.TYPES[doc.type].name)}</span><span>Characters</span><span>${[...t].length}</span><span>Grid</span><span>${size || '—'}</span><span>Created</span><span>${fmtDate(doc.created)}</span>` }),
      el('p', { class:'bs-note', text:'The code holds the information itself, so it works without oneQR or any website and never expires. Anyone who scans it can read everything in it, including a Wi-Fi password.' })); } },
  { id:'export', label:'Export', icon:'ios_share', render:b => {
    const row = ([t, d, ic, fn]) => el('div', { class:'list-item' }, el('span', { class:'ms', text:ic }), el('span', { class:'grow', html:`<b>${t}</b><small>${d}</small>` }), el('button', { class:'btn filled', text:'Save', onclick:() => { ONE.backstage.close(); fn(); } }));
    b.append(el('h1', { text:'Export' }), el('div', { class:'list' }, ...[['Picture (.png)', 'For documents, slides and posts.', 'image', A.png], ['Vector (.svg)', 'Stays sharp at any print size.', 'shapes', A.svg], ['oneQR code (.oneqr)', 'To edit again here or on another device.', 'data_object', A.exportFile]].map(row))); } },
  '-',
  { id:'close', label:'Close', icon:'close', render:() => { if (saveTimer) save(); ONE.backstage.show('home'); } }
]);

/* ---------- buttons and keys ---------- */
const ACT = { new:() => ONE.backstage.show('home'), scan:() => $('#scanInput').click(), logo:() => $('#logoInput').click(), logoRemove:() => setStyle({ logo:'' }), png:A.png, svg:A.svg, copy:A.copy, copyText:A.copyText, print:A.print, apps:b => ONE.appSwitcher(b), seed:b => ONE.seedMenu(b) };
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.closest('.pop') || b.disabled) return; const fn = ACT[b.dataset.act]; if (fn) fn(b); });
addEventListener('keydown', e => {
  if (ONE.topModal()) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); save(); ONE.toast(lib.docs[doc.id] ? 'Saved.' : 'Nothing to save yet.'); }
  else if (mod && k === 'p') { e.preventDefault(); A.print(); }
  else if (mod && e.altKey && k === 'n') { e.preventDefault(); newCode(doc.type); }
});

/* ---------- boot ---------- */
const pendId = ONE.pendingOpen(), pend = pendId && normalize(store.get('oq-doc-' + pendId));
const last = !pend && lib.current && normalize(store.get('oq-doc-' + lib.current));
doc = pend || last || blank('link');
show();
library().catch(() => {});
ONE.onOpenRequest = openSaved;
ONE.onNewRequest = k => newCode(QR.TYPES[k] ? k : 'link');
