/* oneForm: the form as the person filling it in sees it. Used by oeper.dev/form and by the preview inside oneForm
   (one-src/oneform), so both look and behave the same. Plain script: window.OneFill.
   The host page may set --of-bg, --of-card, --of-text, --of-muted, --of-line and --of-danger. */
(() => {
'use strict';

const CSS = `
.of{scroll-margin-top:84px;--of-a:#673ab7;--of-ink:color-mix(in srgb,var(--of-a) 62%,var(--of-text,#1f1f1f));max-width:660px;margin:0 auto;padding:16px 12px 40px;color:var(--of-text,#1f1f1f);font-family:"Google Sans","Roboto Flex",system-ui,sans-serif;font-size:14px;line-height:1.45;text-align:left}
.of *{box-sizing:border-box}
.of-card{background:var(--of-card,#fff);border:1px solid var(--of-line,#dadce0);border-radius:14px;padding:20px 22px;margin-bottom:12px;animation:ofIn .34s cubic-bezier(.2,0,0,1) both;transition:border-color .2s}
.of-head{border-top:10px solid var(--of-a)}
.of-head h1{font-size:30px;font-weight:600;line-height:1.2;margin:0 0 8px;overflow-wrap:anywhere}
.of-text{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--of-muted,#5f6368);margin:0}
.of-card h2{font-size:18px;font-weight:600;margin:0 0 6px;overflow-wrap:anywhere}
.of-q{font-size:16px;margin:0 0 4px;overflow-wrap:anywhere;white-space:pre-wrap}
.of-req{color:var(--of-danger,#d93025);margin-left:3px}
.of-pts{float:right;margin-left:10px;font-size:12px;color:var(--of-muted,#5f6368)}
.of-body{margin-top:14px}
.of-card.bad{border-color:var(--of-danger,#d93025);animation:ofShake .36s}
.of-err{color:var(--of-danger,#d93025);font-size:12.5px;margin-top:10px;animation:ofIn .2s both}
.of input[type=text],.of input[type=email],.of input[type=url],.of input[type=date],.of input[type=time],.of textarea,.of select{font:inherit;color:inherit;background:transparent;border:0;border-bottom:1px solid var(--of-line,#dadce0);padding:8px 2px;width:100%;max-width:100%;outline:0;transition:border-color .2s,box-shadow .2s;color-scheme:light dark}
.of input:focus,.of textarea:focus,.of select:focus{border-bottom-color:var(--of-a);box-shadow:0 1px 0 var(--of-a)}
.of input[type=date],.of input[type=time],.of select{width:auto;min-width:200px}
.of select{border:1px solid var(--of-line,#dadce0);border-radius:8px;padding:10px 12px}
.of option{background:var(--of-card,#fff);color:var(--of-text,#1f1f1f)}
.of textarea{resize:none;overflow:hidden;min-height:38px}
.of-opt{display:flex;align-items:center;gap:12px;padding:7px 4px;border-radius:8px;cursor:pointer;transition:background .15s;overflow-wrap:anywhere}
.of-opt:hover{background:color-mix(in srgb,var(--of-a) 8%,transparent)}
.of-opt input,.of-grid input{width:19px;height:19px;margin:0;flex:none;accent-color:var(--of-a);cursor:pointer}
.of-opt input[type=text]{width:auto;height:auto;flex:1;padding:2px}
.of-clear{display:block;margin:8px 0 0 auto;background:none;border:0;color:var(--of-muted,#5f6368);font:inherit;font-size:12.5px;cursor:pointer;padding:4px 8px;border-radius:6px}
.of-scale{display:flex;align-items:flex-end;gap:6px;overflow-x:auto;padding-bottom:4px}
.of-scale>span{color:var(--of-muted,#5f6368);padding:0 6px 4px;max-width:120px}
.of-scale label{display:flex;flex-direction:column;align-items:center;gap:8px;min-width:36px;cursor:pointer}
.of-scale input{width:19px;height:19px;margin:0;accent-color:var(--of-a)}
.of-stars{display:flex;flex-wrap:wrap;gap:4px}
.of-stars button{background:none;border:0;padding:2px 4px;font-size:32px;line-height:1;cursor:pointer;color:var(--of-line,#dadce0);transition:color .15s,transform .18s cubic-bezier(.34,1.56,.64,1)}
.of-stars button.on{color:var(--of-ink)}
.of-stars button:hover{transform:scale(1.18)}
.of-grid{overflow-x:auto}
.of-grid table{border-collapse:collapse;min-width:100%}
.of-grid th,.of-grid td{padding:9px 10px;text-align:center;font-weight:400}
.of-grid tbody th{text-align:left;overflow-wrap:anywhere}
.of-grid tbody tr:nth-child(odd){background:color-mix(in srgb,var(--of-a) 6%,transparent)}
.of-nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:4px}
.of-btn{font:600 14px "Google Sans",system-ui,sans-serif;border-radius:999px;padding:10px 22px;cursor:pointer;border:1px solid var(--of-line,#dadce0);background:var(--of-card,#fff);color:var(--of-ink);transition:transform .18s cubic-bezier(.34,1.56,.64,1),filter .15s}
.of-btn.main{background:var(--of-a);border-color:var(--of-a);color:#fff}
.of-btn:hover{filter:brightness(1.06)}
.of-btn:active{transform:scale(.95)}
.of-btn:disabled{opacity:.55;cursor:default}
.of-grow{flex:1}
.of-bar{width:120px;height:6px;border-radius:9px;background:var(--of-line,#dadce0);overflow:hidden}
.of-bar i{display:block;height:100%;background:var(--of-a);transition:width .4s cubic-bezier(.2,0,0,1)}
.of-small{font-size:12.5px;color:var(--of-muted,#5f6368)}
.of-score{font-size:34px;font-weight:700;color:var(--of-ink);margin:12px 0 0}
.of-mark{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--of-line,#dadce0)}
.of-mark b{font-weight:600}.of-mark .y{color:#188038}.of-mark .n{color:var(--of-danger,#d93025)}
.of-link{background:none;border:0;padding:0;margin-top:14px;color:var(--of-ink);font:inherit;text-decoration:underline;cursor:pointer}
@keyframes ofIn{from{opacity:0;transform:translateY(10px)}}
@keyframes ofShake{0%,100%{transform:none}25%{transform:translateX(-7px)}50%{transform:translateX(6px)}75%{transform:translateX(-3px)}}
@media(max-width:480px){.of-card{padding:16px}.of-head h1{font-size:25px}}
@media(prefers-reduced-motion:reduce){.of *{animation:none!important;transition:none!important}}
`;

const el = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach(c => c != null && c !== false && e.append(c));
  return e;
};
const shuffled = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const asks = it => it.type !== 'title' && it.type !== 'page';
const empty = v => v === undefined || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && v !== null && !Array.isArray(v) && !Object.keys(v).length);

