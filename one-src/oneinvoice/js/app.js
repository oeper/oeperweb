/* oneInvoice: ribbon, the details form, the live paper preview, File (home, clients, business, export) */
'use strict';
ONE.boot('ov', 'invoice');
const { el, esc, icon, store, clamp } = ONE;
const V = window.OV;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const appEl = $('#app'), editor = $('#editor'), paper = $('#paper'), desk = $('#desk'), paperbox = $('#paperbox');

let doc, isNew = false, saveTimer = 0, zoom = 0, lastStatus = '';
const undoStack = [], redoStack = [];
let snapshot = '';

/* ---------- saving, undo ---------- */
const saveState = $('#saveState');
const worthSaving = () => !!V.lib.docs[doc.id] || !!doc.client.name.trim() || doc.items.some(i => i.d.trim() || V.snum(i.p));
function save(quiet = true){
  clearTimeout(saveTimer); saveTimer = 0;
  if (!worthSaving()) { saveState.classList.remove('busy'); if (!quiet) ONE.toast('Add a client or an item first.'); return false; }
  const ok = V.save(doc);
  if (ok && isNew) { V.takeNumber(doc); isNew = false; }
  if (ok) ONE.versions.snap('ov', doc.id, JSON.stringify(doc));
  saveState.classList.remove('busy'); saveState.textContent = ok ? 'Saved' : 'Not saved';
  if (!ok) ONE.toast('This browser’s storage is full. Remove some photos or delete old documents.');
  else if (!quiet) ONE.toast('Saved.');
  return ok;
}
function queueSave(){
  if (!worthSaving()) return;
  saveState.classList.add('busy'); saveState.textContent = 'Saving';
  clearTimeout(saveTimer); saveTimer = setTimeout(() => { V.rememberClient(doc.client); save(); }, 900);
}
let undoTimer = 0;
function commitUndo(){
  clearTimeout(undoTimer); undoTimer = 0;
  const now = JSON.stringify(doc); if (now === snapshot) return;
  undoStack.push(snapshot); if (undoStack.length > 80) undoStack.shift(); redoStack.length = 0; snapshot = now;
}
/* every edit goes through here */
function changed(opt = {}){
  if (opt.now) commitUndo(); else { clearTimeout(undoTimer); undoTimer = setTimeout(commitUndo, 450); }
  paint(); queueSave(); ONE.ribbon.refresh();
}
function step(from, to){
  commitUndo(); if (!from.length) return ONE.toast('Nothing to ' + (from === undoStack ? 'undo' : 'redo') + '.');
  to.push(snapshot); snapshot = from.pop(); doc = JSON.parse(snapshot); buildForm(); paint(); queueSave(); ONE.ribbon.refresh();
}
const undo = () => step(undoStack, redoStack), redo = () => step(redoStack, undoStack);

/* ---------- pictures ---------- */
function shrink(file, max, jpeg){
  return new Promise(async ok => {
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const g = c.getContext('2d');
      let out = '';
      if (!jpeg) { g.drawImage(bmp, 0, 0, c.width, c.height); out = c.toDataURL('image/png'); if (out.length > 600000) out = ''; }
      if (!out) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); out = c.toDataURL('image/jpeg', .82); }
      ok(out);
    } catch { ok(''); }
  });
}
function pickImages(max, jpeg, multi, cb){
  const inp = $('#imgInput'); inp.multiple = multi; inp.value = '';
  inp.onchange = async () => {
    const out = [];
    for (const f of [...inp.files]) { const u = await shrink(f, max, jpeg); if (u) out.push(u); }
    if (!out.length) return ONE.toast('That picture couldn’t be opened.');
    cb(out);
  };
  inp.click();
}

