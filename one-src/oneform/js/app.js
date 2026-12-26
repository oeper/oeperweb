/* oneForm: build a form, publish it, read what people answered.
   The published copy and the answers live in the epic AI worker (cf-ai-worker/src/forms.js); the draft stays in this browser. */
'use strict';
ONE.boot('of', 'form');
const { el, esc, icon, store } = ONE;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const A = window.OFA = {};
const sheet = $('#view'), work = $('#work');

const lib = store.get('of-lib', null) || { current:null, docs:{} };
lib.docs = lib.docs || {};
let doc, view = 'questions', active = 'head', saveTimer = 0, pushTimer = 0, pushing = false;
let R = { id:'', loading:false, error:'', data:null, tab:'summary', at:0, q:'' };

const blank = tpl => ({ v:1, id:ONE.uid(), title:'', named:false, form:OF.form((tpl || OF.TEMPLATES[0]).form), pub:null, created:Date.now(), updated:Date.now() });
const titleOf = () => (doc.named && doc.title) || doc.form.title.trim() || 'Untitled form';
const fileName = () => titleOf().replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'form';
const itemById = id => doc.form.items.find(i => i.id === id);
A.doc = () => doc;

/* ---------- saving ---------- */
const saveState = $('#saveState');
const worthSaving = () => !!lib.docs[doc.id] || !!doc.form.desc || doc.form.items.some(i => i.title) || !!doc.pub || doc.form.items.length > 1 || doc.named || (doc.form.title && doc.form.title !== 'Untitled form');
function setState(text, busy){ saveState.textContent = text; saveState.classList.toggle('busy', !!busy); }
function save(){
  clearTimeout(saveTimer); saveTimer = 0;
  if (!worthSaving()) return setState('Saved');
  doc.title = titleOf();
  const ok = store.set('of-doc-' + doc.id, doc);
  if (ok) {
    lib.docs[doc.id] = { title:doc.title, updated:doc.updated, created:doc.created, questions:doc.form.items.filter(i => OF.asks(i.type)).length, live:!!doc.pub, answers:(lib.docs[doc.id] || {}).answers || 0 };
    lib.current = doc.id; store.set('of-lib', lib);
  }
  setState(ok ? (doc.pub && doc.pub.sig === OF.sig(OF.outgoing(doc.form)) ? 'Live' : 'Saved') : 'Not saved');
  if (!ok) ONE.toast('This browser’s storage is full. Delete some files to keep saving.');
}
function dirty(){
  doc.updated = Date.now();
  setState('Saving', true);
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 500);
  $('#docTitle').value = doc.named ? doc.title : titleOf();
  // like the form people expect: what is published follows the edits by itself
  if (doc.pub) { clearTimeout(pushTimer); pushTimer = setTimeout(push, 2500); }
}
const flush = () => { if (saveTimer) save(); };
addEventListener('pagehide', flush);
addEventListener('message', e => { const m = e.data; if (m && m.one && m.to === 'form' && m.type === 'hidden') flush(); });

