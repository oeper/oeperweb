/* oneForm: build a form, publish it, read what people answered.
   Forms live in the account (cf-ai-worker/src/forms.js): every edit is saved there, and once published the public copy follows.
   This browser keeps a cache (js/index.js) so a form opens at once and edits made offline are sent later. */
'use strict';
ONE.boot('of', 'form');
const { el, esc, icon, store } = ONE;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const A = window.OFA = {};
const sheet = $('#view'), work = $('#work');

let doc, view = 'questions', active = 'head', saveTimer = 0, cloudTimer = 0, sending = null, opening = '';
let email = null, noHost = false; // who is signed in: null = still finding out, '' = nobody
let R = { id:'', loading:false, error:'', data:null, tab:'summary', at:0, q:'' };
const lib = () => OFLib.read();
const entry = id => lib().docs[id];

const blank = tpl => { const id = OF.newId(); return { v:1, id, cid:id, title:'', named:false, form:OF.form((tpl || OF.TEMPLATES[0]).form), pub:null, owner:email || '', saved:false, base:0, unsent:true, sentAt:0, created:Date.now(), updated:Date.now() }; };
const titleOf = (d = doc) => (d.named && d.title) || d.form.title.trim() || 'Untitled form';
const fileName = () => titleOf().replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'form';
const itemById = id => doc.form.items.find(i => i.id === id);
A.doc = () => doc;

/* ---------- saving: this browser first, then the account ---------- */
const saveState = $('#saveState');
/* an untouched new form is not worth keeping */
const worthSaving = (d = doc) => d.saved || !!entry(d.id) || !!d.form.desc || d.form.items.some(i => i.title) || d.form.items.length > 1 || d.named || !!(d.form.title && d.form.title !== 'Untitled form');
function setState(text, busy){ saveState.textContent = text; saveState.classList.toggle('busy', !!busy); }
const restState = () => setState(doc.unsent ? (worthSaving() ? 'Not saved to your account yet' : 'Ready') : doc.pub ? (doc.pub.live ? 'Live' : 'Saved · add a question to update the live form') : 'Saved to your account');
function cache(d, answers){
  if (!store.set('of-doc-' + d.id, d)) return false;
  const l = lib(), was = l.docs[d.id] || {};
  l.docs[d.id] = { title:titleOf(d), updated:d.updated, created:d.created, questions:d.form.items.filter(i => OF.asks(i.type)).length, live:!!d.pub, answers:answers ?? (was.answers || 0),
    cid:d.cid, owner:d.owner, saved:d.saved, base:d.base, unsent:d.unsent, sentAt:d.sentAt };
  if (doc && d.id === doc.id) l.current = d.id;
  return OFLib.write(l);
}
function uncache(id){
  store.del('of-doc-' + id);
  const l = lib(); delete l.docs[id]; if (l.current === id) l.current = null; OFLib.write(l);
}
function save(){
  clearTimeout(saveTimer); saveTimer = 0;
  if (!worthSaving()) return;
  doc.title = titleOf();
  if (!cache(doc)) ONE.toast('This browser’s storage is full. Delete some files to keep saving.');
}
function dirty(){
  doc.updated = Date.now(); doc.unsent = true;
  if (email) doc.owner = email;
  setState('Saving', true);
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 400);
  $('#docTitle').value = doc.named ? doc.title : titleOf();
  clearTimeout(cloudTimer); cloudTimer = setTimeout(push, 1200);
}
const flush = () => { if (saveTimer) save(); if (doc.unsent) { clearTimeout(cloudTimer); push(); } };
addEventListener('pagehide', flush);
addEventListener('message', e => { const m = e.data; if (m && m.one && m.to === 'form' && m.type === 'hidden') flush(); });