/* ---------- the details form ---------- */
const field = (label, input, cls = '') => el('label', { class:'field ' + cls }, el('span', { class:'field-label', text:label }), input);
const input = (value, on, props = {}) => { const i = el('input', Object.assign({ class:'tf', autocomplete:'off' }, props)); i.value = value ?? ''; i.addEventListener('input', () => on(i.value)); return i; };
const area = (value, on, rows = 3) => { const t = el('textarea', { class:'tf', rows }); t.value = value ?? ''; t.addEventListener('input', () => on(t.value)); return t; };
const select = (opts, value, on, props = {}) => { const s = ONE.select(opts, value, props); s.addEventListener('change', () => on(s.value)); return s; };
const card = (title, ...kids) => el('div', { class:'card' }, title ? el('h3', { text:title }) : null, ...kids);
const chipBtn = (ic, label, on, cls = 'tonal') => el('button', { class:'btn ' + cls, type:'button', html:icon(ic) + esc(label), onclick:on });
function thumbs(list, onRemove){
  return el('div', { class:'thumbs' }, ...list.map((u, k) => el('span', { class:'thumb' }, el('img', { src:u, alt:'' }), el('button', { class:'rm', type:'button', 'aria-label':'Remove picture', html:icon('close'), onclick:() => onRemove(k) }))));
}
let itemsBox, totalsBox, lhBox, clientPick;
function buildForm(){
  const y = editor.scrollTop;
  editor.innerHTML = '';
  const q = doc.type === 'quote';
  const status = el('div', { class:'statusrow', role:'radiogroup', 'aria-label':'Status' }, ...V.STATUS[doc.type].map(s => el('button', { class:'schip s-' + s + (doc.status === s ? ' on' : ''), type:'button', role:'radio', 'aria-checked':String(doc.status === s), text:s, onclick:() => setStatus(s) })));
  const head = card(null,
    el('div', { class:'kind' }, el('span', { class:'kindico', html:icon(q ? 'request_quote' : 'receipt_long') }), el('h2', { text:q ? 'Quotation' : 'Invoice' })),
    status,
    el('div', { class:'two' },
      field('Date', input(doc.date, v => { doc.date = v; changed(); }, { type:'date' })),
      field(q ? 'Valid until' : 'Due date', input(doc.due, v => { doc.due = v; changed(); }, { type:'date' }))));
  clientPick = el('select', { class:'tf', 'aria-label':'Saved client' });
  fillClients();
  clientPick.addEventListener('change', () => { const c = V.clients.find(x => x.id === clientPick.value); if (!c) return; doc.client = { name:c.name, address:c.address || '', email:c.email || '', phone:c.phone || '' }; changed({ now:true }); buildForm(); });
  const cl = card('Client', V.clients.some(c => c.profile === V.activeId) ? clientPick : null,
    field('Name', input(doc.client.name, v => { doc.client.name = v; changed(); }, { placeholder:'Client name', id:'cName' })),
    field('Address', area(doc.client.address, v => { doc.client.address = v; changed(); }, 2)),
    el('div', { class:'two' },
      field('Email', input(doc.client.email, v => { doc.client.email = v; changed(); }, { type:'email' })),
      field('Phone', input(doc.client.phone, v => { doc.client.phone = v; changed(); }, { type:'tel' }))));
  itemsBox = el('div', { class:'items' });
  doc.items.forEach((it, i) => itemsBox.append(itemRow(it, i)));
  const items = card('Items', itemsBox, chipBtn('add', 'Add item', () => addItem()));
  totalsBox = el('div', { class:'totals' });
  const adj = card('Totals',
    el('div', { class:'two' },
      field('Discount', input(doc.discount, v => { doc.discount = v; changed(); }, { inputmode:'decimal', placeholder:'0' })),
      field('Discount type', select([['%', 'Percent (%)'], ['flat', 'Fixed amount']], doc.discType, v => { doc.discType = v; changed(); }))),
    el('div', { class:'two' },
      field((V.bizOf(doc).taxLabel || 'Tax') + ' rate (%)', input(doc.taxRate, v => { doc.taxRate = v; changed(); }, { inputmode:'decimal' })),
      field('Currency', input(doc.cur, v => { doc.cur = v.slice(0, 8); changed(); }))),
    totalsBox);
  lhBox = el('div');
  drawLetterhead();
  const extra = card('Notes and letterhead',
    field('Notes / terms', area(doc.notes, v => { doc.notes = v; changed(); }, 4)), lhBox);
  [head, cl, items, adj, extra].forEach((c, i) => { c.style.animationDelay = i * 45 + 'ms'; editor.append(c); });
  editor.scrollTop = y;
  const t = $('#docTitle'); if (document.activeElement !== t) t.value = doc.number;
}
function fillClients(){
  clientPick.innerHTML = '';
  clientPick.append(el('option', { value:'', text:'Choose a saved client…' }), ...V.clients.filter(c => c.profile === V.activeId).sort((a, b) => a.name.localeCompare(b.name)).map(c => el('option', { value:c.id, text:c.name })));
}
function drawLetterhead(){
  const own = Array.isArray(doc.head), list = own ? doc.head : V.bizOf(doc).letterhead;
  lhBox.innerHTML = '';
  lhBox.append(el('span', { class:'field-label', text:own ? 'Letterhead for this document' : list.length ? 'Letterhead (from your business profile)' : 'Letterhead' }),
    thumbs(list, k => { const b = list.slice(); b.splice(k, 1); doc.head = b; changed({ now:true }); drawLetterhead(); }),
    el('div', { class:'bs-row' }, chipBtn('add_photo_alternate', 'Add banner', addLetterhead, 'outlined'), own ? chipBtn('undo', 'Use default', () => { delete doc.head; changed({ now:true }); drawLetterhead(); }, 'text') : null));
}
const addLetterhead = () => pickImages(1400, false, true, a => { doc.head = (Array.isArray(doc.head) ? doc.head : V.bizOf(doc).letterhead).concat(a); changed({ now:true }); drawLetterhead(); });
function itemRow(it, i){
  const total = el('b', { class:'lt', text:V.money(V.line(it), doc.cur) });
  const upd = () => { total.textContent = V.money(V.line(it), doc.cur); changed(); };
  const row = el('div', { class:'item' },
    el('div', { class:'irow' },
      input(it.d, v => { it.d = v; upd(); }, { placeholder:'Description', 'aria-label':'Description', 'data-d':'1' }),
      el('button', { class:'icon-btn', type:'button', title:'Move up', 'aria-label':'Move up', html:icon('keyboard_arrow_up'), disabled:i === 0, onclick:() => move(it, -1) }),
      el('button', { class:'icon-btn', type:'button', title:'Add photos', 'aria-label':'Add photos', html:icon('add_a_photo'), onclick:() => itemPhotos(it) }),
      el('button', { class:'icon-btn', type:'button', title:'Remove', 'aria-label':'Remove item', html:icon('delete'), onclick:() => removeItem(it, row) })),
    el('div', { class:'nrow' },
      field('Qty', input(it.q, v => { it.q = v; upd(); }, { inputmode:'decimal' })),
      field('Price', input(it.p, v => { it.p = v; upd(); }, { inputmode:'decimal', placeholder:'0.00' })),
      total),
    it.imgs && it.imgs.length ? thumbs(it.imgs, k => { it.imgs.splice(k, 1); changed({ now:true }); buildForm(); }) : null);
  return row;
}
function addItem(data){
  doc.items.push(Object.assign({ d:'', q:'1', p:'' }, data));
  const row = itemRow(doc.items[doc.items.length - 1], doc.items.length - 1);
  if (itemsBox) { row.classList.add('new'); itemsBox.append(row); }
  changed({ now:true });
  if (!data) { row.querySelector('[data-d]').focus(); row.scrollIntoView({ block:'nearest', behavior:ONE.reduced ? 'auto' : 'smooth' }); }
}
function removeItem(it, row){
  const go = () => { const i = doc.items.indexOf(it); if (i < 0) return; if (doc.items.length === 1) doc.items = [{ d:'', q:'1', p:'' }]; else doc.items.splice(i, 1); changed({ now:true }); buildForm(); };
  if (ONE.reduced) return go();
  row.style.height = row.offsetHeight + 'px'; void row.offsetHeight; row.classList.add('gone'); setTimeout(go, 260);
}
function move(it, by){ const i = doc.items.indexOf(it), j = clamp(i + by, 0, doc.items.length - 1); if (i === j) return; doc.items.splice(i, 1); doc.items.splice(j, 0, it); changed({ now:true }); buildForm(); }
const itemPhotos = it => pickImages(640, true, true, a => { it.imgs = (it.imgs || []).concat(a); changed({ now:true }); buildForm(); });
function setStatus(s){
  if (doc.status === s) return; doc.status = s; changed({ now:true }); buildForm();
}