/* ---------- the account and the server ---------- */
const host = () => ONE.accountHost();
const signedIn = () => { const h = host(); return !!(h && h.account && h.account()); };
const siteOrigin = () => { try { const l = window.top.location; if (l.hostname === 'localhost') return l.origin; } catch {} return 'https://oeper.dev'; };
/* testing on this computer: localStorage['of-dev'] = {"api":"http://127.0.0.1:8788","as":"someone@example.com"} */
const dev = () => (siteOrigin() !== 'https://oeper.dev' && store.get('of-dev', null)) || null;
const canSend = () => !!dev() || signedIn();
const linkOf = id => { const d = dev(); return siteOrigin() + '/form' + (d ? '.html' : '') + '?f=' + id + (d ? '&api=' + encodeURIComponent(d.api) : ''); };
async function call(method, path, body){
  const d = dev(), headers = { 'Content-Type':'application/json' };
  if (d) headers.Authorization = 'Test ' + d.as;
  else {
    const h = host(), token = h && h.token ? await h.token() : null;
    if (!token) throw Object.assign(new Error('Sign in first.'), { status:401 });
    headers.Authorization = 'Bearer ' + token;
  }
  let res;
  try { res = await fetch((d ? d.api : 'https://oeper-ai.oeper.workers.dev') + path, { method, headers, body:body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Couldn’t reach the server. Check your connection and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `The server answered ${res.status}.`), { status:res.status });
  return data;
}

/* ---------- publishing ---------- */
async function publish(){
  const d = doc, out = OF.outgoing(d.form), sig = OF.sig(out);
  const r = await call('POST', '/api/forms', { id:d.pub ? d.pub.id : undefined, form:out, open:d.pub ? d.pub.open : true });
  d.pub = { id:r.id, open:r.open, sig, at:Date.now() };
  d.updated = Date.now();
  if (d === doc) { save(); paintSend(); } else store.set('of-doc-' + d.id, d);
  return r;
}
async function push(){
  if (!doc.pub || pushing || !canSend() || doc.pub.sig === OF.sig(OF.outgoing(doc.form))) return;
  if (!doc.form.items.some(i => OF.asks(i.type))) return setState('Saved · add a question to update the live form');
  pushing = true; setState('Updating the live form', true);
  let ok = false;
  try { await publish(); ok = true; } catch (e) { setState('Saved · not live yet'); ONE.toast(e.message); }
  pushing = false;
  if (ok && doc.pub && doc.pub.sig !== OF.sig(OF.outgoing(doc.form))) pushTimer = setTimeout(push, 1500);
}
function paintSend(){ $('#sendLabel').textContent = doc.pub ? 'Send' : 'Publish'; paintCount(); }
function paintCount(){
  const n = doc.pub ? (lib.docs[doc.id] || {}).answers || 0 : 0, c = $('#count');
  if (!n) { c.hidden = true; return; }
  if (c.textContent !== String(n) || c.hidden) { c.hidden = true; void c.offsetWidth; c.textContent = n; c.hidden = false; }
}
function needAccount(){
  const h = host();
  if (!h) return ONE.modal({ title:'Publish from oeper.dev', icon:'open_in_new', width:420, body:'<p>Publishing needs your oeper.dev account. Open oneForm at oeper.dev/one and sign in there.</p>', actions:[{ label:'Close' }, { label:'Open', kind:'filled', on:() => window.open('https://oeper.dev/one/#form', '_blank', 'noopener') }] });
  return ONE.modal({ title:'Sign in to publish', icon:'account_circle', width:420, body:'<p>Your form and the answers people send are kept with your oeper.dev account, so only you can read them.</p>', actions:[{ label:'Cancel' }, { label:'Sign in', kind:'filled', on:() => { h.signIn(); } }] });
}
async function send(){
  if (!canSend()) return needAccount();
  if (!doc.form.items.some(i => OF.asks(i.type))) return ONE.toast('Add a question first.');
  const btn = $('[data-act="send"]'); btn.disabled = true;
  try {
    if (!doc.pub || doc.pub.sig !== OF.sig(OF.outgoing(doc.form))) { clearTimeout(pushTimer); await publish(); if (view === 'responses') render(); }
    sendDialog();
  } catch (e) { ONE.toast(e.message); }
  btn.disabled = false;
}
const linkRow = url => el('div', { class:'link' }, el('a', { href:url, target:'_blank', rel:'noopener', text:url.replace(/^https?:\/\//, '') }), el('button', { class:'btn tonal', html:`${icon('content_copy')}Copy`, onclick:() => ONE.copyText(url, 'Link copied.') }));
function openSwitch(after){
  const box = el('input', { type:'checkbox', 'aria-label':'Accepting responses' });
  box.checked = doc.pub.open;
  const word = el('span', { text:box.checked ? 'Accepting responses' : 'Not accepting responses' });
  box.onchange = async () => {
    box.disabled = true;
    try { await call('POST', `/api/forms/${doc.pub.id}/open`, { open:box.checked }); doc.pub.open = box.checked; doc.updated = Date.now(); save(); word.textContent = box.checked ? 'Accepting responses' : 'Not accepting responses'; after && after(); }
    catch (e) { box.checked = !box.checked; ONE.toast(e.message); }
    box.disabled = false;
  };
  return el('label', { class:'sw' }, box, word);
}
function sendDialog(){
  const url = linkOf(doc.pub.id);
  ONE.modal({ title:'Your form is live', icon:'send', width:520, body:el('div', {}, el('p', { text:'Anyone with this link can fill it in. Changes you make here show up there by themselves.' }), linkRow(url), el('p', {}, openSwitch())),
    actions:[{ label:'Close' }, { label:'Open the form', kind:'filled', on:() => window.open(url, '_blank', 'noopener') }] });
}
function unpublish(){
  ONE.modal({ title:'Delete the published form?', icon:'delete', width:440, body:'<p>The link stops working and every response is deleted. Your draft stays here. This cannot be undone.</p>', actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:async () => {
    try { await call('DELETE', '/api/forms/' + doc.pub.id); } catch (e) { if (e.status !== 404) return ONE.toast(e.message); }
    doc.pub = null; doc.updated = Date.now(); if (lib.docs[doc.id]) lib.docs[doc.id].answers = 0; R = { ...R, id:'', data:null }; save(); paintSend(); render(); ONE.toast('The published form was deleted.');
  } }] });
}

/* ---------- drawing ---------- */
function render(enter){
  sheet.style.setProperty('--accent', doc.form.accent);
  $$('#tabs [data-view]').forEach(b => { const on = b.dataset.view === view; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  $('#tools').classList.toggle('off', view !== 'questions');
  sheet.innerHTML = '';
  if (view === 'questions') { sheet.append(headCard()); doc.form.items.forEach(it => sheet.append(card(it))); }
  else if (view === 'settings') drawSettings();
  else drawResponses();
  if (enter) { sheet.classList.remove('enter'); void sheet.offsetWidth; sheet.classList.add('enter'); setTimeout(() => sheet.classList.remove('enter'), 500); }
}
function setView(v){ if (v === view) return; view = v; work.scrollTop = 0; render(true); if (v === 'responses') loadResponses(); }

const sections = () => doc.form.items.filter(i => i.type === 'page').length + 1;
const pageLabel = it => `Section ${doc.form.items.filter(i => i.type === 'page').indexOf(it) + 2} of ${sections()}`;
function activate(id, focus){
  if (active === id) return;
  const old = active; active = id;
  [old, id].forEach(k => { const node = sheet.querySelector(`[data-card="${k}"]`); if (!node) return; const next = k === 'head' ? headCard() : itemById(k) && card(itemById(k)); if (next) node.replaceWith(next); });
  if (focus) { const f = sheet.querySelector(`[data-card="${id}"] [data-first]`); if (f) f.focus(); }
}
/* redraw one card, keeping the caret where it was */
function redraw(id, focusKey){
  const node = sheet.querySelector(`[data-card="${id}"]`); if (!node) return;
  const next = id === 'head' ? headCard() : card(itemById(id));
  node.replaceWith(next);
  if (focusKey) { const f = next.querySelector(`[data-k="${focusKey}"]`); if (f) { f.focus(); if (f.select && f.value.match(/^(Option|Row|Column) \d+$/)) f.select(); } }
}
const shell = (id, cls, it) => {
  const c = el('section', { class:'card ' + cls + (active === id ? ' on' : ''), 'data-card':id });
  if (it && it.type === 'page') { c.classList.add('pagecard'); c.setAttribute('data-page', pageLabel(it)); }
  c.addEventListener('pointerdown', e => { if (active !== id && !e.target.closest('.grip')) { e.preventDefault(); activate(id, true); } });
  c.addEventListener('focusin', () => activate(id));
  if (active !== id) { c.tabIndex = 0; c.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === c) activate(id, true); }); }
  return c;
};
const field = (cls, value, placeholder, oninput, props = {}) => {
  const t = el('textarea', Object.assign({ class:'bare ' + cls, rows:1, placeholder, 'aria-label':placeholder }, props));
  t.value = value;
  const grow = () => { if (!CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
  t.addEventListener('input', () => { grow(); oninput(t.value); dirty(); });
  setTimeout(grow);
  return t;
};
const oneLine = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); } };

function headCard(){
  const f = doc.form, on = active === 'head';
  const c = shell('head', 'headcard');
  if (on) {
    c.append(field('h1', f.title, 'Form title', v => { f.title = v.replace(/\n/g, ' ').slice(0, 200); }, { 'data-first':true, maxlength:200, onkeydown:oneLine }),
      field('muted', f.desc, 'Form description', v => { f.desc = v.slice(0, 4000); }, { maxlength:4000 }),
      el('div', { class:'swatches', role:'radiogroup', 'aria-label':'Form colour' }, OF.ACCENTS.map(a => el('button', { type:'button', role:'radio', 'aria-checked':String(a === f.accent), title:a, style:{ background:a }, html:a === f.accent ? icon('check') : '', onclick:() => { f.accent = a; sheet.style.setProperty('--accent', a); dirty(); redraw('head'); } }))));
  } else c.append(el('h1', { class:'bare h1', text:f.title || 'Untitled form' }), f.desc ? el('p', { class:'d', text:f.desc }) : '');
  return c;
}

/* ---- a question, being edited or shown ---- */
function card(it){
  const on = active === it.id;
  const c = shell(it.id, '', it);
  c.append(el('div', { class:'grip', title:'Drag to move', 'aria-hidden':'true', html:icon('drag_indicator'), onpointerdown:e => startDrag(e, c) }));
  if (on) editor(c, it); else preview(c, it);
  return c;
}
function preview(c, it){
  const q = el(it.type === 'title' || it.type === 'page' ? 'h3' : 'p', { class:'q', text:it.title || (it.type === 'page' ? 'Untitled section' : it.type === 'title' ? 'Title' : 'Question') });
  if (it.required) q.append(el('span', { class:'req', text:'*' }));
  c.append(q);
  if (it.desc) c.append(el('p', { class:'d', text:it.desc }));
  if (!OF.asks(it.type)) return;
  const body = el('div', { class:'body' });
  if (OF.hasOptions(it.type)) {
    const ic = it.type === 'checks' ? 'check_box_outline_blank' : 'radio_button_unchecked';
    it.options.slice(0, 8).forEach((o, i) => body.append(el('div', { class:'opt' }, it.type === 'dropdown' ? el('span', { class:'n', text:i + 1 + '.' }) : el('span', { class:'ms', text:ic }), el('span', { text:o || `Option ${i + 1}` }))));
    if (it.options.length > 8) body.append(el('div', { class:'d', text:`and ${it.options.length - 8} more` }));
    if (it.other) body.append(el('div', { class:'opt' }, el('span', { class:'ms', text:ic }), el('span', { class:'ghost', text:'Other…' })));
  } else if (it.type === 'scale') body.append(el('div', { class:'ghost', text:`${it.min} ${it.minLabel ? '(' + it.minLabel + ') ' : ''}to ${it.max}${it.maxLabel ? ' (' + it.maxLabel + ')' : ''}` }));
  else if (it.type === 'rating') body.append(el('div', { class:'stars', text:'☆'.repeat(it.max) }));
  else if (OF.isGrid(it.type)) body.append(el('div', { class:'gridres' }, el('table', {}, el('tr', {}, el('th'), it.cols.map(x => el('th', { text:x }))), it.rows.slice(0, 8).map(r => el('tr', {}, el('td', { text:r }), it.cols.map(() => el('td', { text:it.type === 'grid' ? '○' : '□' })))))));
  else body.append(el('div', { class:'ghost', text:{ short:it.validate === 'email' ? 'Email address' : it.validate === 'number' ? 'Number' : it.validate === 'url' ? 'Web address' : 'Short answer text', long:'Long answer text', date:'Day / month / year', time:'Time' }[it.type] }));
  c.append(body);
  if (doc.form.settings.quiz && it.points) c.append(el('div', { class:'key', html:`${icon('key')}<span>${it.points} point${it.points === 1 ? '' : 's'}${it.answer.length ? ' · ' + esc(it.answer.join(', ')) : ' · no answer key yet'}</span>` }));
}

/* a list of options, rows or columns that can be typed straight through */
function list(it, key, word, mark){
  const box = el('div'), arr = it[key];
  const add = (at, lines) => { arr.splice(at, 0, ...(lines || [`${word} ${arr.length + 1}`])); arr.length = Math.min(arr.length, key === 'options' ? 100 : key === 'rows' ? 30 : 15); dirty(); redraw(it.id, key + Math.min(at + (lines ? lines.length - 1 : 0), arr.length - 1)); };
  arr.forEach((value, i) => {
    const input = el('input', { class:'bare', value, maxlength:key === 'cols' ? 100 : 300, placeholder:`${word} ${i + 1}`, 'aria-label':`${word} ${i + 1}`, 'data-k':key + i,
      oninput:e => { const was = arr[i]; arr[i] = e.target.value; if (key === 'options' && it.answer) it.answer = it.answer.map(a => a === was ? e.target.value : a); dirty(); },
      onkeydown:e => {
        if (e.key === 'Enter') { e.preventDefault(); add(i + 1); }
        else if (e.key === 'Backspace' && !e.target.value && arr.length > 1) { e.preventDefault(); arr.splice(i, 1); dirty(); redraw(it.id, key + Math.max(0, i - 1)); }
      },
      onpaste:e => { const lines = (e.clipboardData.getData('text') || '').split(/\r?\n/).map(s => s.replace(/^\s*([-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean); if (lines.length > 1) { e.preventDefault(); if (!arr[i] || /^(Option|Row|Column) \d+$/.test(arr[i])) arr.splice(i, 1); add(i, lines); } } });
    box.append(el('div', { class:'opt' }, mark(i), input, arr.length > 1 ? el('button', { class:'icon-btn', title:'Remove', 'aria-label':`Remove ${word.toLowerCase()} ${i + 1}`, html:icon('close'), onclick:() => { const [gone] = arr.splice(i, 1); if (it.answer) it.answer = it.answer.filter(a => a !== gone); dirty(); redraw(it.id); } }) : null));
  });
  box.append(el('div', { class:'addrow' }, el('button', { class:'btn text', text:`Add ${word.toLowerCase()}`, onclick:() => add(arr.length) }),
    key === 'options' && it.type !== 'dropdown' && !it.other ? el('button', { class:'btn text', text:'Add “Other”', onclick:() => { it.other = true; dirty(); redraw(it.id); } }) : null));
  return box;
}
function typeMenu(anchor, it){
  ONE.menuAt(anchor, Object.entries(OF.TYPES).filter(([k]) => OF.asks(k)).flatMap(([k, t]) => {
    const item = { label:t.name, icon:t.icon, checked:it.type === k, on:() => {
      const next = OF.item(k, Object.assign({}, it, { options:it.options, answer:OF.gradable(k) ? it.answer : [] }));
      doc.form.items[doc.form.items.indexOf(it)] = next; dirty(); redraw(next.id);
    } };
    return ['choice', 'scale', 'date'].includes(k) ? ['-', item] : [item];
  }));
}
function editor(c, it){
  const asks = OF.asks(it.type);
  const title = field(asks ? '' : 'h2', it.title, asks ? 'Question' : it.type === 'page' ? 'Section title' : 'Title', v => { it.title = v.slice(0, 500); }, { 'data-first':true, 'data-k':'title', maxlength:500, onkeydown:oneLine });
  c.append(el('div', { class:'qrow' }, title, asks ? el('button', { class:'typebtn', 'data-k':'type', 'aria-label':'Question type', html:`${icon(OF.TYPES[it.type].icon)}<span class="grow">${esc(OF.TYPES[it.type].name)}</span>${icon('arrow_drop_down')}`, onclick:e => typeMenu(e.currentTarget, it) }) : null));
  if (it.desc || it.showDesc || !asks) c.append(field('muted', it.desc, 'Description', v => { it.desc = v.slice(0, 2000); }, { 'data-k':'desc', maxlength:2000 }));
  const body = el('div', { class:'body' });
  if (OF.hasOptions(it.type)) {
    body.append(list(it, 'options', 'Option', i => it.type === 'dropdown' ? el('span', { class:'n', text:i + 1 + '.' }) : el('span', { class:'ms', text:it.type === 'checks' ? 'check_box_outline_blank' : 'radio_button_unchecked' })));
    if (it.other) body.querySelector('.addrow').before(el('div', { class:'opt' }, el('span', { class:'ms', text:it.type === 'checks' ? 'check_box_outline_blank' : 'radio_button_unchecked' }), el('span', { class:'ghost', text:'Other…' }), el('button', { class:'icon-btn', title:'Remove “Other”', 'aria-label':'Remove Other', html:icon('close'), onclick:() => { it.other = false; dirty(); redraw(it.id); } })));
  } else if (OF.isGrid(it.type)) {
    body.append(el('div', { class:'grid2' }, el('div', {}, el('h4', { text:'Rows' }), list(it, 'rows', 'Row', i => el('span', { class:'n', text:i + 1 + '.' }))), el('div', {}, el('h4', { text:'Columns' }), list(it, 'cols', 'Column', () => el('span', { class:'ms', text:it.type === 'grid' ? 'radio_button_unchecked' : 'check_box_outline_blank' })))));
  } else if (it.type === 'scale') {
    const pick = (values, key) => ONE.select(values.map(n => [String(n), String(n)]), String(it[key]), { 'aria-label':key === 'min' ? 'From' : 'To', onchange:e => { it[key] = Number(e.target.value); dirty(); } });
    const label = key => el('input', { class:'tf wide', value:it[key], maxlength:100, placeholder:`Label for ${key === 'minLabel' ? 'the low end' : 'the high end'} (optional)`, 'aria-label':key === 'minLabel' ? 'Low end label' : 'High end label', oninput:e => { it[key] = e.target.value; dirty(); } });
    body.append(el('div', { class:'inline' }, pick([0, 1], 'min'), el('span', { text:'to' }), pick([2, 3, 4, 5, 6, 7, 8, 9, 10], 'max')), el('div', { class:'inline' }, label('minLabel'), label('maxLabel')));
  } else if (it.type === 'rating') {
    body.append(el('div', { class:'inline' }, el('span', { text:'Stars' }), ONE.select([3, 4, 5, 6, 7, 8, 9, 10].map(n => [String(n), String(n)]), String(it.max), { 'aria-label':'Number of stars', onchange:e => { it.max = Number(e.target.value); dirty(); redraw(it.id); } })), el('div', { class:'stars', text:'☆'.repeat(it.max) }));
  } else if (it.type === 'short') {
    body.append(el('div', { class:'ghost', text:'Short answer text' }), el('div', { class:'inline' }, el('span', { text:'Accept' }), ONE.select([['', 'Any text'], ['email', 'Email address'], ['number', 'Number'], ['url', 'Web address']], it.validate, { 'aria-label':'What to accept', onchange:e => { it.validate = e.target.value; dirty(); } })));
  } else if (asks) body.append(el('div', { class:'ghost', text:{ long:'Long answer text', date:'Day / month / year', time:'Time' }[it.type] }));
  if (body.childNodes.length) c.append(body);

  if (doc.form.settings.quiz && OF.gradable(it.type)) {
    const points = el('input', { class:'tf', type:'number', min:0, max:100, value:it.points, 'aria-label':'Points', style:{ width:'84px' }, oninput:e => { it.points = ONE.clamp(Math.round(Number(e.target.value)) || 0, 0, 100); dirty(); } });
    const key = el('div', { class:'body' }, el('div', { class:'key', html:`${icon('key')}<b>Answer key</b>` }), el('div', { class:'inline' }, points, el('span', { text:'points' })));
    if (it.type === 'short') key.append(el('textarea', { class:'tf', rows:2, placeholder:'Right answers, one per line', 'aria-label':'Right answers', style:{ height:'auto', minHeight:'64px', padding:'10px 12px' }, oninput:e => { it.answer = e.target.value.split('\n').map(s => s.trim()).filter(Boolean); dirty(); } }, it.answer.join('\n')));
    else it.options.forEach((o, i) => { const k = ONE.check(o || `Option ${i + 1}`, it.answer.includes(o), { onchange:e => { it.answer = e.target.checked ? [...it.answer, it.options[i]] : it.answer.filter(a => a !== it.options[i]); dirty(); } }); key.append(k.wrap); });
    c.append(key);
  }

  const at = doc.form.items.indexOf(it);
  const btn = (ic, label, fn, off) => el('button', { class:'icon-btn', title:label, 'aria-label':label, disabled:off || false, html:icon(ic), onclick:fn });
  const foot = el('div', { class:'foot' }, btn('arrow_upward', 'Move up', () => move(it, -1), at === 0), btn('arrow_downward', 'Move down', () => move(it, 1), at === doc.form.items.length - 1),
    el('span', { class:'grow' }), btn('content_copy', 'Duplicate', () => duplicate(it)), btn('delete', 'Delete', () => remove(it.id)));
  if (asks) {
    foot.append(el('span', { class:'sep' }));
    const req = el('input', { type:'checkbox', onchange:e => { it.required = e.target.checked; dirty(); } });
    req.checked = !!it.required;
    foot.append(el('label', { class:'sw' }, el('span', { text:'Required' }), req), btn('more_vert', 'More', e => ONE.menuAt(e.currentTarget, [
      { label:'Description', checked:!!(it.desc || it.showDesc), on:() => { if (it.desc || it.showDesc) { it.desc = ''; delete it.showDesc; } else it.showDesc = true; dirty(); redraw(it.id, 'desc'); } },
      OF.hasOptions(it.type) ? { label:'Shuffle option order', checked:!!it.shuffle, on:() => { it.shuffle = !it.shuffle; dirty(); } } : null,
    ], { alignRight:true })));
  }
  c.append(foot);
}

/* ---------- adding, moving, removing ---------- */
const spots = () => new Map($$('#view [data-card]').map(n => [n.dataset.card, n.getBoundingClientRect().top]));
function slide(before){
  if (ONE.reduced) return;
  $$('#view [data-card]').forEach(n => { const was = before.get(n.dataset.card); if (was === undefined) return; const dy = was - n.getBoundingClientRect().top; if (dy) n.animate([{ transform:`translateY(${dy}px)` }, { transform:'none' }], { duration:320, easing:'cubic-bezier(.2,0,0,1)' }); });
}
function insert(it){
  if (view !== 'questions') { view = 'questions'; render(true); }
  const i = doc.form.items.findIndex(x => x.id === active);
  const at = active === 'head' ? (doc.form.items.length ? doc.form.items.length : 0) : i < 0 ? doc.form.items.length : i + 1;
  if (doc.form.items.length >= 100) return ONE.toast('A form holds up to 100 parts.');
  const before = spots();
  doc.form.items.splice(at, 0, it);
  active = it.id; dirty(); render(); slide(before);
  const node = sheet.querySelector(`[data-card="${it.id}"]`);
  node.classList.add('new'); node.scrollIntoView({ block:'nearest', behavior:'smooth' });
  setTimeout(() => { node.classList.remove('new'); const f = node.querySelector('[data-first]'); if (f) f.focus(); }, 60);
}
const addQuestion = () => insert(OF.item('choice'));
function move(it, step){
  const i = doc.form.items.indexOf(it), j = i + step;
  if (j < 0 || j >= doc.form.items.length) return;
  const before = spots();
  doc.form.items.splice(i, 1); doc.form.items.splice(j, 0, it);
  dirty(); render(); slide(before);
}
function duplicate(it){
  const copy = OF.item(it.type, Object.assign(JSON.parse(JSON.stringify(it)), { id:'' }));
  active = it.id; insert(copy);
}
function remove(id){
  const i = doc.form.items.findIndex(x => x.id === id); if (i < 0) return;
  const it = doc.form.items[i], node = sheet.querySelector(`[data-card="${id}"]`);
  const go = () => {
    const before = spots();
    doc.form.items.splice(doc.form.items.indexOf(it), 1);
    if (active === id) active = 'head';
    dirty(); render(); slide(before);
    ONE.toast(`${OF.asks(it.type) ? 'Question' : it.type === 'page' ? 'Section' : 'Title'} deleted.`, { action:'Undo', fn:() => { if (!doc.form.items.includes(it)) { const b = spots(); doc.form.items.splice(Math.min(i, doc.form.items.length), 0, it); active = it.id; dirty(); view = 'questions'; render(); slide(b); } } });
  };
  if (node && !ONE.reduced) { node.classList.add('gone'); setTimeout(go, 180); } else go();
}
/* drag a card by its handle: the others move out of the way, the order is read back on release */
function startDrag(e, node){
  if (e.button) return;
  e.preventDefault(); e.stopPropagation();
  const handle = e.currentTarget;
  let from = e.clientY, scroll = work.scrollTop, y = e.clientY, raf = 0, moved = false;
  handle.setPointerCapture(e.pointerId);
  node.classList.add('lift');
  const place = () => {
    let dy = y - from + (work.scrollTop - scroll);
    node.style.transform = `translateY(${dy}px)`;
    const mid = node.getBoundingClientRect().top + node.offsetHeight / 2;
    const swap = (other, before) => {
      const wasOther = other.getBoundingClientRect().top, was = node.offsetTop;
      if (before) sheet.insertBefore(node, other); else sheet.insertBefore(node, other.nextSibling);
      from += node.offsetTop - was; moved = true;
      node.style.transform = `translateY(${y - from + (work.scrollTop - scroll)}px)`;
      const delta = wasOther - other.getBoundingClientRect().top;
      if (delta && !ONE.reduced) other.animate([{ transform:`translateY(${delta}px)` }, { transform:'none' }], { duration:220, easing:'cubic-bezier(.2,0,0,1)' });
    };
    const prev = node.previousElementSibling, next = node.nextElementSibling;
    if (prev && prev.dataset.card !== 'head' && mid < prev.getBoundingClientRect().top + prev.offsetHeight / 2) swap(prev, true);
    else if (next && mid > next.getBoundingClientRect().top + next.offsetHeight / 2) swap(next, false);
  };
  const tick = () => {
    const box = work.getBoundingClientRect(), edge = 70;
    const v = y < box.top + edge ? -(box.top + edge - y) / 5 : y > box.bottom - edge ? (y - box.bottom + edge) / 5 : 0;
    if (v) { work.scrollTop += v; place(); }
    raf = requestAnimationFrame(tick);
  };
  const onMove = ev => { y = ev.clientY; place(); };
  const end = () => {
    cancelAnimationFrame(raf);
    handle.removeEventListener('pointermove', onMove); handle.removeEventListener('pointerup', end); handle.removeEventListener('pointercancel', end);
    const t = node.style.transform;
    node.style.transform = ''; node.classList.remove('lift');
    if (!ONE.reduced && t) node.animate([{ transform:t }, { transform:'none' }], { duration:220, easing:'cubic-bezier(.2,0,0,1)' });
    if (!moved) return;
    const order = [...sheet.querySelectorAll('[data-card]')].map(n => n.dataset.card).filter(k => k !== 'head');
    doc.form.items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    dirty();
    $$('#view .pagecard').forEach(n => n.setAttribute('data-page', pageLabel(itemById(n.dataset.card))));
  };
  handle.addEventListener('pointermove', onMove); handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
  raf = requestAnimationFrame(tick);
}

/* ---------- settings ---------- */
function drawSettings(){
  const s = doc.form.settings;
  const toggle = (key, title, note, then) => {
    const box = el('input', { type:'checkbox', 'aria-label':title, onchange:e => { s[key] = e.target.checked; dirty(); then && then(); } });
    box.checked = !!s[key];
    return el('div', { class:'setting' }, el('div', {}, el('b', { text:title }), note ? el('small', { text:note }) : null), el('label', { class:'sw' }, box));
  };
  const group = (title, ...rows) => el('section', { class:'card fixed' }, el('h3', { text:title }), ...rows);
  sheet.append(group('Quiz', toggle('quiz', 'Make this a quiz', 'Give points and an answer key to questions; answers are marked by themselves.', render),
    s.quiz ? toggle('showScore', 'Show the score straight away', 'With a tick or a cross for each marked question.') : null,
    s.quiz ? toggle('showAnswers', 'Show the right answers', 'Next to the questions they got wrong.') : null));
  sheet.append(group('Responses', toggle('collectEmail', 'Collect email addresses', 'People sign in with oeper.dev, and you see who answered.'),
    toggle('oneResponse', 'Limit to 1 response', 'People sign in; each can answer once.')));
  const confirm = el('textarea', { class:'tf', rows:2, maxlength:1000, 'aria-label':'Message after sending', style:{ height:'auto', minHeight:'64px', padding:'10px 12px', width:'100%' }, oninput:e => { s.confirm = e.target.value; dirty(); } }, s.confirm);
  sheet.append(group('Presentation', toggle('progress', 'Show a progress bar', 'For forms with more than one section.'), toggle('shuffle', 'Shuffle question order'), toggle('another', 'Offer to send another response'),
    el('div', { class:'body' }, el('b', { text:'Message after sending' }), confirm)));
  if (doc.pub) sheet.append(group('Published form', linkRow(linkOf(doc.pub.id)), el('div', { class:'setting' }, openSwitch(), el('button', { class:'btn outlined', html:`${icon('delete')}Delete published form`, onclick:unpublish }))));
}

/* ---------- responses ---------- */
async function loadResponses(quiet){
  if (!doc.pub || !canSend()) return;
  const id = doc.pub.id;
  if (R.id !== id) R = { ...R, id, data:null, at:0, q:'' };
  if (R.loading) return;
  R.loading = true; R.error = '';
  try {
    let all = [], data;
    do { data = await call('GET', `/api/forms/${id}/responses?offset=${all.length}`); all = all.concat(data.responses); } while (data.responses.length === 1000 && all.length < data.count);
    const changed = !R.data || R.data.responses.length !== all.length || R.data.open !== data.open;
    R.data = { form:data.form, open:data.open, responses:all };
    if (doc.pub && doc.pub.id === id) {
      doc.pub.open = data.open;
      if (lib.docs[doc.id]) { lib.docs[doc.id].answers = all.length; store.set('of-lib', lib); }
      paintCount();
      if (view === 'responses' && (changed || !quiet)) render();
    }
  } catch (e) {
    R.error = e.status === 404 ? 'The published form no longer exists, or belongs to another account.' : e.message;
    if (view === 'responses' && !quiet) render();
  } finally { R.loading = false; }
}
setInterval(() => { if (view === 'responses' && !document.hidden && sheet.offsetParent) loadResponses(true); }, 20000);

const empty = (ic, title, note, button) => el('section', { class:'card fixed empty' }, el('span', { class:'ms', text:ic }), el('h3', { text:title }), el('div', { text:note }), button || null);
function drawResponses(){
  if (!doc.pub) return sheet.append(empty('inbox', 'No responses yet', 'Publish the form and share its link to start collecting answers.', el('button', { class:'btn filled', html:`${icon('send')}Publish`, onclick:send })));
  if (!canSend()) return sheet.append(empty('account_circle', 'Sign in to see responses', 'Only the person who published the form can read them.', el('button', { class:'btn filled', text:'Sign in', onclick:needAccount })));
  const d = R.id === doc.pub.id ? R.data : null;
  if (!d) {
    if (R.error) return sheet.append(empty('cloud_off', 'Could not load the responses', R.error, el('button', { class:'btn tonal', text:'Try again', onclick:() => { R.error = ''; render(); loadResponses(); } })));
    return sheet.append(el('section', { class:'card fixed' }, el('div', { class:'spin', role:'status', 'aria-label':'Loading responses' })));
  }
  const n = d.responses.length;
  const head = el('section', { class:'card fixed headcard' },
    el('div', { class:'rowx' }, el('p', { class:'big', text:`${n} response${n === 1 ? '' : 's'}` }), el('span', { class:'grow' }),
      el('button', { class:'icon-btn', title:'Refresh', 'aria-label':'Refresh', html:icon('refresh'), onclick:() => loadResponses() }),
      el('button', { class:'icon-btn', title:'More', 'aria-label':'More', html:icon('more_vert'), onclick:e => ONE.menuAt(e.currentTarget, [
        { label:'Open in oneSheet', icon:'table_chart', disabled:!n, on:toSheet },
        { label:'Download as CSV', icon:'download', disabled:!n, on:A.csv },
        '-',
        { label:'Delete all responses', icon:'delete', danger:true, disabled:!n, on:() => deleteResponses('') },
      ], { alignRight:true }) })),
    linkRow(linkOf(doc.pub.id)), el('div', { class:'rowx', style:{ marginTop:'12px' } }, openSwitch(() => { if (R.data) R.data.open = doc.pub.open; })));
  sheet.append(head);
  if (!n) return sheet.append(empty('hourglass_top', 'Waiting for responses', 'They appear here as people send them.'));
  sheet.append(el('div', { class:'seg', role:'tablist' }, [['summary', 'Summary'], ['question', 'Question'], ['individual', 'Individual']].map(([k, t]) => el('button', { class:R.tab === k ? 'on' : '', role:'tab', 'aria-selected':String(R.tab === k), text:t, onclick:() => { R.tab = k; render(true); } }))));
  const questions = d.form.items.filter(i => OF.asks(i.type));
  if (R.tab === 'summary') summary(d, questions); else if (R.tab === 'question') byQuestion(d, questions); else individual(d, questions);
}
const bars = (counts, total) => {
  const most = Math.max(1, ...counts.map(c => c[1]));
  return el('div', { class:'bars' }, counts.map(([label, k]) => el('div', { class:'bar' }, el('span', { text:label }), el('div', { class:'t' }, el('i', { style:{ width:(k / most) * 100 + '%' } })), el('span', { class:'v', text:`${k} (${total ? Math.round((k / total) * 100) : 0}%)` }))));
};
function summary(d, questions){
  const marked = d.responses.filter(r => r.max);
  if (marked.length) {
    const avg = marked.reduce((a, r) => a + r.score, 0) / marked.length, max = marked[marked.length - 1].max;
    const counts = new Map(); marked.forEach(r => counts.set(r.score, (counts.get(r.score) || 0) + 1));
    sheet.append(el('section', { class:'card fixed' }, el('h3', { text:'Scores' }), el('div', { class:'d', text:`Average ${avg.toFixed(1)} of ${max}` }), bars([...counts].sort((a, b) => a[0] - b[0]).map(([s, k]) => [s + ' points', k]), marked.length)));
  }
  questions.forEach(it => {
    const got = d.responses.map(r => r.answers[it.id]).filter(v => v !== undefined);
    const c = el('section', { class:'card fixed' }, el('p', { class:'q', text:it.title || 'Question' }), el('div', { class:'d', text:`${got.length} answer${got.length === 1 ? '' : 's'}` }));
    if (!got.length) { /* nothing to show */ }
    else if (OF.hasOptions(it.type)) {
      const counts = new Map(it.options.map(o => [o, 0]));
      got.forEach(v => [].concat(v).forEach(x => counts.set(x, (counts.get(x) || 0) + 1)));
      c.append(bars([...counts], got.length));
    } else if (it.type === 'scale' || it.type === 'rating') {
      const values = []; for (let n = it.type === 'scale' ? it.min : 1; n <= it.max; n++) values.push(n);
      c.querySelector('.d').textContent += ` · average ${(got.reduce((a, b) => a + Number(b), 0) / got.length).toFixed(1)}`;
      c.append(bars(values.map(n => [it.type === 'rating' ? '★'.repeat(n) : String(n), got.filter(v => v === n).length]), got.length));
    } else if (OF.isGrid(it.type)) {
      c.append(el('div', { class:'gridres' }, el('table', {}, el('tr', {}, el('th'), it.cols.map(x => el('th', { text:x }))), it.rows.map((r, ri) => el('tr', {}, el('td', { text:r }), it.cols.map(col => el('td', { text:got.filter(v => [].concat(v[ri] ?? []).includes(col)).length })))))));
    } else c.append(el('div', { class:'texts' }, got.slice(-200).reverse().map(v => el('div', { text:String(v) }))));
    sheet.append(c);
  });
}
function byQuestion(d, questions){
  const it = questions.find(q => q.id === R.q) || questions[0]; if (!it) return;
  R.q = it.id;
  const pick = ONE.select(questions.map((q, i) => [q.id, `${i + 1}. ${q.title || 'Question'}`]), it.id, { 'aria-label':'Question', style:{ width:'100%' }, onchange:e => { R.q = e.target.value; render(true); } });
  sheet.append(el('section', { class:'card fixed' }, pick));
  const groups = new Map();
  d.responses.forEach(r => { const v = r.answers[it.id]; if (v === undefined) return; const t = OF.answerText(it, v); groups.set(t, (groups.get(t) || 0) + 1); });
  if (!groups.size) return sheet.append(empty('inbox', 'No answers', 'Nobody has answered this one yet.'));
  [...groups].sort((a, b) => b[1] - a[1]).slice(0, 300).forEach(([t, k]) => sheet.append(el('section', { class:'card fixed' }, el('div', { class:'q', text:t }), el('div', { class:'d', text:`${k} response${k === 1 ? '' : 's'}` }))));
}
function individual(d, questions){
  R.at = ONE.clamp(R.at, 0, d.responses.length - 1);
  const r = d.responses[R.at];
  const step = n => { R.at = ONE.clamp(R.at + n, 0, d.responses.length - 1); render(true); };
  sheet.append(el('section', { class:'card fixed' }, el('div', { class:'rowx' },
    el('button', { class:'icon-btn', title:'Previous', 'aria-label':'Previous response', disabled:R.at === 0, html:icon('chevron_left'), onclick:() => step(-1) }),
    el('b', { text:`${R.at + 1} of ${d.responses.length}` }),
    el('button', { class:'icon-btn', title:'Next', 'aria-label':'Next response', disabled:R.at === d.responses.length - 1, html:icon('chevron_right'), onclick:() => step(1) }),
    el('span', { class:'grow' }),
    el('button', { class:'icon-btn', title:'Delete this response', 'aria-label':'Delete this response', html:icon('delete'), onclick:() => deleteResponses(r.id) })),
    el('div', { class:'d', text:[new Date(r.at).toLocaleString(), r.email, r.max != null ? `scored ${r.score} of ${r.max}` : ''].filter(Boolean).join(' · ') })));
  questions.forEach(it => { const t = OF.answerText(it, r.answers[it.id]); sheet.append(el('section', { class:'card fixed' }, el('p', { class:'q', text:it.title || 'Question' }), el('div', { class:'ans' + (t ? '' : ' none'), text:t || 'No answer' }))); });
}
function deleteResponses(rid){
  ONE.modal({ title:rid ? 'Delete this response?' : 'Delete all responses?', icon:'delete', width:420, body:'<p>This cannot be undone.</p>', actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:async () => {
    try { await call('DELETE', `/api/forms/${doc.pub.id}/responses${rid ? '/' + rid : ''}`); R.data.responses = rid ? R.data.responses.filter(x => x.id !== rid) : []; if (lib.docs[doc.id]) { lib.docs[doc.id].answers = R.data.responses.length; store.set('of-lib', lib); } paintCount(); render(); }
    catch (e) { ONE.toast(e.message); }
  } }] });
}
const csvText = () => OF.csv(OF.table(R.data.form, R.data.responses));
A.csv = () => { if (R.data && R.data.responses.length) ONE.download(fileName() + ' (responses).csv', csvText(), 'text/csv'); else ONE.toast('There are no responses to save yet. Open the Responses tab first.'); };
function toSheet(){
  const api = ONE.embedded && window.parent.ONE_SHELL_API;
  if (!api) return A.csv();
  api.importFiles([new File([csvText()], fileName() + ' (responses).csv', { type:'text/csv' })]);
}

/* ---------- preview ---------- */
const pv = $('#preview');
function openPreview(){
  clearTimeout(pv._t); pv.classList.remove('out'); pv.hidden = false;
  OneFill.mount($('#pvForm'), OF.outgoing(doc.form), { preview:true });
  pv.querySelector('.pv-scroll').scrollTop = 0;
}
function closePreview(){ if (pv.hidden) return; pv.classList.add('out'); pv._t = setTimeout(() => { pv.hidden = true; pv.classList.remove('out'); $('#pvForm').innerHTML = ''; }, 200); }

/* ---------- documents ---------- */
function show(){
  active = 'head'; view = 'questions';
  if (!doc.form.title && !doc.form.items.length) active = 'head';
  $('#docTitle').value = titleOf(); setState(doc.pub && doc.pub.sig === OF.sig(OF.outgoing(doc.form)) ? 'Live' : 'Saved'); paintSend(); work.scrollTop = 0; render(true);
}
function open(d){ flush(); clearTimeout(pushTimer); doc = d; if (lib.docs[doc.id]) { lib.current = doc.id; store.set('of-lib', lib); } ONE.backstage.close(); show(); if (doc.pub) { loadResponses(true); pushTimer = setTimeout(push, 2500); } }
function openSaved(id){ const d = OF.doc(store.get('of-doc-' + id)); if (!d) return ONE.toast('That form couldn’t be opened.'); d.id = id; open(d); }
function newForm(tplId){
  const tpl = OF.TEMPLATES.find(t => t.id === tplId) || OF.TEMPLATES[0];
  open(blank(tpl));
  if (tpl.id !== 'blank') dirty();
  else { activate('head'); setTimeout(() => { const f = sheet.querySelector('[data-card="head"] [data-first]'); if (f) { f.focus(); f.select(); } }, 250); }
}
A.newForm = newForm;
/* epic AI (and its Undo) hands back a whole form */
A.load = form => { doc.form = OF.form(form); active = 'head'; view = 'questions'; dirty(); render(true); };
function importText(t, name){
  let d = null; try { d = OF.doc(JSON.parse(t)); } catch {}
  if (!d) return ONE.toast('That isn’t a oneForm form.');
  if (lib.docs[d.id]) d.id = ONE.uid();
  d.pub = null; // a file is a copy of the form, not of its published link
  if (!d.title) d.title = String(name || '').replace(/\.[^.]+$/, '');
  open(d); doc.updated = Date.now(); save(); ONE.toast(`Opened “${titleOf()}”.`);
}
$('#openInput').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) importText(await f.text(), f.name); });
function drop(id){
  store.del('of-doc-' + id); delete lib.docs[id]; if (lib.current === id) lib.current = null; store.set('of-lib', lib);
  if (doc.id === id) { clearTimeout(saveTimer); saveTimer = 0; clearTimeout(pushTimer); doc = blank(); show(); }
  ONE.backstage.show(ONE.backstage.current || 'home');
}
function askDelete(id, m){
  const d = store.get('of-doc-' + id), live = d && d.pub;
  ONE.modal({ title:`Delete “${m.title}”?`, width:460, body:live ? '<p>This form is published. You can delete just the copy in this browser (the link keeps working), or also delete the published form and all its responses.</p>' : '<p>It will be removed from this browser.</p>',
    actions:[{ label:'Cancel' }, { label:live ? 'Delete here only' : 'Delete', kind:live ? 'text' : 'filled', on:() => drop(id) },
      ...(live ? [{ label:'Delete everywhere', kind:'filled', on:async () => { try { await call('DELETE', '/api/forms/' + d.pub.id); } catch (e) { if (e.status !== 404) return ONE.toast(e.message); } drop(id); } }] : [])] });
}
/* a form published from another device: fetch it (answer keys and all, it is the owner asking) */
async function openPublished(row){
  const here = Object.keys(lib.docs).find(id => { const d = store.get('of-doc-' + id); return d && d.pub && d.pub.id === row.id; });
  if (here) return openSaved(here);
  try {
    const data = await call('GET', `/api/forms/${row.id}/responses?offset=0`);
    const d = blank(); d.form = OF.form(data.form); d.pub = { id:row.id, open:data.open, sig:OF.sig(OF.outgoing(d.form)), at:Date.now() }; d.created = row.created || d.created; d.updated = row.updated || d.updated;
    open(d); lib.docs[d.id] = { answers:row.count }; save(); paintCount();
  } catch (e) { ONE.toast(e.message); }
}