function problem(it, v) {
  if (it.required && (empty(v) || (typeof v === 'string' && !v.trim()))) return 'This question needs an answer.';
  if (it.required && (it.type === 'grid' || it.type === 'checkgrid') && it.rows.some((r, i) => empty((v || {})[i]))) return 'Answer every row.';
  if (empty(v) || it.type !== 'short') return '';
  const t = String(v).trim();
  if (it.validate === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return 'Enter an email address.';
  if (it.validate === 'number' && !Number.isFinite(Number(t))) return 'Enter a number.';
  if (it.validate === 'url' && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(t)) return 'Enter a web address starting with http.';
  return '';
}

/* opt: submit(answers) -> { ok, message, another, score, max, marks } or { error, item }; preview: nothing is sent; note: a line under the header */
function mount(box, form, opt = {}) {
  if (!document.getElementById('of-css')) document.head.append(el('style', { id: 'of-css', text: CSS }));
  const settings = form.settings || {};
  const pages = [{ head: null, items: [] }];
  form.items.forEach(it => { if (it.type === 'page') pages.push({ head: it, items: [] }); else pages[pages.length - 1].items.push(it); });
  if (settings.shuffle) pages.forEach(p => { p.items = shuffled(p.items); });
  const order = new Map(); // option order stays put while the person moves between pages
  const optionsOf = it => { if (!order.has(it.id)) order.set(it.id, it.shuffle ? shuffled(it.options) : it.options); return order.get(it.id); };
  let answers = {}, page = 0, busy = false, cards = new Map();

  const root = el('div', { class: 'of' });
  root.style.setProperty('--of-a', form.accent || '#673ab7');
  box.innerHTML = '';
  box.append(root);

  const set = (it, v) => {
    if (empty(v)) delete answers[it.id]; else answers[it.id] = v;
    const c = cards.get(it.id);
    if (c && c.classList.contains('bad')) { c.classList.remove('bad'); c.querySelector('.of-err')?.remove(); }
  };
  const flag = (it, text) => {
    const c = cards.get(it.id);
    if (!c) return;
    c.querySelector('.of-err')?.remove();
    c.classList.remove('bad'); void c.offsetWidth; c.classList.add('bad');
    c.append(el('div', { class: 'of-err', role: 'alert', text }));
  };

  function input(it) {
    const v = answers[it.id];
    if (it.type === 'short') return el('input', { type: it.validate === 'email' ? 'email' : it.validate === 'url' ? 'url' : 'text', inputmode: it.validate === 'number' ? 'decimal' : null, value: v || '', maxlength: 1000, placeholder: 'Your answer', 'aria-label': it.title, oninput: e => set(it, e.target.value) });
    if (it.type === 'long') {
      const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
      const t = el('textarea', { rows: 1, maxlength: 5000, placeholder: 'Your answer', 'aria-label': it.title, oninput: e => { grow(e.target); set(it, e.target.value); } });
      t.value = v || '';
      setTimeout(() => grow(t));
      return t;
    }
    if (it.type === 'choice' || it.type === 'checks') {
      const many = it.type === 'checks', wrap = el('div', { role: many ? 'group' : 'radiogroup', 'aria-label': it.title });
      const ownValue = () => (many ? (v || []).find(x => !it.options.includes(x)) : v && !it.options.includes(v) ? v : undefined);
      let other, otherText;
      const read = () => {
        const picked = [...wrap.querySelectorAll('input[data-o]:checked')].map(i => i.value);
        if (other && other.checked && otherText.value.trim()) picked.push(otherText.value.trim());
        set(it, many ? picked : picked[0]);
      };
      optionsOf(it).forEach(o => {
        const i = el('input', { type: many ? 'checkbox' : 'radio', name: 'of-' + it.id, value: o, 'data-o': true, onchange: read });
        i.checked = many ? (v || []).includes(o) : v === o;
        wrap.append(el('label', { class: 'of-opt' }, i, el('span', { text: o })));
      });
      if (it.other) {
        other = el('input', { type: many ? 'checkbox' : 'radio', name: 'of-' + it.id, value: '', 'aria-label': 'Other', onchange: () => { read(); if (other.checked) otherText.focus(); } });
        otherText = el('input', { type: 'text', maxlength: 500, 'aria-label': 'Your own answer', oninput: () => { other.checked = !!otherText.value; read(); } });
        const own = ownValue();
        if (own) { other.checked = true; otherText.value = own; }
        wrap.append(el('label', { class: 'of-opt' }, other, el('span', { text: 'Other:' }), otherText));
      }
      if (!many && !it.required) wrap.append(el('button', { type: 'button', class: 'of-clear', text: 'Clear selection', onclick: () => { wrap.querySelectorAll('input[type=radio]').forEach(i => { i.checked = false; }); if (otherText) otherText.value = ''; set(it, undefined); } }));
      return wrap;
    }
    if (it.type === 'dropdown') {
      const s = el('select', { 'aria-label': it.title, onchange: e => set(it, e.target.value) }, el('option', { value: '', text: 'Choose' }), optionsOf(it).map(o => el('option', { value: o, text: o })));
      s.value = v || '';
      return s;
    }
    if (it.type === 'scale') {
      const row = el('div', { class: 'of-scale', role: 'radiogroup', 'aria-label': it.title }, it.minLabel && el('span', { text: it.minLabel }));
      for (let n = it.min; n <= it.max; n++) {
        const i = el('input', { type: 'radio', name: 'of-' + it.id, value: n, onchange: () => set(it, n) });
        i.checked = v === n;
        row.append(el('label', {}, el('span', { text: String(n) }), i));
      }
      if (it.maxLabel) row.append(el('span', { text: it.maxLabel }));
      return row;
    }
    if (it.type === 'rating') {
      const row = el('div', { class: 'of-stars', role: 'radiogroup', 'aria-label': it.title });
      const paint = n => [...row.children].forEach((b, i) => { b.classList.toggle('on', i < n); b.setAttribute('aria-checked', String(i + 1 === n)); });
      for (let n = 1; n <= it.max; n++) row.append(el('button', { type: 'button', role: 'radio', 'aria-label': n + ' of ' + it.max, text: '★', onclick: () => { const next = answers[it.id] === n ? 0 : n; set(it, next || undefined); paint(next); } }));
      paint(v || 0);
      return row;
    }
    if (it.type === 'grid' || it.type === 'checkgrid') {
      const many = it.type === 'checkgrid';
      const read = () => {
        const out = {};
        it.rows.forEach((r, ri) => { const picked = [...tb.rows[ri].querySelectorAll('input:checked')].map(i => i.value); if (picked.length) out[ri] = many ? picked : picked[0]; });
        set(it, out);
      };
      const tb = el('tbody', {}, it.rows.map((r, ri) => el('tr', {}, el('th', { scope: 'row', text: r }), it.cols.map(c => {
        const i = el('input', { type: many ? 'checkbox' : 'radio', name: `of-${it.id}-${ri}`, value: c, 'aria-label': r + ': ' + c, onchange: read });
        i.checked = many ? ((v || {})[ri] || []).includes(c) : (v || {})[ri] === c;
        return el('td', {}, i);
      }))));
      return el('div', { class: 'of-grid' }, el('table', {}, el('thead', {}, el('tr', {}, el('td'), it.cols.map(c => el('th', { scope: 'col', text: c })))), tb));
    }
    return el('input', { type: it.type === 'time' ? 'time' : 'date', value: v || '', 'aria-label': it.title, oninput: e => set(it, e.target.value) });
  }

  const header = () => el('div', { class: 'of-card of-head' }, el('h1', { text: form.title }), form.desc && el('p', { class: 'of-text', text: form.desc }),
    opt.note && el('p', { class: 'of-small', text: opt.note }),
    form.items.some(i => i.required) && el('p', { class: 'of-req of-small', text: '* Required' }));

  function draw(scroll) {
    root.innerHTML = '';
    cards = new Map();
    const p = pages[page];
    if (page === 0) root.append(header());
    else root.append(el('div', { class: 'of-card of-head' }, el('h2', { text: p.head.title || form.title }), p.head.desc && el('p', { class: 'of-text', text: p.head.desc })));
    p.items.forEach((it, i) => {
      const card = el('div', { class: 'of-card' });
      card.style.animationDelay = Math.min(i + 1, 8) * 45 + 'ms';
      if (it.type === 'title') card.append(el('h2', { text: it.title }), it.desc ? el('p', { class: 'of-text', text: it.desc }) : '');
      else card.append(el('p', { class: 'of-q' }, it.points ? el('span', { class: 'of-pts', text: it.points + (it.points === 1 ? ' point' : ' points') }) : null, it.title || 'Question', it.required && el('span', { class: 'of-req', text: '*', title: 'Required' })),
        it.desc ? el('p', { class: 'of-text of-small', text: it.desc }) : '', el('div', { class: 'of-body' }, input(it)));
      cards.set(it.id, card);
      root.append(card);
    });
    const last = page === pages.length - 1;
    const go = el('button', { type: 'button', class: 'of-btn main', text: last ? 'Submit' : 'Next', onclick: () => (last ? send() : turn(1)) });
    root.append(el('div', { class: 'of-nav' },
      page > 0 && el('button', { type: 'button', class: 'of-btn', text: 'Back', onclick: () => { page--; draw(true); } }),
      go,
      el('span', { class: 'of-grow' }),
      settings.progress && pages.length > 1 && el('div', { class: 'of-bar', role: 'progressbar', 'aria-valuenow': page + 1, 'aria-valuemax': pages.length }, el('i', { style: `width:${((page + 1) / pages.length) * 100}%` })),
      settings.progress && pages.length > 1 && el('span', { class: 'of-small', text: `Page ${page + 1} of ${pages.length}` }),
      el('button', { type: 'button', class: 'of-clear', text: 'Clear form', onclick: e => { const b = e.target; if (b.dataset.sure) { answers = {}; page = 0; draw(true); } else { b.dataset.sure = '1'; b.textContent = 'Tap again to clear'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Clear form'; }, 3000); } } })));
    if (scroll) root.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function check() {
    let first = null;
    pages[page].items.filter(asks).forEach(it => { const why = problem(it, answers[it.id]); if (why) { flag(it, why); first = first || it; } });
    if (first) cards.get(first.id).scrollIntoView({ block: 'center', behavior: 'smooth' });
    return !first;
  }
  function turn(step) { if (!check()) return; page += step; draw(true); }

  async function send() {
    if (busy || !check()) return;
    const btn = root.querySelector('.of-btn.main');
    busy = true; btn.disabled = true; btn.textContent = 'Sending…';
    let r;
    try { r = opt.preview ? { ok: true, message: settings.confirm || 'Your response has been recorded.', another: true, preview: true } : await opt.submit(answers); }
    catch { r = { error: 'That did not send. Check your connection and try again.' }; }
    busy = false; btn.disabled = false; btn.textContent = 'Submit';
    if (!r.ok) {
      const it = r.item && form.items.find(i => i.id === r.item);
      if (it) { const at = pages.findIndex(p => p.items.includes(it)); if (at >= 0 && at !== page) { page = at; draw(); } flag(it, r.error); cards.get(it.id).scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      root.querySelector('.of-fail')?.remove();
      root.append(el('div', { class: 'of-err of-fail', role: 'alert', text: r.error || 'That did not send.' }));
      return;
    }
    done(r);
  }

  function done(r) {
    root.innerHTML = '';
    const card = el('div', { class: 'of-card of-head' }, el('h1', { text: form.title }), el('p', { class: 'of-text', text: r.message }));
    if (r.preview) card.append(el('p', { class: 'of-small', text: 'This was a preview: nothing was sent.' }));
    if (r.max != null) {
      card.append(el('p', { class: 'of-score', text: `${r.score} / ${r.max}` }));
      (r.marks || []).forEach(m => {
        const it = form.items.find(i => i.id === m.id);
        if (!it) return;
        card.append(el('div', { class: 'of-mark' }, el('span', { class: m.ok ? 'y' : 'n', text: m.ok ? '✓' : '✗' }),
          el('div', {}, el('b', { text: it.title || 'Question' }), m.answer && !m.ok && el('div', { class: 'of-small', text: 'Right answer: ' + m.answer.join(', ') }))));
      });
    }
    if (r.another) card.append(el('button', { type: 'button', class: 'of-link', text: 'Submit another response', onclick: () => { answers = {}; page = 0; order.clear(); draw(true); } }));
    root.append(card);
    root.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  draw();
}

window.OneFill = { mount };
})();