/* ---------- the paper ---------- */
function paperHtml(d){
  const b = V.bizOf(d), t = V.calc(d), q = d.type === 'quote', c = d.cur, date = s => esc(V.showDate(s, b.dateFormat));
  const lh = Array.isArray(d.head) ? d.head : b.letterhead || [];
  const lines = a => a.filter(Boolean).map(esc).join('\n');
  const title = q ? 'QUOTATION' : 'INVOICE';
  const who = `<div class="biz">${b.logo ? `<img class="logo" src="${esc(b.logo)}" alt="">` : ''}<b>${esc(b.name || 'Your business')}</b>\n${lines([b.address, b.phone, b.email, b.taxId])}</div>`;
  const meta = `<div class="meta"><h1>${title}</h1><div><b>${esc(d.number)}</b></div><div>Date: ${date(d.date)}</div>${d.due ? `<div>${q ? 'Valid until' : 'Due'}: ${date(d.due)}</div>` : ''}</div>`;
  const rows = d.items.map(it => `<tr><td>${esc(it.d) || '&nbsp;'}${it.imgs && it.imgs.length ? `<div class="tis">${it.imgs.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>` : ''}</td><td class="n">${esc(V.qty(it.q))}</td><td class="n">${esc(V.money(V.cents(V.snum(it.p)), c))}</td><td class="n">${esc(V.money(V.line(it), c))}</td></tr>`).join('');
  const sum = (l, v, cls = '') => `<div class="${cls}"><span>${l}</span><span>${esc(v)}</span></div>`;
  return (lh.length ? `<div class="lhs">${lh.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>` : '') +
    `<div class="hd">${who}${meta}</div>` +
    `<div class="to"><small>${q ? 'Prepared for' : 'Bill to'}</small><b>${esc(d.client.name) || '—'}</b>\n${lines([d.client.address, d.client.email, d.client.phone])}</div>` +
    `<table><thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Price</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>` +
    (d.status === 'Paid' ? '<div class="stampbox"><div class="stamp">PAID</div></div>' : d.status === 'Accepted' ? '<div class="stampbox"><div class="stamp">ACCEPTED</div></div>' : '') +
    `<div class="sum">${sum('Subtotal', V.money(t.sub, c))}${t.disc ? sum('Discount', '-' + V.money(t.disc, c)) : ''}${t.rate ? sum(esc(b.taxLabel || 'Tax') + ` (${t.rate}%)`, V.money(t.tax, c)) : ''}${sum('Total', V.money(t.total, c), 'g')}</div>` +
    (d.notes ? `<div class="nt"><b>Notes</b><p>${esc(d.notes)}</p></div>` : '') +
    (!q && b.payInfo ? `<div class="nt"><b>Payment details</b><p>${esc(b.payInfo)}</p></div>` : '') +
    (b.signature ? `<div class="sig"><img src="${esc(b.signature)}" alt=""><div>Authorised signature</div></div>` : '') ;
}
/* totals count up or down to the new value instead of jumping */
const shown = new WeakMap();
function countTo(node, cents, fmt){
  const from = shown.get(node) ?? cents; shown.set(node, cents);
  if (from === cents || ONE.reduced) { node.textContent = fmt(cents); return; }
  const t0 = performance.now(), dur = 420;
  const tick = now => { if (shown.get(node) !== cents) return; const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); node.textContent = fmt(Math.round(from + (cents - from) * e)); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
const totalNode = $('#stTotal');
function paint(){
  paper.className = 'paper st-' + doc.look.style;
  paper.style.setProperty('--ink', doc.look.accent);
  const wasStamp = !!paper.querySelector('.stamp');
  paper.innerHTML = paperHtml(doc);
  const stamp = paper.querySelector('.stamp');
  if (stamp && !wasStamp && lastStatus && lastStatus !== doc.status) stamp.classList.add('slam');
  lastStatus = doc.status;
  const t = V.calc(doc), c = doc.cur;
  if (totalsBox) {
    if (!totalsBox.firstChild) totalsBox.innerHTML = '<div><span>Subtotal</span><span data-k="sub"></span></div><div data-row="disc"><span>Discount</span><span data-k="disc"></span></div><div data-row="tax"><span data-k="taxl"></span><span data-k="tax"></span></div><div class="g"><span>Total</span><b data-k="total"></b></div>';
    const n = k => totalsBox.querySelector(`[data-k="${k}"]`);
    countTo(n('sub'), t.sub, v => V.money(v, c)); countTo(n('disc'), t.disc, v => '-' + V.money(v, c)); countTo(n('tax'), t.tax, v => V.money(v, c)); countTo(n('total'), t.total, v => V.money(v, c));
    n('taxl').textContent = `${V.bizOf(doc).taxLabel || 'Tax'} (${t.rate}%)`;
    totalsBox.querySelector('[data-row="disc"]').hidden = !t.disc; totalsBox.querySelector('[data-row="tax"]').hidden = !t.rate;
  }
  countTo(totalNode, t.total, v => 'Total ' + V.money(v, c));
  const st = V.effStatus(doc), chip = $('#stStatus'); chip.textContent = st; chip.className = 'sb schip s-' + st + ' on';
  $('#stItems').textContent = `${doc.items.length} item${doc.items.length === 1 ? '' : 's'}`;
  fit();
}
function fit(){
  const avail = desk.clientWidth - 48; if (avail <= 0) return;
  const k = zoom || Math.min(1.15, avail / 794);
  paper.style.transform = `scale(${k})`;
  paperbox.style.width = 794 * k + 'px'; paperbox.style.height = paper.offsetHeight * k + 'px';
  $('#zoomPct').textContent = zoom ? Math.round(zoom * 100) + '%' : 'Fit';
}
new ResizeObserver(() => fit()).observe(desk);
const setZoom = z => { zoom = z ? clamp(z, .3, 2) : 0; fit(); };

/* ---------- documents ---------- */
function show(d, fresh = false){
  if (saveTimer) save();
  doc = d; isNew = fresh; undoStack.length = 0; redoStack.length = 0; snapshot = JSON.stringify(doc); lastStatus = doc.status;
  if (!fresh) { V.lib.current = doc.id; store.set('ov-lib', V.lib); }
  totalsBox = null; editor.scrollTop = 0;
  ONE.backstage.close(); buildForm(); paint(); ONE.ribbon.refresh();
  saveState.textContent = fresh ? 'New' : 'Saved'; saveState.classList.remove('busy');
  paper.classList.remove('turn'); void paper.offsetWidth; paper.classList.add('turn');
}
function openSaved(id){ const d = V.load(id); if (!d) return ONE.toast('That document couldn’t be opened.'); show(d); }
function newDoc(type = 'invoice', patch){
  if (saveTimer) save();
  const d = Object.assign(V.newDoc(type), patch); show(d, true);
  if (!patch) setTimeout(() => { const n = $('#cName'); if (n && !matchMedia('(max-width:900px)').matches) n.focus(); }, 300);
}
const TEMPLATES = [
  ['upload_file', 'From a document', 'Read a PDF, photo or file', () => window.OVREAD.pick()],
  ['receipt_long', 'Invoice', 'Bill for work or goods', () => newDoc('invoice')],
  ['request_quote', 'Quotation', 'Send a price before the work', () => newDoc('quote')],
  ['construction', 'Service invoice', 'Labour by the hour plus materials', () => newDoc('invoice', { items:[{ d:'Labour (hours)', q:'4', p:'' }, { d:'Materials', q:'1', p:'' }, { d:'Call-out fee', q:'1', p:'' }] })],
  ['shopping_bag', 'Product sale', 'Several goods with quantities', () => newDoc('invoice', { items:[{ d:'Product', q:'10', p:'' }, { d:'Delivery', q:'1', p:'' }] })],
  ['savings', 'Deposit request', 'Ask for part of the total up front', () => newDoc('invoice', { items:[{ d:'Deposit (50%)', q:'1', p:'' }], notes:'The balance is due on completion.' })],
  ['event_repeat', 'Monthly retainer', 'The same fee every month', () => newDoc('invoice', { items:[{ d:`Retainer for ${new Date().toLocaleDateString(undefined, { month:'long', year:'numeric' })}`, q:'1', p:'' }] })],
];
function duplicate(){
  const d = JSON.parse(JSON.stringify(doc));
  Object.assign(d, { id:ONE.uid(), number:V.nextNumber(d.type), date:V.today(), status:'Draft', created:Date.now() }); d.due = V.dueFor(d.type, d.date);
  show(d, true); changed({ now:true }); ONE.toast('Duplicated as ' + d.number + '.');
}
function toInvoice(){
  if (doc.type !== 'quote') return ONE.toast('Open a quotation to convert it.');
  doc.status = 'Accepted'; save(); const from = doc;
  const d = JSON.parse(JSON.stringify(from));
  Object.assign(d, { id:ONE.uid(), type:'invoice', number:V.nextNumber('invoice'), date:V.today(), status:'Draft', created:Date.now() }); d.due = V.dueFor('invoice', d.date);
  d.notes = ((d.notes ? d.notes + '\n\n' : '') + 'Based on quotation ' + from.number).trim();
  show(d, true); changed({ now:true }); save(); ONE.toast(`Invoice ${d.number} made from ${from.number}.`);
}
function askDelete(id = doc.id){
  const m = V.lib.docs[id];
  if (!m) return ONE.toast('This one isn’t saved yet.');
  ONE.modal({ title:`Delete ${m.number}?`, icon:'delete', body:'It will be removed from this browser.', actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:() => {
    V.remove(id);
    if (doc.id === id) { clearTimeout(saveTimer); saveTimer = 0; show(V.newDoc(doc.type), true); ONE.backstage.show('home'); } else ONE.backstage.show(ONE.backstage.current || 'home');
    ONE.toast('Deleted.');
  } }] });
}

