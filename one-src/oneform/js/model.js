/* oneForm: what a form is. Same shape the worker keeps (cf-ai-worker/src/forms.js). */
'use strict';
(() => {
const OF = window.OF = {};

OF.TYPES = {
  short:     { name:'Short answer',         icon:'short_text' },
  long:      { name:'Paragraph',            icon:'notes' },
  choice:    { name:'Multiple choice',      icon:'radio_button_checked' },
  checks:    { name:'Checkboxes',           icon:'check_box' },
  dropdown:  { name:'Drop-down',            icon:'arrow_drop_down_circle' },
  scale:     { name:'Linear scale',         icon:'linear_scale' },
  rating:    { name:'Rating',               icon:'star' },
  grid:      { name:'Multiple choice grid', icon:'grid_on' },
  checkgrid: { name:'Tick box grid',        icon:'apps' },
  date:      { name:'Date',                 icon:'calendar_today' },
  time:      { name:'Time',                 icon:'schedule' },
  title:     { name:'Title and description', icon:'title' },
  page:      { name:'Section',              icon:'splitscreen' },
};
OF.ACCENTS = ['#673ab7', '#3f51b5', '#1a73e8', '#00897b', '#43a047', '#f4511e', '#db4437', '#c2185b', '#6d4c41', '#546e7a'];
OF.SETTINGS = { collectEmail:false, oneResponse:false, progress:false, shuffle:false, another:true, quiz:false, showScore:true, showAnswers:false, confirm:'Your response has been recorded.' };
OF.asks = t => t !== 'title' && t !== 'page';
OF.hasOptions = t => t === 'choice' || t === 'checks' || t === 'dropdown';
OF.isGrid = t => t === 'grid' || t === 'checkgrid';
OF.gradable = t => t === 'choice' || t === 'checks' || t === 'dropdown' || t === 'short';

/* a regex alone would accept a missing id: it reads undefined as the word "undefined" */
const isId = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max && /^[\w-]+$/.test(v);
const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const strs = (v, max, len) => (Array.isArray(v) ? v : []).map(x => str(x, len)).slice(0, max);

/* one question, with everything its type needs */
OF.item = (type, from = {}) => {
  const t = OF.TYPES[type] ? type : 'choice';
  const it = { id:isId(from.id, 1, 24) ? from.id : ONE.uid() + ONE.uid().slice(0, 3), type:t, title:str(from.title, 500), desc:str(from.desc, 2000) };
  if (OF.asks(t)) it.required = !!from.required;
  if (OF.hasOptions(t)) { it.options = strs(from.options, 100, 300); if (!it.options.length) it.options = ['Option 1']; it.other = !!from.other && t !== 'dropdown'; it.shuffle = !!from.shuffle; }
  if (OF.isGrid(t)) { it.rows = strs(from.rows, 30, 200); it.cols = strs(from.cols, 15, 100); if (!it.rows.length) it.rows = ['Row 1']; if (!it.cols.length) it.cols = ['Column 1']; }
  if (t === 'scale') Object.assign(it, { min:num(from.min, 0, 1, 1), max:num(from.max, 2, 10, 5), minLabel:str(from.minLabel, 100), maxLabel:str(from.maxLabel, 100) });
  if (t === 'rating') it.max = num(from.max, 3, 10, 5);
  if (t === 'short') it.validate = ['email', 'number', 'url'].includes(from.validate) ? from.validate : '';
  if (OF.gradable(t)) { it.points = num(from.points, 0, 100, 0); it.answer = strs(from.answer, 100, 300); }
  return it;
};

OF.form = (from = {}) => {
  const s = from.settings || {}, seen = new Set();
  const items = (Array.isArray(from.items) ? from.items : []).slice(0, 100).filter(i => i && OF.TYPES[i.type]).map(i => OF.item(i.type, i));
  items.forEach(i => { while (seen.has(i.id)) i.id = ONE.uid(); seen.add(i.id); });
  const settings = {};
  Object.entries(OF.SETTINGS).forEach(([k, d]) => { settings[k] = typeof d === 'boolean' ? (s[k] === undefined ? d : !!s[k]) : str(s[k] ?? d, 1000); });
  return { v:1, title:str(from.title, 200), desc:str(from.desc, 4000), accent:/^#[0-9a-f]{6}$/i.test(from.accent) ? from.accent : OF.ACCENTS[0], items, settings };
};

/* the id a form has in the account (and in its public link) */
OF.newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9)))).replace(/\+/g, '-').replace(/\//g, '_');

/* a saved document, or one from a file or the account */
OF.doc = d => {
  if (!d || typeof d !== 'object' || !d.form || typeof d.form !== 'object') return null;
  const pub = d.pub && isId(d.pub.id, 8, 24) ? { id:d.pub.id, open:d.pub.open !== false, live:d.pub.live !== false } : null;
  const id = isId(d.id, 1, 40) ? d.id : OF.newId();
  const saved = !!(d.saved || pub);
  return { v:1, id, cid:isId(d.cid, 8, 24) ? d.cid : pub ? pub.id : isId(id, 8, 24) ? id : OF.newId(),
    title:str(d.title, 200), named:!!d.named, form:OF.form(d.form), pub,
    owner:str(d.owner, 200), saved, base:Number(d.base) || 0, unsent:!saved || !!d.unsent, sentAt:Number(d.sentAt) || 0,
    created:Number(d.created) || Date.now(), updated:Number(d.updated) || Date.now() };
};

/* a short fingerprint of a form, to tell whether the published copy is behind */
OF.sig = form => { const s = JSON.stringify(form); let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = (a * 33 ^ s.charCodeAt(i)) >>> 0; b = (b * 31 + s.charCodeAt(i)) >>> 0; } return a.toString(36) + b.toString(36) + s.length.toString(36); };