const title = $('#docTitle');
title.addEventListener('input', () => { doc.named = !!title.value.trim(); doc.title = title.value.trim(); dirty(); if (!doc.named) title.value = ''; });
title.addEventListener('change', () => { if (!title.value.trim()) title.value = titleOf(); });
title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); });

/* ---------- File ---------- */
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { day:'numeric', month:'short', year:'numeric' });
const formRow = (name, note, onOpen, onDelete) => el('div', { class:'formrow' }, el('button', { class:'open', title:name, onclick:onOpen }, el('span', { class:'ms', text:'ballot' }), el('span', {}, el('b', { text:name }), el('small', { text:note }))),
  onDelete ? el('button', { class:'icon-btn', title:'Delete', 'aria-label':'Delete ' + name, html:icon('delete'), onclick:onDelete }) : null);
function rows(q, max = 300){
  const list = Object.entries(lib.docs).filter(([, m]) => !q || (m.title || '').toLowerCase().includes(q.toLowerCase())).sort((a, b) => b[1].updated - a[1].updated).slice(0, max);
  if (!list.length) return el('p', { class:'home-empty', text:q ? 'No forms match that search.' : 'No forms yet. Start one above.' });
  return el('div', { class:'forms' }, list.map(([id, m]) => formRow(m.title || 'Untitled form', [m.live ? `Published · ${m.answers || 0} response${m.answers === 1 ? '' : 's'}` : 'Draft', fmtDate(m.updated)].join(' · '), () => openSaved(id), () => askDelete(id, m))));
}
const templates = () => el('div', { class:'tpls' }, OF.TEMPLATES.map(t => el('button', { html:`${icon(t.icon)}<span>${esc(t.name)}</span>`, onclick:() => newForm(t.id) })));
function published(holder){
  if (!canSend()) return;
  holder.append(el('h3', { text:'Published from your account' }), el('div', { class:'spin' }));
  call('GET', '/api/forms').then(r => {
    holder.lastChild.remove();
    holder.append(r.forms.length ? el('div', { class:'forms' }, r.forms.map(f => formRow(f.title, `${f.count} response${f.count === 1 ? '' : 's'} · ${f.open ? 'open' : 'closed'} · ${fmtDate(f.updated)}`, () => openPublished(f)))) : el('p', { class:'home-empty', text:'Nothing published yet.' }));
  }).catch(e => { holder.lastChild.remove(); holder.append(el('p', { class:'home-empty', text:e.message })); });
}
ONE.backstage([
  { id:'home', label:'Home', icon:'home', render:b => {
    const search = el('input', { placeholder:'Search your forms', 'aria-label':'Search your forms' }), holder = el('div');
    b.append(el('div', { class:'home-hero' }, el('h1', { text:'Make a form' }), el('label', { class:'home-search', html:icon('search') }, search)), templates(), el('h3', { text:'Your forms' }), holder);
    const draw = () => { holder.innerHTML = ''; holder.append(rows(search.value)); }; search.oninput = draw; draw(); } },
  { id:'open', label:'Open', icon:'folder_open', render:b => {
    const cloud = el('div');
    b.append(el('h1', { text:'Open' }), el('div', { class:'bs-row' }, el('button', { class:'btn filled', html:`${icon('upload_file')}Open a .oneform file…`, onclick:() => $('#openInput').click() })), el('h3', { text:'Recent' }), rows('', 12), cloud);
    published(cloud); } },
  { id:'export', label:'Export', icon:'ios_share', render:b => {
    const row = ([t, d, ic, fn]) => el('div', { class:'list-item' }, el('span', { class:'ms', text:ic }), el('span', { class:'grow', html:`<b>${t}</b><small>${d}</small>` }), el('button', { class:'btn filled', text:'Save', onclick:() => { ONE.backstage.close(); fn(); } }));
    b.append(el('h1', { text:'Export' }), el('div', { class:'list' }, ...[['oneForm file (.oneform)', 'The form itself, to edit again here or on another device.', 'data_object', () => ONE.download(fileName() + '.oneform', JSON.stringify(Object.assign({}, doc, { pub:null, title:titleOf() })), 'application/json')], ['Responses (.csv)', 'One row a response, for any spreadsheet.', 'table_chart', () => { if (R.data) A.csv(); else loadResponses(true).then(A.csv); }]].map(row))); } },
  '-',
  { id:'close', label:'Close', icon:'close', render:() => { flush(); ONE.backstage.show('home'); } }
]);