/* ---------- share and export ---------- */
function shareText(d){
  const t = V.calc(d), c = d.cur, q = d.type === 'quote', b = V.bizOf(d);
  const L = [`${q ? 'QUOTATION' : 'INVOICE'} ${d.number}`, b.name || '', 'To: ' + d.client.name, 'Date: ' + V.showDate(d.date, b.dateFormat)];
  if (d.due) L.push((q ? 'Valid until: ' : 'Due: ') + V.showDate(d.due, b.dateFormat));
  L.push('', ...d.items.map(it => `- ${it.d}: ${V.qty(it.q)} x ${V.money(V.cents(V.snum(it.p)), c)} = ${V.money(V.line(it), c)}`), '', 'Subtotal: ' + V.money(t.sub, c));
  if (t.disc) L.push('Discount: -' + V.money(t.disc, c));
  if (t.tax) L.push(`${b.taxLabel || 'Tax'}: ${V.money(t.tax, c)}`);
  L.push('TOTAL: ' + V.money(t.total, c));
  if (!q && b.payInfo) L.push('', 'Payment details:', b.payInfo);
  if (d.notes) L.push('', d.notes);
  return L.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}
async function share(){
  const text = shareText(doc);
  if (navigator.share) { try { await navigator.share({ title:doc.number, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  ONE.copyText(text, 'Copied as text.');
}
const safeName = s => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'document';
function printDoc(){ if (saveTimer) save(); const t = document.title; document.title = safeName(doc.number + ' ' + doc.client.name); ONE.backstage.close(); setTimeout(() => { window.print(); document.title = t; }, 250); }
const exportFile = () => ONE.download(safeName(doc.number + ' ' + doc.client.name) + '.oneinvoice', JSON.stringify(doc), 'application/json');
function exportCsv(){
  const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = '\'' + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const rows = [['Number', 'Type', 'Status', 'Client', 'Date', 'Due', 'Currency', 'Total']];
  Object.values(V.lib.docs).sort((a, b) => a.date < b.date ? -1 : 1).forEach(m => rows.push([m.number, m.type, V.effStatus(m), m.client, m.date, m.due, m.cur, (m.total / 100).toFixed(2)]));
  ONE.download('oneInvoice-' + V.today() + '.csv', '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
}
const exportBackup = () => ONE.download('oneInvoice-backup-' + V.today() + '.json', JSON.stringify(V.backup()), 'application/json');

/* ---------- opening files ---------- */
function importText(text, name){
  let o; try { o = JSON.parse(text); } catch { return ONE.toast(`${name} isn’t an invoice file.`); }
  if (o && Array.isArray(o.docs)) { const n = V.importBackup(o); buildForm(); paint(); ONE.backstage.show('home'); return ONE.toast(`Imported ${n} document${n === 1 ? '' : 's'}.`); }
  const d = V.normalize(o); if (!d) return ONE.toast(`${name} isn’t an invoice file.`);
  if (V.lib.docs[d.id]) d.id = ONE.uid();
  show(d, true); changed({ now:true }); save(); ONE.toast(`Opened ${d.number}.`);
}
$('#openInput').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) importText(await f.text(), f.name); });
$('#work').addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
$('#work').addEventListener('drop', async e => { const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); if (/^image\//.test(f.type)) { const u = await shrink(f, 1400, false); if (u) { doc.head = (Array.isArray(doc.head) ? doc.head : V.bizOf(doc).letterhead).concat(u); changed({ now:true }); drawLetterhead(); } } else /\.(oneinvoice|json)$/i.test(f.name) ? importText(await f.text(), f.name) : window.OVREAD.choose(f); });

/* ---------- File: home ---------- */
let homeFilter = 'all';
function docList(q, holder){
  holder.innerHTML = '';
  const list = Object.entries(V.lib.docs).filter(([, m]) => {
    if (homeFilter === 'overdue' && V.effStatus(m) !== 'Overdue') return false;
    if ((homeFilter === 'invoice' || homeFilter === 'quote') && m.type !== homeFilter) return false;
    return !q || (m.number + ' ' + m.client).toLowerCase().includes(q.toLowerCase());
  }).sort((a, b) => a[1].date < b[1].date ? 1 : a[1].date > b[1].date ? -1 : b[1].created - a[1].created);
  if (!list.length) return holder.append(el('p', { class:'home-empty', text:Object.keys(V.lib.docs).length ? 'Nothing matches.' : 'No invoices yet. Start one above.' }));
  const box = el('div', { class:'list inv-list' });
  list.forEach(([id, m], i) => {
    const st = V.effStatus(m);
    box.append(el('div', { class:'list-item inv', style:{ animationDelay:Math.min(i, 16) * 28 + 'ms' } },
      el('button', { class:'open', onclick:() => openSaved(id) },
        el('span', { class:'kindico', html:icon(m.type === 'quote' ? 'request_quote' : 'receipt_long') }),
        el('span', { class:'grow', html:`<b>${esc(m.client || 'No client')}</b><small>${esc(m.number)} · ${esc(V.showDate(m.date, V.profile().dateFormat))}</small>` }),
        el('span', { class:'amt', html:`<b>${esc(V.money(m.total, m.cur))}</b><span class="schip s-${esc(st)} on">${esc(st)}</span>` })),
      el('button', { class:'icon-btn', title:'Delete', 'aria-label':'Delete ' + m.number, html:icon('delete'), onclick:() => askDelete(id) })));
  });
  holder.append(box);
}
function home(b){
  const s = V.stats(Object.values(V.lib.docs)), cur = V.profile().currency;
  const stat = (label, value, money, cls) => { const n = el('b'); shown.set(n, 0); setTimeout(() => countTo(n, value, v => money ? V.money(v, cur) : String(v)), 60); return el('div', { class:'stat ' + cls }, el('small', { text:label }), n); };
  const search = el('input', { placeholder:'Search number or client', 'aria-label':'Search invoices' }), holder = el('div');
  const chips = el('div', { class:'home-tabs' });
  const drawChips = () => { chips.innerHTML = ''; [['all', 'All'], ['invoice', 'Invoices'], ['quote', 'Quotes'], ['overdue', 'Overdue']].forEach(([k, l]) => chips.append(el('button', { class:'fchip' + (homeFilter === k ? ' on' : ''), text:l, onclick:() => { homeFilter = k; drawChips(); docList(search.value, holder); } }))); };
  b.append(el('div', { class:'home-hero' }, el('h1', { text:'oneInvoice' }), el('label', { class:'home-search', html:icon('search') }, search)),
    el('div', { class:'stats' }, stat('Outstanding', s.out, true, 'out'), stat('Overdue', s.over, true, 'over'), stat('Paid', s.paid, true, 'paid'), stat('Open quotes', s.quotes, false, 'quo')),
    el('div', { class:'tmpls' }, ...TEMPLATES.map(([ic, name, desc, on], i) => el('button', { class:'tmpl', style:{ animationDelay:i * 40 + 'ms' }, onclick:on }, el('span', { class:'ms', text:ic }), el('b', { text:name }), el('small', { text:desc })))),
    el('h3', { text:'Your documents' }), chips, holder);
  search.oninput = () => docList(search.value, holder);
  drawChips(); docList('', holder);
}

/* ---------- File: clients ---------- */
function clientDialog(c, done){
  const o = c ? Object.assign({}, c) : { name:'', address:'', email:'', phone:'' };
  const n = ONE.input({ value:o.name }), a = el('textarea', { class:'tf', rows:2 }), e = ONE.input({ value:o.email, type:'email' }), p = ONE.input({ value:o.phone, type:'tel' }); a.value = o.address || '';
  ONE.modal({ title:c ? 'Edit client' : 'New client', icon:'person', body:el('div', { class:'dlg-col' }, ONE.field('Name', n), ONE.field('Address', a), ONE.field('Email', e), ONE.field('Phone', p)), actions:[{ label:'Cancel' }, { label:'Save', kind:'filled', on:() => {
    if (!n.value.trim()) { ONE.toast('Enter a name'); return false; }
    const next = { name:n.value.trim(), address:a.value, email:e.value.trim(), phone:p.value.trim() };
    if (c) Object.assign(c, next); else V.clients.push(Object.assign({ id:ONE.uid(), profile:V.activeId }, next));
    V.saveClients(); done(); buildForm();
  } }] });
}
function clientsPage(b){
  const holder = el('div');
  const draw = () => {
    holder.innerHTML = '';
    const list = V.clients.filter(c => c.profile === V.activeId).sort((x, y) => x.name.localeCompare(y.name));
    if (!list.length) return holder.append(el('p', { class:'home-empty', text:'No clients yet. They are added when you save a document.' }));
    holder.append(el('div', { class:'list' }, ...list.map((c, i) => {
      const mine = Object.values(V.lib.docs).filter(m => (m.client || '').trim().toLowerCase() === c.name.trim().toLowerCase());
      return el('div', { class:'list-item inv', style:{ animationDelay:Math.min(i, 16) * 25 + 'ms' } },
        el('span', { class:'avatar', text:c.name.trim().slice(0, 1).toUpperCase() }),
        el('span', { class:'grow', html:`<b>${esc(c.name)}</b><small>${esc(c.email || c.phone || c.address || 'No contact details')} · ${mine.length} document${mine.length === 1 ? '' : 's'}</small>` }),
        el('button', { class:'btn tonal', text:'Invoice', onclick:() => newDoc('invoice', { client:{ name:c.name, address:c.address || '', email:c.email || '', phone:c.phone || '' } }) }),
        el('button', { class:'icon-btn', title:'Edit', html:icon('edit'), onclick:() => clientDialog(c, draw) }),
        el('button', { class:'icon-btn', title:'Delete', html:icon('delete'), onclick:() => ONE.modal({ title:`Delete ${c.name}?`, body:'Existing documents keep their details.', actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:() => { V.clients = V.clients.filter(x => x !== c); V.saveClients(); draw(); } }] }) }));
    })));
  };
  b.append(el('h1', { text:'Clients' }), el('div', { class:'bs-row' }, chipBtn('person_add', 'Add client', () => clientDialog(null, draw), 'filled')), holder);
  draw();
}

/* ---------- File: business ---------- */
function businessPage(b){
  const p = V.profile();
  let t = 0;
  const apply = () => { V.saveProfiles(); clearTimeout(t); t = setTimeout(() => { buildForm(); paint(); if (!isNew) queueSave(); }, 250); };
  const f = (key, label, kind = 'text', cls = '') => {
    let c;
    if (kind === 'area') c = area(p[key], v => { p[key] = v; apply(); }, 3);
    else c = input(p[key], v => { p[key] = key === 'invNext' || key === 'quoNext' ? Math.max(1, parseInt(v, 10) || 1) : v; apply(); }, { inputmode:kind === 'num' ? 'decimal' : null });
    return field(label, c, cls);
  };
  const picture = (key, label) => {
    const box = el('div', { class:'picrow' });
    const draw = () => { box.innerHTML = ''; box.append(el('span', { class:'field-label', text:label }), p[key] ? thumbs([p[key]], () => { p[key] = ''; apply(); draw(); }) : el('span'), chipBtn('image', p[key] ? 'Change' : 'Choose', () => pickImages(600, false, false, a => { p[key] = a[0]; apply(); draw(); }), 'outlined')); };
    draw(); return box;
  };
  const lh = el('div');
  const drawLh = () => { lh.innerHTML = ''; lh.append(el('span', { class:'field-label', text:'Letterhead banners (top of every document)' }), thumbs(p.letterhead, k => { p.letterhead.splice(k, 1); apply(); drawLh(); }), chipBtn('add_photo_alternate', 'Add banner', () => pickImages(1400, false, true, a => { p.letterhead = p.letterhead.concat(a); apply(); drawLh(); }), 'outlined')); };
  drawLh();
  const sel = ONE.select(V.profiles.map(x => [x.id, V.profName(x)]), V.activeId, { 'aria-label':'Business profile' });
  sel.onchange = () => { V.activeId = sel.value; V.saveProfiles(); buildForm(); ONE.backstage.show('business'); ONE.toast('Using ' + V.profName(V.profile())); };
  const ex = el('small', { class:'bs-note', text:'Example: ' + V.showDate(V.today(), p.dateFormat) });
  const fmt = ONE.select(V.DATE_FORMATS.map(x => [x, V.showDate(V.today(), x)]), V.DATE_FORMATS.includes(p.dateFormat) ? p.dateFormat : V.DATE_FORMATS[0], { 'aria-label':'Date format' });
  fmt.onchange = () => { p.dateFormat = fmt.value; ex.textContent = 'Example: ' + V.showDate(V.today(), p.dateFormat); apply(); };
  b.append(el('h1', { text:'Your business' }),
    el('p', { class:'bs-note', text:'Each profile has its own details, numbering, pictures and clients. Changes are saved as you type.' }),
    el('div', { class:'bs-row' }, sel, chipBtn('add', 'New profile', () => { const n = V.newProfile(p); V.profiles.push(n); V.activeId = n.id; V.saveProfiles(); ONE.backstage.show('business'); }),
      V.profiles.length > 1 ? chipBtn('delete', 'Delete profile', () => ONE.modal({ title:`Delete the profile “${V.profName(p)}”?`, body:'Its documents stay, and keep the details printed on them.', actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:() => { V.profiles = V.profiles.filter(x => x !== p); V.clients = V.clients.filter(c => c.profile !== p.id); V.activeId = V.profiles[0].id; V.saveProfiles(); V.saveClients(); buildForm(); paint(); ONE.backstage.show('business'); } }] }), 'text') : null),
    el('div', { class:'bizgrid' },
      card('Details', f('name', 'Business name'), f('address', 'Address', 'area'), el('div', { class:'two' }, f('phone', 'Phone'), f('email', 'Email')), f('taxId', 'Tax / registration number')),
      card('Pictures', picture('logo', 'Logo'), picture('signature', 'Signature or stamp'), lh),
      card('Money', el('div', { class:'two' }, f('currency', 'Currency symbol'), f('taxLabel', 'Tax name')), el('div', { class:'two' }, f('taxRate', 'Default tax rate (%)', 'num'), f('dueDays', 'Days until due', 'num')), f('quoteDays', 'Days a quote stays valid', 'num')),
      card('Numbering and dates', el('div', { class:'two' }, f('invPrefix', 'Invoice prefix'), f('invNext', 'Next invoice no.', 'num')), el('div', { class:'two' }, f('quoPrefix', 'Quote prefix'), f('quoNext', 'Next quote no.', 'num')), field('Date format', fmt), ex),
      card('Defaults', f('terms', 'Notes / terms on new documents', 'area'), f('payInfo', 'Payment details (shown on invoices)', 'area'))));
}

