/* oneInvoice — model: invoices and quotations (localStorage ov-lib / ov-doc-<id>), business profiles (ov-biz), clients (ov-clients).
   Money is worked out in integer cents. The Android apps (one, oneInvoice) read and write the same JSON. */
(() => {
'use strict';
const { store } = ONE;
const V = window.OV = {};

/* ---------- dates, numbers, money ---------- */
const pad2 = n => String(n).padStart(2, '0');
V.iso = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
V.today = () => V.iso(new Date());
V.addDays = (iso, n) => { const p = iso.split('-'); return V.iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); };
V.validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
V.DATE_FORMATS = ['D MMM YYYY', 'D MMMM YYYY', 'MMM D, YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD-MM-YYYY', 'DD.MM.YYYY', 'YYYY-MM-DD'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
V.showDate = (iso, fmt) => {
  if (!V.validDate(iso)) return '';
  const [y, ms, ds] = iso.split('-'), m = +ms, d = +ds; if (m < 1 || m > 12) return '';
  const dow = new Date(+y, m - 1, d).getDay();
  return String(fmt || V.DATE_FORMATS[0]).replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D/g, (t, lit) => {
    if (lit !== undefined) return lit;
    return ({ YYYY:y, YY:y.slice(2), MMMM:MONTHS[m - 1], MMM:MONTHS[m - 1].slice(0, 3), MM:pad2(m), M:String(m), dddd:DAYS[dow], ddd:DAYS[dow].slice(0, 3), DD:pad2(d), D:String(d) })[t];
  });
};
/* "1,234.50", "12,5" (decimal comma) and "-20" (credit) all work */
V.num = s => {
  if (typeof s === 'number') return isFinite(s) && s > 0 ? Math.min(s, 1e9) : 0;
  s = String(s ?? '').trim().replace(/\s/g, '');
  if (s.includes(',')) s = s.includes('.') || /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  const n = parseFloat(s); return !isFinite(n) || n < 0 ? 0 : Math.min(n, 1e9);
};
V.snum = s => typeof s === 'string' && s.trim().startsWith('-') ? -V.num(s.trim().slice(1)) : V.num(s);
V.cents = n => Math.round(n * 100);
V.money = (c, cur) => (c < 0 ? '-' : '') + (cur || '') + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
V.qty = q => String(Math.round(V.snum(q) * 10000) / 10000);
V.line = it => Math.round(V.snum(it.q) * V.cents(V.snum(it.p)));
V.calc = d => {
  const sub = (d.items || []).reduce((a, it) => a + V.line(it), 0);
  const dv = V.num(d.discount), disc = d.discType === 'flat' ? Math.min(V.cents(dv), sub) : Math.round(sub * Math.min(dv, 100) / 100);
  const base = sub - disc, rate = Math.min(V.num(d.taxRate), 100), tax = Math.round(base * rate / 100);
  return { sub, disc, base, rate, tax, total:base + tax };
};
V.STATUS = { invoice:['Draft', 'Sent', 'Paid'], quote:['Draft', 'Sent', 'Accepted', 'Declined'] };
V.effStatus = d => d.type === 'invoice' && d.status === 'Sent' && V.validDate(d.due) && d.due < V.today() ? 'Overdue' : d.status;

/* ---------- business profiles and clients ---------- */
const PROFILE_KEYS = ['name', 'address', 'phone', 'email', 'taxId', 'currency', 'taxLabel', 'taxRate', 'dueDays', 'quoteDays', 'invPrefix', 'quoPrefix', 'invNext', 'quoNext', 'terms', 'payInfo', 'dateFormat', 'logo', 'signature', 'letterhead', 'style', 'accent'];
V.newProfile = base => {
  const p = { id:'p' + ONE.uid(), name:'', address:'', phone:'', email:'', taxId:'', currency:'$', taxLabel:'Tax', taxRate:'0', dueDays:'14', quoteDays:'30',
    invPrefix:'INV-', quoPrefix:'QUO-', invNext:1, quoNext:1, terms:'', payInfo:'', dateFormat:'D MMM YYYY', logo:'', signature:'', letterhead:[], style:'classic', accent:'#4f46e5' };
  if (base) ['currency', 'taxLabel', 'taxRate', 'dueDays', 'quoteDays', 'dateFormat', 'invPrefix', 'quoPrefix', 'terms', 'style', 'accent'].forEach(k => p[k] = base[k]);
  return p;
};
const safeImg = u => typeof u === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(u);
V.cleanProfile = src => {
  const p = V.newProfile(); if (!src || typeof src !== 'object') return p;
  PROFILE_KEYS.forEach(k => { if (src[k] != null) p[k] = src[k]; });
  if (typeof src.id === 'string' && /^[\w-]{1,40}$/.test(src.id)) p.id = src.id;
  p.invNext = Math.max(1, parseInt(p.invNext, 10) || 1); p.quoNext = Math.max(1, parseInt(p.quoNext, 10) || 1);
  p.letterhead = Array.isArray(p.letterhead) ? p.letterhead.filter(safeImg) : [];
  if (!safeImg(p.logo)) p.logo = ''; if (!safeImg(p.signature)) p.signature = '';
  if (!['classic', 'modern', 'minimal'].includes(p.style)) p.style = 'classic';
  if (!/^#[0-9a-f]{6}$/i.test(p.accent)) p.accent = '#4f46e5';
  return p;
};
const biz = store.get('ov-biz', null);
V.profiles = biz && Array.isArray(biz.profiles) && biz.profiles.length ? biz.profiles.map(V.cleanProfile) : [V.newProfile()];
V.activeId = biz && V.profiles.some(p => p.id === biz.active) ? biz.active : V.profiles[0].id;
V.profile = () => V.profiles.find(p => p.id === V.activeId) || V.profiles[0];
V.saveProfiles = () => store.set('ov-biz', { active:V.activeId, profiles:V.profiles });
V.profName = p => (p.name || '').trim() || `Profile ${V.profiles.indexOf(p) + 1}`;
V.clients = store.get('ov-clients', []).filter(c => c && c.id && c.name);
V.saveClients = () => store.set('ov-clients', V.clients);
V.rememberClient = c => {
  const name = (c.name || '').trim(); if (!name) return;
  if (V.clients.some(x => x.profile === V.activeId && x.name.trim().toLowerCase() === name.toLowerCase())) return;
  V.clients.push({ id:ONE.uid(), profile:V.activeId, name, address:c.address || '', email:c.email || '', phone:c.phone || '' }); V.saveClients();
};

/* ---------- documents ---------- */
V.lib = store.get('ov-lib', null) || { current:null, docs:{} };
V.lib.docs = V.lib.docs || {};
V.nextNumber = type => {
  const p = V.profile(), pre = type === 'invoice' ? p.invPrefix : p.quoPrefix;
  let n = type === 'invoice' ? p.invNext : p.quoNext, s;
  const taken = new Set(Object.values(V.lib.docs).filter(m => m.type === type).map(m => m.number));
  do { s = pre + String(n).padStart(4, '0'); n++; } while (taken.has(s));
  return s;
};
V.dueFor = (type, from) => { const p = V.profile(), n = parseInt(type === 'invoice' ? p.dueDays : p.quoteDays, 10); return V.addDays(from, Math.max(0, isNaN(n) ? (type === 'invoice' ? 14 : 30) : n)); };
V.newDoc = (type = 'invoice') => {
  const p = V.profile();
  return { id:ONE.uid(), type, number:V.nextNumber(type), title:'', profile:p.id, date:V.today(), due:V.dueFor(type, V.today()),
    client:{ name:'', address:'', email:'', phone:'' }, items:[{ d:'', q:'1', p:'' }], discount:'', discType:'%', taxRate:String(p.taxRate || '0'),
    notes:p.terms || '', status:'Draft', cur:p.currency, look:{ style:p.style, accent:p.accent }, biz:null, created:Date.now(), updated:Date.now() };
};
const str = (v, n = 4000) => String(v ?? '').slice(0, n);
/* a document from a file, another device or epic AI: keep only what oneInvoice knows */
V.normalize = d => {
  if (!d || typeof d !== 'object' || !Array.isArray(d.items) || !(d.type === 'invoice' || d.type === 'quote')) return null;
  const out = V.newDoc(d.type);
  if (typeof d.id === 'string' && /^[\w-]{1,40}$/.test(d.id)) out.id = d.id;
  out.number = str(d.number, 40) || out.number; out.profile = str(d.profile, 40);
  out.date = V.validDate(d.date) ? d.date : out.date; out.due = V.validDate(d.due) ? d.due : '';
  const c = d.client || {}; out.client = { name:str(c.name, 200), address:str(c.address, 600), email:str(c.email, 200), phone:str(c.phone, 60) };
  out.items = d.items.filter(i => i && typeof i === 'object').slice(0, 500).map(i => {
    const it = { d:str(i.d, 1000), q:str(i.q ?? '1', 20), p:str(i.p, 20) };
    const imgs = (Array.isArray(i.imgs) ? i.imgs : []).concat(i.img || []).filter(safeImg); if (imgs.length) it.imgs = imgs;
    return it;
  });
  if (!out.items.length) out.items = [{ d:'', q:'1', p:'' }];
  out.discount = str(d.discount, 20); out.discType = d.discType === 'flat' ? 'flat' : '%'; out.taxRate = str(d.taxRate ?? '0', 10);
  out.notes = str(d.notes, 4000); out.status = V.STATUS[out.type].includes(d.status) ? d.status : 'Draft';
  out.cur = str(d.cur ?? out.cur, 8);
  const L = d.look || {}; out.look = { style:['classic', 'modern', 'minimal'].includes(L.style) ? L.style : out.look.style, accent:/^#[0-9a-f]{6}$/i.test(L.accent) ? L.accent : out.look.accent };
  if (Array.isArray(d.head)) out.head = d.head.filter(safeImg);
  out.biz = d.biz && typeof d.biz === 'object' ? V.cleanProfile(d.biz) : null;
  out.created = Number(d.created) || out.created; out.updated = Number(d.updated) || out.updated;
  return out;
};
/* the business printed on a document: the live profile on this device, else the copy saved inside the document */
V.bizOf = d => V.profiles.find(p => p.id === d.profile) || d.biz || V.profile();
V.titleOf = d => d.number + (d.client.name.trim() ? ' · ' + d.client.name.trim() : '');
V.metaOf = d => ({ title:V.titleOf(d), updated:d.updated, created:d.created, type:d.type, status:d.status, number:d.number, client:d.client.name, date:d.date, due:d.due, cur:d.cur, total:V.calc(d).total });
V.save = d => {
  d.title = V.titleOf(d); d.updated = Date.now();
  const p = V.profiles.find(x => x.id === d.profile);
  if (p) d.biz = Object.assign({}, p, { invNext:undefined, quoNext:undefined });
  if (!store.set('ov-doc-' + d.id, d)) return false;
  V.lib.docs[d.id] = V.metaOf(d); V.lib.current = d.id; store.set('ov-lib', V.lib);
  return true;
};
V.load = id => { const d = V.normalize(store.get('ov-doc-' + id)); if (d) d.id = id; return d; };
V.remove = id => { store.del('ov-doc-' + id); ONE.versions.purge('ov', id); delete V.lib.docs[id]; if (V.lib.current === id) V.lib.current = null; store.set('ov-lib', V.lib); };
/* when a brand new document takes the next automatic number, move the counter on */
V.takeNumber = d => {
  const p = V.profiles.find(x => x.id === d.profile); if (!p) return;
  const key = d.type === 'invoice' ? 'invNext' : 'quoNext', pre = d.type === 'invoice' ? p.invPrefix : p.quoPrefix;
  if (d.number.startsWith(pre)) { const n = parseInt(d.number.slice(pre.length), 10); if (n >= p[key]) { p[key] = n + 1; V.saveProfiles(); } }
};
/* outstanding / paid / overdue / open quotes, per currency symbol of the active profile */
V.stats = list => {
  const s = { out:0, paid:0, over:0, quotes:0 };
  list.forEach(m => {
    const st = V.effStatus(m);
    if (m.type === 'invoice' && (st === 'Sent' || st === 'Overdue')) s.out += m.total;
    if (m.type === 'invoice' && st === 'Overdue') s.over += m.total;
    if (m.type === 'invoice' && st === 'Paid') s.paid += m.total;
    if (m.type === 'quote' && st === 'Sent') s.quotes++;
  });
  return s;
};
/* a backup from Quick Invoice / oneInvoice for Android (or this app): profiles, clients and every document */
V.importBackup = o => {
  if (!o || !Array.isArray(o.docs)) return null;
  const src = Array.isArray(o.profiles) && o.profiles.length ? o.profiles : (o.settings ? [o.settings] : []);
  const map = {};
  src.forEach(p => {
    const q = V.cleanProfile(p);
    const blank = V.profiles.length === 1 && !V.profiles[0].name && !Object.keys(V.lib.docs).length;
    const i = V.profiles.findIndex(x => x.id === q.id);
    if (i >= 0) V.profiles[i] = q; else if (blank) { V.profiles = [q]; V.activeId = q.id; } else V.profiles.push(q);
    map[p.id || ''] = q.id;
  });
  V.saveProfiles();
  (o.clients || []).forEach(c => { if (c && c.id && c.name && !V.clients.some(x => x.id === c.id)) V.clients.push({ id:c.id, profile:map[c.profile] || V.activeId, name:c.name, address:c.address || '', email:c.email || '', phone:c.phone || '' }); });
  V.saveClients();
  let n = 0;
  o.docs.forEach(raw => {
    const d = V.normalize(raw); if (!d) return;
    d.profile = map[raw.profile] || V.activeId;
    const p = V.profiles.find(x => x.id === d.profile) || V.profile();
    if (!raw.look) d.look = { style:p.style, accent:p.accent };
    d.created = raw.created || d.created;
    if (V.save(d)) { n++; if (raw.updated) { d.updated = raw.updated; store.set('ov-doc-' + d.id, d); V.lib.docs[d.id].updated = raw.updated; } }
  });
  V.lib.current = null; store.set('ov-lib', V.lib);
  return n;
};
V.backup = () => ({ v:2, saved:Date.now(), active:V.activeId, profiles:V.profiles, clients:V.clients, docs:Object.keys(V.lib.docs).map(id => store.get('ov-doc-' + id)).filter(Boolean) });
})();