/* Sends one form to the account. One send at a time; returns whether the account now has this version. */
async function push(d = doc, publish = false){
  while (sending) await sending;
  if (!email || (d.owner && d.owner !== email) || (!publish && (!d.unsent || !worthSaving(d)))) return false;
  const here = () => d === doc;
  sending = (async () => {
    const stamp = d.updated;
    if (here()) setState(d.pub ? 'Updating the live form' : 'Saving', true);
    try {
      const r = await call('PUT', '/api/forms/' + d.cid, { doc:{ title:titleOf(d), named:d.named, form:d.form }, out:OF.outgoing(d.form), base:d.base, publish });
      Object.assign(d, { base:r.updated, saved:true, owner:email, sentAt:Date.now(), pub:r.published ? { id:d.cid, open:r.open, live:r.live } : null });
      d.unsent = d.updated !== stamp; // more was typed while this was on its way
      cache(d, r.count);
      if (here()) { paintSend(); if (d.unsent) { clearTimeout(cloudTimer); cloudTimer = setTimeout(push, 800); } else restState(); }
      return true;
    } catch (e) {
      if (e.status === 409) setTimeout(() => conflict(d));
      else if (e.status === 410) deletedElsewhere(d);
      else if (e.status === 404) { d.cid = OF.newId(); d.base = 0; d.saved = false; d.pub = null; cache(d); setTimeout(() => push(d)); } // the id belongs to another account: take a new one
      else if (!e.status || e.status >= 500) { if (here()) setState('Offline · will save to your account'); clearTimeout(cloudTimer); cloudTimer = setTimeout(push, 15000); }
      else { if (here()) setState('Not saved to your account'); ONE.toast(e.message); }
      return false;
    }
  })();
  try { return await sending; } finally { sending = null; }
}
addEventListener('online', () => push());

/* the cached copy and the account's went different ways */
async function conflict(d){
  let theirs;
  try { theirs = await fetchForm(d.cid, d.id); } catch (e) { return ONE.toast(e.message); }
  if (OF.sig(theirs.form) === OF.sig(d.form)) { /* same content, only the version moved on */ }
  else {
    const id = OF.newId();
    const copy = Object.assign({}, d, { id, cid:id, title:titleOf(d) + ' (copy)', named:true, pub:null, saved:false, base:0, unsent:true, updated:Date.now() });
    cache(copy); push(copy);
    ONE.toast('This form was also changed on another device. Your version from here was kept as a copy.');
  }
  cache(theirs);
  if (d === doc) { doc = theirs; show(true); }
}
function deletedElsewhere(d){
  uncache(d.id);
  if (d === doc) { doc = blank(); show(); ONE.toast('That form was deleted on another device.'); }
}
async function fetchForm(cid, id){
  const r = await call('GET', `/api/forms/${cid}/draft`);
  const d = OF.doc({ id:id || cid, cid, title:r.title, named:r.named, form:r.form, pub:r.published ? { id:cid, open:r.open, live:r.live } : null, saved:true, base:r.updated, unsent:false, owner:email, created:r.created, updated:r.updated });
  cache(d, r.count);
  return d;
}

/* brings the list up to date and sends anything that has not reached the account yet */
let syncing = false;
async function sync(){
  if (!email || syncing) return;
  syncing = true;
  try {
    const asked = Date.now(), r = await call('GET', '/api/forms');
    OFLib.account(email);
    const changed = OFLib.merge(r.forms, email, asked);
    const m = entry(doc.id);
    if (doc.saved && !doc.unsent && !sending && (doc.sentAt || 0) < asked) {
      if (!m) deletedElsewhere(doc);
      else if (!m.base) { const id = doc.id; const d = await fetchForm(m.cid, id); if (doc.id === id && !doc.unsent) { doc = d; show(true); } }
    }
    if (changed && ONE.backstage.isOpen && ONE.backstage.isOpen()) ONE.backstage.show(ONE.backstage.current || 'home');
    const l = lib();
    for (const [id, x] of Object.entries(l.docs)) {
      if (id === doc.id || !OFLib.visible(l, x) || (x.saved && !x.unsent)) continue;
      const d = OF.doc(store.get('of-doc-' + id)); if (d && worthSaving(d)) await push(d);
    }
    if (doc.unsent) await push();
  } catch { /* offline: the cache stands */ }
  syncing = false;
}
addEventListener('focus', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden && sheet.offsetParent) sync(); }, 45000);