ONE.backstage([
  { id:'home', label:'Home', icon:'home', render:home },
  { id:'clients', label:'Clients', icon:'group', render:clientsPage },
  { id:'business', label:'Business', icon:'storefront', render:businessPage },
  '-',
  { id:'open', label:'Open', icon:'folder_open', render:b => b.append(el('h1', { text:'Open' }),
    el('div', { class:'bs-row' }, chipBtn('upload_file', 'Open a .oneinvoice file or a backup…', () => $('#openInput').click(), 'filled'), chipBtn('document_scanner', 'Import from a document…', () => window.OVREAD.pick())),
    el('p', { class:'bs-note', text:'A PDF, a photo, Word, Excel, CSV or text becomes a draft you can check, read on this device or by epic AI. You can also drop the file onto the page.' }),
    el('p', { class:'bs-note', text:'Backups from the Quick Invoice and oneInvoice Android apps open here too: profiles, clients and every document come in.' })) },
  { id:'info', label:'Info', icon:'info', render:b => { const t = V.calc(doc); b.append(el('h1', { text:'Info' }), el('div', { class:'info', html:`<span>Number</span><span>${esc(doc.number)}</span><span>Status</span><span>${esc(V.effStatus(doc))}</span><span>Client</span><span>${esc(doc.client.name || '—')}</span><span>Items</span><span>${doc.items.length}</span><span>Total</span><span>${esc(V.money(t.total, doc.cur))}</span><span>Profile</span><span>${esc(V.profName(V.bizOf(doc).id ? V.bizOf(doc) : V.profile()))}</span><span>Created</span><span>${esc(new Date(doc.created).toLocaleString())}</span>` }),
    el('h3', { text:'Version history' }), el('div', { class:'bs-row' }, chipBtn('history', 'Show earlier versions', () => versionHistory()))); } },
  { id:'export', label:'Export', icon:'ios_share', render:b => {
    const row = ([t, d, ic, fn]) => el('div', { class:'list-item' }, el('span', { class:'ms', text:ic }), el('span', { class:'grow', html:`<b>${t}</b><small>${d}</small>` }), el('button', { class:'btn filled', text:'Go', onclick:fn }));
    b.append(el('h1', { text:'Export' }), el('div', { class:'list' }, ...[
      ['PDF', 'Choose “Save as PDF” in the print dialog.', 'picture_as_pdf', printDoc], ['Share as text', 'For a message or an email.', 'share', () => { ONE.backstage.close(); share(); }],
      ['oneInvoice file (.oneinvoice)', 'This document, to open again anywhere.', 'data_object', exportFile], ['Spreadsheet (.csv)', 'Every invoice and quote with its total.', 'table_view', exportCsv],
      ['Full backup (.json)', 'Profiles, clients and all documents. The Android app can import it.', 'backup', exportBackup]].map(row))); } },
  '-',
  { id:'close', label:'Close', icon:'close', render:() => { if (saveTimer) save(); ONE.backstage.show('home'); } }
]);
const versionHistory = () => ONE.versions.panel('ov', doc.id, () => JSON.stringify(doc), obj => { const d = V.normalize(obj); if (!d) return; d.id = doc.id; show(d); save(); });