/* what goes to the worker: empty options and rows are dropped there, so number them here to keep what the person sees */
OF.outgoing = form => {
  const f = OF.form(form);
  const filled = (list, word) => list.map((x, i) => x.trim() || `${word} ${i + 1}`);
  f.items.forEach(it => { if (it.options) it.options = filled(it.options, 'Option'); if (it.rows) it.rows = filled(it.rows, 'Row'); if (it.cols) it.cols = filled(it.cols, 'Column'); });
  return f;
};

/* ---------- answers ---------- */
OF.answerText = (it, v) => {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return (it.rows || []).map((r, i) => v[i] === undefined ? '' : `${r}: ${[].concat(v[i]).join(', ')}`).filter(Boolean).join('; ');
  return String(v);
};
/* the responses as a table: one column a question, grids one a row */
OF.table = (form, responses) => {
  const cols = [];
  form.items.filter(i => OF.asks(i.type)).forEach(it => {
    if (OF.isGrid(it.type)) it.rows.forEach((r, ri) => cols.push({ name:`${it.title || 'Question'} [${r}]`, get:a => [].concat((a[it.id] || {})[ri] ?? []).join(', ') }));
    else cols.push({ name:it.title || 'Question', get:a => OF.answerText(it, a[it.id]) });
  });
  const email = responses.some(r => r.email), quiz = responses.some(r => r.max != null);
  const head = ['Time', ...(email ? ['Email'] : []), ...(quiz ? ['Score'] : []), ...cols.map(c => c.name)];
  const rows = responses.map(r => [new Date(r.at).toLocaleString(), ...(email ? [r.email || ''] : []), ...(quiz ? [r.max != null ? `${r.score} / ${r.max}` : ''] : []), ...cols.map(c => c.get(r.answers || {}))]);
  return [head, ...rows];
};
/* a cell a spreadsheet would read as a formula is written as plain text */
const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
OF.csv = table => '﻿' + table.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';

/* ---------- templates ---------- */
const q = (type, title, extra = {}) => Object.assign({ type, title }, extra);
OF.TEMPLATES = [
  { id:'blank', name:'Blank form', icon:'add', form:{ title:'Untitled form', items:[q('choice', '', { options:['Option 1'] })] } },
  { id:'contact', name:'Contact information', icon:'contact_page', form:{ title:'Contact information', items:[q('short', 'Name', { required:true }), q('short', 'Email', { required:true, validate:'email' }), q('short', 'Phone number'), q('long', 'Address'), q('long', 'Comments')] } },
  { id:'rsvp', name:'Party invite', icon:'celebration', form:{ title:'Party invite', desc:'Tell us if you are coming.', accent:'#c2185b', items:[q('short', 'Your name', { required:true }), q('choice', 'Can you come?', { required:true, options:['Yes, I’ll be there', 'Sorry, I can’t'] }), q('dropdown', 'How many guests are you bringing?', { options:['0', '1', '2', '3'] }), q('checks', 'What will you bring?', { options:['Food', 'Drinks', 'Dessert'], other:true })] } },
  { id:'feedback', name:'Event feedback', icon:'reviews', form:{ title:'Event feedback', desc:'Thanks for coming. What did you think?', accent:'#00897b', items:[q('rating', 'How was the event overall?', { required:true }), q('grid', 'Rate each part', { rows:['Talks', 'Venue', 'Food'], cols:['Poor', 'Fine', 'Good', 'Great'] }), q('scale', 'Would you come again?', { min:1, max:5, minLabel:'No', maxLabel:'Definitely' }), q('long', 'What should we change?')] } },
  { id:'quiz', name:'Blank quiz', icon:'quiz', form:{ title:'Untitled quiz', accent:'#1a73e8', settings:{ quiz:true, showAnswers:true }, items:[q('short', 'Your name', { required:true }), q('choice', 'What is 7 × 8?', { required:true, options:['54', '56', '64'], points:1, answer:['56'] })] } },
  { id:'order', name:'Order form', icon:'shopping_bag', form:{ title:'Order form', accent:'#f4511e', items:[q('short', 'Your name', { required:true }), q('checks', 'What would you like?', { required:true, options:['Item 1', 'Item 2', 'Item 3'] }), q('dropdown', 'Quantity', { options:['1', '2', '3', '4', '5'] }), q('date', 'When do you need it?'), q('long', 'Anything else?')] } },
];
})();