/* ---------- the account and the server ---------- */
const host = () => ONE.accountHost();
/* forms cached by the first version did not record whose they were, or their id in the account */
function adopt(){
  const l = lib(); let changed = false;
  for (const [id, m] of Object.entries(l.docs)) if (!m.cid) { const d = OF.doc(store.get('of-doc-' + id)); if (d) { Object.assign(m, { cid:d.cid, saved:d.saved, unsent:d.unsent, base:d.base }); changed = true; } }
  if (changed) OFLib.write(l);
}
function setAccount(next){
  if (next === email) return;
  const first = email === null;
  email = next;
  OFLib.account(email);
  if (email) {
    const m = entry(doc.id);
    if (doc.owner && doc.owner !== email) doc = blank();                       // someone else's form was on screen
    else if (!doc.owner && !doc.saved) doc.owner = email;                      // made before signing in: keep it
    if (m && m.saved && !doc.unsent && !store.get('of-doc-' + doc.id)) openSaved(doc.id);
    else show(!first);
    sync();
    if (doc.pub) loadResponses(true);
  } else { ONE.backstage.close(); show(); }
}
function watchAccount(tries = 0){
  if (dev()) return setAccount(dev().as);
  const h = host();
  if (!h || !h.onAccount) {
    if (ONE.embedded && tries < 60) return setTimeout(() => watchAccount(tries + 1), 250); // the shell is still loading its account code
    noHost = true; return setAccount('');
  }
  h.onAccount(a => { if (a) setAccount(a.email); else if (email) setAccount(''); });
  Promise.resolve(h.ready).then(async () => { if (!(await h.token())) setAccount(''); });
}
const siteOrigin = () => { try { const l = window.top.location; if (l.hostname === 'localhost') return l.origin; } catch {} return 'https://oeper.dev'; };
/* testing on this computer: localStorage['of-dev'] = {"api":"http://127.0.0.1:8788","as":"someone@example.com"} */
const dev = () => (siteOrigin() !== 'https://oeper.dev' && store.get('of-dev', null)) || null;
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
function paintSend(){ $('#sendLabel').textContent = doc.pub ? 'Send' : 'Publish'; paintCount(); }
function paintCount(){
  const n = doc.pub ? (entry(doc.id) || {}).answers || 0 : 0, c = $('#count');
  if (!n) { c.hidden = true; return; }
  if (c.textContent !== String(n) || c.hidden) { c.hidden = true; void c.offsetWidth; c.textContent = n; c.hidden = false; }
}
const signIn = () => { if (noHost) window.open('https://oeper.dev/one/#form', '_blank', 'noopener'); else host().signIn(); };
async function send(){
  if (!email) return signIn();
  if (!doc.form.items.some(i => OF.asks(i.type))) return ONE.toast('Add a question first.');
  const btn = $('[data-act="send"]'); btn.disabled = true;
  if (!doc.pub || !doc.pub.live || doc.unsent) {
    const was = !!doc.pub;
    clearTimeout(cloudTimer); save();
    if (await push(doc, true)) { if (!was && view !== 'questions') render(); }
    else if (!doc.pub) ONE.toast('Could not publish the form. Check your connection and try again.');
  }
  btn.disabled = false;
  if (doc.pub) sendDialog();
}
const linkRow = url => el('div', { class:'link' }, el('a', { href:url, target:'_blank', rel:'noopener', text:url.replace(/^https?:\/\//, '') }), el('button', { class:'btn tonal', html:`${icon('content_copy')}Copy`, onclick:() => ONE.copyText(url, 'Link copied.') }));
function openSwitch(after){
  const box = el('input', { type:'checkbox', 'aria-label':'Accepting responses' });
  box.checked = doc.pub.open;
  const word = el('span', { text:box.checked ? 'Accepting responses' : 'Not accepting responses' });
  box.onchange = async () => {
    box.disabled = true;
    try { await call('POST', `/api/forms/${doc.pub.id}/open`, { open:box.checked }); doc.pub.open = box.checked; save(); word.textContent = box.checked ? 'Accepting responses' : 'Not accepting responses'; after && after(); }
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
  ONE.modal({ title:'Unpublish this form?', icon:'link_off', width:440, body:'<p>The link stops working and every response is deleted. The form itself stays in your account. This cannot be undone.</p>', actions:[{ label:'Cancel' }, { label:'Unpublish', kind:'filled', on:async () => {
    try { await call('POST', `/api/forms/${doc.pub.id}/unpublish`); } catch (e) { return ONE.toast(e.message); }
    doc.pub = null; R = { ...R, id:'', data:null }; cache(doc, 0); paintSend(); restState(); render(); ONE.toast('The form is no longer published.');
  } }] });
}

/* ---------- drawing ---------- */
/* signed out, or a form still on its way from the account */
function gate(){
  if (email === null || opening) return el('section', { class:'card fixed' }, el('div', { class:'spin', role:'status', 'aria-label':opening ? 'Opening the form' : 'Checking your account' }));
  return empty('cloud', 'Sign in to use oneForm', 'Your forms and the answers people send are kept in your oeper.dev account, so they are on every device and only you can read them.',
    el('button', { class:'btn filled', html:noHost ? `${icon('open_in_new')}Open on oeper.dev` : `${icon('login')}Sign in`, onclick:signIn }));
}
function render(enter){
  sheet.style.setProperty('--accent', doc.form.accent);
  const locked = !email || !!opening;
  $$('#tabs [data-view]').forEach(b => { const on = b.dataset.view === view; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); b.disabled = locked; });
  $('#tools').classList.toggle('off', view !== 'questions' || locked);
  $('#docTitle').disabled = locked;
  $$('[data-act="preview"],[data-act="send"]').forEach(b => { b.disabled = locked; });
  sheet.innerHTML = '';
  if (locked) sheet.append(gate());
  else if (view === 'questions') { sheet.append(headCard()); doc.form.items.forEach(it => sheet.append(card(it))); }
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
  if (doc.pub) sheet.append(group('Published form', linkRow(linkOf(doc.pub.id)), el('div', { class:'setting' }, openSwitch(), el('button', { class:'btn outlined', html:`${icon('link_off')}Unpublish`, onclick:unpublish }))));
}

/* ---------- responses ---------- */
async function loadResponses(quiet){
  if (!doc.pub || !email) return;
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
      countIs(all.length);
      if (view === 'responses' && (changed || !quiet)) render();
    }
  } catch (e) {
    R.error = e.status === 404 ? 'The published form no longer exists, or belongs to another account.' : e.message;
    if (view === 'responses' && !quiet) render();
  } finally { R.loading = false; }
}
setInterval(() => { if (view === 'responses' && !document.hidden && sheet.offsetParent) loadResponses(true); }, 20000);
function countIs(n){ const l = lib(); if (l.docs[doc.id]) { l.docs[doc.id].answers = n; OFLib.write(l); } paintCount(); }

const empty = (ic, title, note, button) => el('section', { class:'card fixed empty' }, el('span', { class:'ms', text:ic }), el('h3', { text:title }), el('div', { text:note }), button || null);
function drawResponses(){
  if (!doc.pub) return sheet.append(empty('inbox', 'No responses yet', 'Publish the form and share its link to start collecting answers.', el('button', { class:'btn filled', html:`${icon('send')}Publish`, onclick:send })));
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
    try { await call('DELETE', `/api/forms/${doc.pub.id}/responses${rid ? '/' + rid : ''}`); R.data.responses = rid ? R.data.responses.filter(x => x.id !== rid) : []; countIs(R.data.responses.length); render(); }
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
/* draws the current form; keep = the same form refreshed, so stay where the person was */
function show(keep){
  if (!keep) { active = 'head'; view = 'questions'; work.scrollTop = 0; }
  else if (active !== 'head' && !itemById(active)) active = 'head';
  $('#docTitle').value = titleOf(); restState(); paintSend(); render(!keep);
}
function open(d){
  flush(); doc = d; opening = '';
  const l = lib(); if (l.docs[doc.id]) { l.current = doc.id; OFLib.write(l); }
  ONE.backstage.close(); show();
  if (doc.pub) loadResponses(true);
  if (doc.unsent) push();
}
async function openSaved(id){
  const d = OF.doc(store.get('of-doc-' + id));
  if (d) { d.id = id; return open(d); }
  const m = entry(id);
  if (!m || !m.cid) return ONE.toast('That form couldn’t be opened.');
  if (!email) return; // the sign-in card is showing; it opens once the account is known
  opening = id; ONE.backstage.close(); render(true);
  try { const got = await fetchForm(m.cid, id); if (opening === id) open(got); }
  catch (e) { if (opening !== id) return; opening = ''; if (e.status === 404) uncache(id); doc = blank(); show(); ONE.toast(e.status === 404 ? 'That form no longer exists.' : 'Couldn’t open that form. Check your connection and try again.'); }
}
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
  if (!email) return ONE.toast('Sign in to open a form.');
  const id = OF.newId();
  // a file is a copy of the form, not of the one in the account or of its published link
  Object.assign(d, { id, cid:id, pub:null, owner:email, saved:false, base:0, unsent:true, updated:Date.now() });
  if (!d.title) d.title = String(name || '').replace(/\.[^.]+$/, '');
  open(d); dirty(); ONE.toast(`Opened “${titleOf()}”.`);
}
$('#openInput').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) importText(await f.text(), f.name); });
async function drop(id){
  const m = entry(id); if (!m) return;
  while (sending) await sending;
  if (entry(id) && entry(id).saved) { try { await call('DELETE', '/api/forms/' + entry(id).cid); } catch (e) { if (e.status !== 404) return ONE.toast(e.message); } }
  uncache(id);
  if (doc.id === id) { clearTimeout(saveTimer); saveTimer = 0; clearTimeout(cloudTimer); doc = blank(); show(); }
  ONE.backstage.show(ONE.backstage.current || 'home');
}
function askDelete(id, m){
  const n = m.answers || 0;
  ONE.modal({ title:`Delete “${m.title || 'Untitled form'}”?`, width:460, body:`<p>It is removed from your account and every device.${m.live ? ` Its link stops working and its ${n} response${n === 1 ? ' is' : 's are'} deleted.` : ''} This cannot be undone.</p>`,
    actions:[{ label:'Cancel' }, { label:'Delete', kind:'filled', on:() => { drop(id); } }] });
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
  const l = lib();
  const list = email ? Object.entries(l.docs).filter(([, m]) => OFLib.visible(l, m) && (!q || (m.title || '').toLowerCase().includes(q.toLowerCase()))).sort((a, b) => b[1].updated - a[1].updated).slice(0, max) : [];
  if (!list.length) return el('p', { class:'home-empty', text:!email ? 'Sign in to see your forms.' : q ? 'No forms match that search.' : 'No forms yet. Start one above.' });
  return el('div', { class:'forms' }, list.map(([id, m]) => formRow(m.title || 'Untitled form', [m.live ? `Published · ${m.answers || 0} response${m.answers === 1 ? '' : 's'}` : 'Draft', fmtDate(m.updated)].join(' · '), () => openSaved(id), () => askDelete(id, m))));
}
const templates = () => el('div', { class:'tpls' }, OF.TEMPLATES.map(t => el('button', { html:`${icon(t.icon)}<span>${esc(t.name)}</span>`, onclick:() => newForm(t.id) })));
ONE.backstage([
  { id:'home', label:'Home', icon:'home', render:b => {
    const search = el('input', { placeholder:'Search your forms', 'aria-label':'Search your forms' }), holder = el('div');
    b.append(el('div', { class:'home-hero' }, el('h1', { text:'Make a form' }), el('label', { class:'home-search', html:icon('search') }, search)), templates(), el('h3', { text:'Your forms' }), holder);
    const draw = () => { holder.innerHTML = ''; holder.append(rows(search.value)); }; search.oninput = draw; draw(); sync(); } },
  { id:'open', label:'Open', icon:'folder_open', render:b => {
    b.append(el('h1', { text:'Open' }), el('div', { class:'bs-row' }, el('button', { class:'btn filled', html:`${icon('upload_file')}Open a .oneform file…`, onclick:() => $('#openInput').click() })), el('h3', { text:'Recent' }), rows('', 12)); } },
  { id:'export', label:'Export', icon:'ios_share', render:b => {
    const row = ([t, d, ic, fn]) => el('div', { class:'list-item' }, el('span', { class:'ms', text:ic }), el('span', { class:'grow', html:`<b>${t}</b><small>${d}</small>` }), el('button', { class:'btn filled', text:'Save', onclick:() => { ONE.backstage.close(); fn(); } }));
    b.append(el('h1', { text:'Export' }), el('div', { class:'list' }, ...[['oneForm file (.oneform)', 'The form itself, to edit again here or on another device.', 'data_object', () => ONE.download(fileName() + '.oneform', JSON.stringify({ v:1, id:doc.id, title:titleOf(), named:doc.named, form:doc.form, created:doc.created, updated:doc.updated }), 'application/json')], ['Responses (.csv)', 'One row a response, for any spreadsheet.', 'table_chart', () => { if (R.data) A.csv(); else loadResponses(true).then(A.csv); }]].map(row))); } },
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
  if (!email) return;
  if (mod && k === 's') { e.preventDefault(); save(); push().then(() => ONE.toast(doc.unsent ? 'Kept on this device. It will save to your account when you are back online.' : 'Saved to your account.')); }
  else if (mod && e.shiftKey && k === 'enter') { e.preventDefault(); addQuestion(); }
  else if (mod && k === 'p') { e.preventDefault(); openPreview(); }
});

/* ---------- boot ---------- */
adopt();
const wanted = ONE.pendingOpen() || lib().current;
doc = (wanted && OF.doc(store.get('of-doc-' + wanted))) || blank();
/* a form that is in the account but not cached here is fetched once the account is known */
if (wanted && doc.id !== wanted && entry(wanted)) doc = Object.assign(blank(), { id:wanted, cid:entry(wanted).cid, saved:true, unsent:false, owner:entry(wanted).owner || '' });
show();
watchAccount();
ONE.onOpenRequest = openSaved;
ONE.onNewRequest = () => newForm('blank');