/* ---------- ribbon ---------- */
const STYLES = [['classic', 'Classic'], ['modern', 'Modern'], ['minimal', 'Minimal']];
const ACCENTS = ['#4f46e5', '#185abd', '#00838f', '#2e7d32', '#e8710a', '#c5221f', '#984061', '#1f2430'];
function setLook(patch){
  Object.assign(doc.look, patch);
  const p = V.profiles.find(x => x.id === doc.profile); if (p) { Object.assign(p, patch); V.saveProfiles(); } // new documents start with the last look used
  changed({ now:true }); paper.classList.remove('turn'); void paper.offsetWidth; paper.classList.add('turn');
}
const styleGallery = () => { const g = el('div', { class:'gallery styles' }); STYLES.forEach(([k, n]) => g.append(el('button', { class:'styleb', type:'button', 'data-state':'style:' + k, title:n + ' layout', html:`<i class="mini m-${k}"></i><span>${n}</span>`, onclick:() => setLook({ style:k }) }))); return g; };
const accentRow = () => { const g = el('div', { class:'accents' }); ACCENTS.forEach(c => g.append(el('button', { class:'dot', type:'button', style:{ background:c }, title:'Accent ' + c, 'aria-label':'Accent ' + c, onclick:() => setLook({ accent:c }) }))); const inp = el('input', { type:'color', class:'vh', onchange:() => setLook({ accent:inp.value }) }); g.append(el('label', { class:'dot more', title:'Another colour', html:icon('colorize') }, inp)); return g; };
const states = { 'style:classic':() => doc.look.style === 'classic', 'style:modern':() => doc.look.style === 'modern', 'style:minimal':() => doc.look.style === 'minimal', viewSplit:() => !appEl.dataset.view, viewEdit:() => appEl.dataset.view === 'edit', viewPreview:() => appEl.dataset.view === 'preview' };
ONE.ribbon.build([
  { id:'home', label:'Home', groups:[
    { label:'New', items:[['L', 'receipt_long', 'Invoice', 'newInvoice', { kbd:'Ctrl+Alt+N' }], ['L', 'request_quote', 'Quotation', 'newQuote'], ['L', 'content_copy', 'Duplicate', 'duplicate'], ['L', 'document_scanner', 'Import', 'importDoc']] },
    { label:'Edit', items:[['C', [['I', 'undo', 'Undo', 'undo'], ['I', 'redo', 'Redo', 'redo']]], ['L', 'add_circle', 'Add item', 'addItem', { kbd:'Ctrl+Enter' }]] },
    { label:'Status', items:[['LD', 'flag', 'Status', 'statusMenu'], ['L', 'task_alt', 'Mark paid', 'markPaid'], ['L', 'swap_horiz', 'To invoice', 'toInvoice']] },
    { label:'Send', items:[['L', 'picture_as_pdf', 'PDF / Print', 'print', { kbd:'Ctrl+P' }], ['L', 'share', 'Share', 'share']] },
    { label:'File', items:[['C', [['S', 'history', 'Versions', 'versions'], ['S', 'delete', 'Delete', 'delete']]]] },
  ] },
  { id:'insert', label:'Insert', groups:[
    { label:'Lines', items:[['L', 'add_circle', 'Item', 'addItem'], ['L', 'local_shipping', 'Delivery', 'addDelivery'], ['L', 'sell', 'Discount line', 'addCredit']] },
    { label:'Pictures', items:[['L', 'add_a_photo', 'Item photos', 'itemPhotos'], ['L', 'image', 'Logo', 'logo'], ['L', 'draw', 'Signature', 'signature'], ['L', 'web_asset', 'Letterhead', 'letterhead']] },
    { label:'Text', items:[['L', 'notes', 'Thank-you note', 'thanks'], ['L', 'account_balance', 'Payment details', 'business']] },
  ] },
  { id:'design', label:'Design', groups:[
    { label:'Layout', items:[['X', styleGallery]] },
    { label:'Accent', items:[['X', accentRow]] },
    { label:'Business', items:[['L', 'storefront', 'Details & numbering', 'business'], ['L', 'group', 'Clients', 'clients']] },
  ] },
  { id:'view', label:'View', groups:[
    { label:'Show', items:[['L', 'vertical_split', 'Both', 'viewSplit', { state:true }], ['L', 'edit_note', 'Details', 'viewEdit', { state:true }], ['L', 'visibility', 'Preview', 'viewPreview', { state:true }]] },
    { label:'Zoom', items:[['L', 'zoom_in', 'Zoom in', 'zoomIn'], ['L', 'zoom_out', 'Zoom out', 'zoomOut'], ['L', 'fit_width', 'Fit', 'zoomFit']] },
  ] },
], { tabsEl:$('#tabs'), ribbonEl:$('#ribbon'), states, run:(a, b, e) => run(a, b, e) });