/* ---------- buttons and keys ---------- */
const ACT = { file:() => { flush(); ONE.backstage.show('home'); }, preview:openPreview, closePreview, send, add:addQuestion, addTitle:() => insert(OF.item('title')), addPage:() => insert(OF.item('page')), apps:b => ONE.appSwitcher(b), seed:b => ONE.seedMenu(b) };
document.addEventListener('click', e => {
  const v = e.target.closest('[data-view]'); if (v) return setView(v.dataset.view);
  const b = e.target.closest('[data-act]'); if (!b || b.closest('.pop') || b.disabled) return; const fn = ACT[b.dataset.act]; if (fn) fn(b);
});
addEventListener('keydown', e => {
  if (ONE.topModal()) return;
  if (e.key === 'Escape' && !pv.hidden) return closePreview();
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); save(); ONE.toast('Saved.'); }
  else if (mod && e.shiftKey && k === 'enter') { e.preventDefault(); addQuestion(); }
  else if (mod && k === 'p') { e.preventDefault(); openPreview(); }
});

/* ---------- boot ---------- */
const pendId = ONE.pendingOpen(), pend = pendId && OF.doc(store.get('of-doc-' + pendId));
const last = !pend && lib.current && OF.doc(store.get('of-doc-' + lib.current));
doc = pend || last || blank();
show();
if (doc.pub) setTimeout(() => { loadResponses(true); push(); }, 1500);
ONE.onOpenRequest = openSaved;
ONE.onNewRequest = () => newForm('blank');