function setView(v){
  if (v) appEl.dataset.view = v; else delete appEl.dataset.view;
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.view === (v || 'edit')));
  $('#seg').classList.toggle('right', v === 'preview');
  ONE.ribbon.refresh(); requestAnimationFrame(fit);
}
$('#seg').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
matchMedia('(max-width:900px)').addEventListener('change', e => setView(e.matches ? 'edit' : ''));

const ACT = {
  save:() => { V.rememberClient(doc.client); save(false); }, undo, redo,
  apps:b => ONE.appSwitcher(b), seed:b => ONE.seedMenu(b),
  backstage:() => { if (saveTimer) save(); ONE.backstage.show('home'); },
  collapseRibbon:() => ONE.ribbon.setMode(ONE.ribbon.mode === 'hidden' ? ONE.ribbon.lastOpen : 'hidden'),
  newInvoice:() => newDoc('invoice'), newQuote:() => newDoc('quote'), importDoc:() => window.OVREAD.pick(), duplicate, toInvoice, share, print:printDoc,
  addItem:() => { setView(matchMedia('(max-width:900px)').matches ? 'edit' : ''); addItem(); },
  addDelivery:() => addItem({ d:'Delivery', q:'1', p:'' }), addCredit:() => addItem({ d:'Discount', q:'-1', p:'' }),
  statusMenu:b => ONE.menuAt(b, V.STATUS[doc.type].map(s => ({ label:s, checked:doc.status === s, on:() => setStatus(s) }))),
  markPaid:() => { if (doc.type === 'quote') return setStatus('Accepted'); setStatus('Paid'); },
  versions:versionHistory, delete:() => askDelete(),
  itemPhotos:() => itemPhotos(doc.items[doc.items.length - 1]),
  logo:() => pickProfile('logo'), signature:() => pickProfile('signature'), letterhead:addLetterhead,
  thanks:() => { doc.notes = (doc.notes ? doc.notes + '\n\n' : '') + 'Thank you for your business.'; changed({ now:true }); buildForm(); },
  business:() => ONE.backstage.show('business'), clients:() => ONE.backstage.show('clients'),
  viewSplit:() => setView(''), viewEdit:() => setView('edit'), viewPreview:() => setView('preview'),
  zoomIn:() => setZoom((zoom || paper.getBoundingClientRect().width / 794) + .15), zoomOut:() => setZoom((zoom || paper.getBoundingClientRect().width / 794) - .15), zoomFit:() => setZoom(0),
  shortcuts:() => ONE.modal({ title:'Keyboard shortcuts', icon:'keyboard', body:'<div class="info">' + [['Ctrl+S', 'Save'], ['Ctrl+Z / Ctrl+Y', 'Undo / redo'], ['Ctrl+Enter', 'Add an item'], ['Ctrl+P', 'PDF / print'], ['Ctrl+Alt+N', 'New invoice'], ['Ctrl+Alt+Q', 'New quotation'], ['Ctrl+D', 'Duplicate'], ['Alt+Q', 'Search commands']].map(([k, v]) => `<span><kbd>${k}</kbd></span><span>${v}</span>`).join('') + '</div>' }),
};
function pickProfile(key){ const p = V.profiles.find(x => x.id === doc.profile) || V.profile(); pickImages(600, false, false, a => { p[key] = a[0]; V.saveProfiles(); changed({ now:true }); ONE.toast('Saved to your business profile.'); }); }
function run(act, b){ const fn = ACT[act]; if (fn) fn(b); }
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.closest('.pop') || b.closest('.ribbon') || b.closest('.tabs') || b.disabled) return; run(b.dataset.act, b); });
ONE.commandSearch($('#topSearch'), { run });

const title = $('#docTitle');
title.addEventListener('input', () => { doc.number = title.value.trim() || doc.number; changed(); });
title.addEventListener('change', () => { title.value = doc.number; if (Object.entries(V.lib.docs).some(([id, m]) => id !== doc.id && m.type === doc.type && m.number === doc.number)) ONE.toast('Another document already has that number.'); });
title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); });

addEventListener('keydown', e => {
  if (e.key === 'F1') { e.preventDefault(); return ACT.shortcuts(); }
  if (e.altKey && e.key.toLowerCase() === 'q') { e.preventDefault(); return $('#topSearch').focus(); }
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (!mod || ONE.topModal()) return;
  const map = { s:'save', p:'print', d:'duplicate' };
  if (e.altKey && (k === 'n' || k === 'q')) { e.preventDefault(); return run(k === 'n' ? 'newInvoice' : 'newQuote'); }
  if (k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (k === 'y') { e.preventDefault(); return redo(); }
  if (k === 'enter') { e.preventDefault(); return run('addItem'); }
  if (map[k]) { e.preventDefault(); run(map[k]); }
});
addEventListener('pagehide', () => { if (saveTimer) save(); });
addEventListener('message', e => { const m = e.data; if (m && m.one && m.to === 'invoice' && m.type === 'hidden' && saveTimer) save(); });

/* ---------- boot ---------- */
if (matchMedia('(max-width:900px)').matches) setView('edit');
const pendId = ONE.pendingOpen(), pend = pendId && V.load(pendId);
const last = !pend && V.lib.current && V.load(V.lib.current);
if (pend || last) show(pend || last);
else { show(V.newDoc('invoice'), true); if (!Object.keys(V.lib.docs).length) ONE.backstage.show('home'); }
ONE.onOpenRequest = openSaved;
ONE.onNewRequest = k => newDoc(k === 'quote' ? 'quote' : 'invoice');
/* epic AI's side */
/* a document made by the reader becomes the open one, saved */
const openNew = d => { show(d, true); changed({ now:true }); save(); };
window.OVApp = { doc:() => doc, open:openNew, apply:patch => { const before = JSON.stringify(doc); const next = V.normalize(Object.assign(JSON.parse(before), patch)); if (!next) return null; next.id = doc.id; doc = next; buildForm(); changed({ now:true }); return () => { doc = JSON.parse(before); buildForm(); changed({ now:true }); }; } };
