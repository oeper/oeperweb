// Epic AI integrations across the site — one switch, OFF until someone turns it
// on (settings.html › "epic AI"). Everything that lets the AI touch other parts
// of the site (the one suite's AI assistant, attaching/saving one documents on
// ai.html, ...) checks aiFeaturesEnabled() first and does nothing otherwise.
//
// The switch is a per-browser preference (localStorage), like the theme.
//
// Also home to the small helpers those integrations share, so ai.html and the
// one suite's assistant read and write one documents the same way.
//
// This file is served with a long browser cache lifetime, so any content or
// behavior change needs its `?v=N` bumped on every
// `from './shared/ai-features.js?v=N'` import across the site (grep for it).

import { chatFetch } from './ai-provider.js?v=4';

export const AI_ENDPOINT = 'https://oeper-ai.oeper.workers.dev';
const KEY = 'oe-ai-features';

export function aiFeaturesEnabled() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function setAiFeaturesEnabled(on) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch {}
  window.dispatchEvent(new CustomEvent('oe-ai-features', { detail: !!on }));
}
// Fires when the switch changes in THIS tab (event above) or another one (storage).
export function onAiFeaturesChange(cb) {
  window.addEventListener('oe-ai-features', () => cb(aiFeaturesEnabled()));
  window.addEventListener('storage', e => { if (e.key === KEY) cb(aiFeaturesEnabled()); });
}

// ── Talking to the model without a chat UI (the one suite's assistant) ──
// Streams /api/chat and returns the final answer text. Reasoning goes through
// its own delta field (ignored here); any inline <think> block is stripped.
// An answer that stops part-way (the connection dropped, the model ran out of room) is continued automatically: the end of what arrived is sent back
// with "carry on", up to twice, and the pieces are joined. The server refuses any earlier message over 4000 characters, so only the tail goes back.
const BLOCK_KINDS = ['map', 'mapedit', 'notes', 'pageedit', 'pageadd', 'cards', 'quiz', 'highlight', 'mcq', 'site', 'cells', 'sheetedit', 'slides', 'slideedit', 'form', 'edit', 'append'];
const hasOpenBlock = t => BLOCK_KINDS.some(k => { const o = t.lastIndexOf('<<' + k), c = t.lastIndexOf('<</' + k); return o > -1 && /^<<[a-z]+[\s>]/.test(t.slice(o, o + 20)) && c < o; });
export async function askAI(messages, opts) {
  let r = await askOnce(messages, opts);
  let text = r.text;
  for (let n = 0; n < 2 && text.trim() && (r.truncated || hasOpenBlock(text)) && !(opts && opts.signal && opts.signal.aborted); n++) {
    if (opts && opts.onStatus) opts.onStatus('The answer stopped early. Continuing...');
    const tail = text.slice(-3600);
    const more = await askOnce([...messages, { role: 'assistant', content: tail }, { role: 'user', content: 'Your last answer was cut off. Carry on from exactly where it stopped, starting with the very next word. Do not repeat anything, do not apologise or explain, and if you were inside a <<block>> keep writing its content and close it properly.' }],
      opts && opts.onText ? { ...opts, onText: t => opts.onText(text + t) } : opts);
    if (!more.text.trim()) break;
    text += (/^\s*([-*#>|]|\d+[.)]|<<)/.test(more.text) ? '\n' : /\s$/.test(text) ? '' : ' ') + more.text;
    r = more;
  }
  if (opts && opts.onText && text) opts.onText(text);
  return text;
}
async function askOnce(messages, opts) {
  // the oeper.dev model, or the person's own provider when they set one up in settings (see ai-provider.js)
  const body = { messages, quiet: (opts && opts.onThinking) ? undefined : true };
  // a model picked by the person ({ key, token }), for normal answers only: the worker gives another model just to someone signed in, and counts it
  const pick = opts && opts.model;
  let headers;
  if (pick && body.quiet === undefined) { Object.assign(body, { model: pick.key, app: 'epicai', taskTools: false }); headers = { Authorization: 'Bearer ' + pick.token }; }
  const res = await chatFetch(AI_ENDPOINT, body, opts && opts.signal, headers);
  if (!res.ok || !res.body) {
    let msg = `Server error (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let text = '';
  let thinking = '';
  let sawDone = false, meta = null;
  // The callbacks redo work on the WHOLE text so far (stripping tags, parsing, drawing), so running them for every token made long
  // answers quadratic and froze the page. They run at most every 120 ms with the latest text, and once more at the end.
  const paced = fn => {
    if (!fn) return null;
    let last = 0, timer = null, latest;
    const fire = () => { timer = null; last = Date.now(); fn(latest()); };
    const f = get => { latest = get; const wait = 120 - (Date.now() - last); if (wait <= 0) fire(); else if (!timer) timer = setTimeout(fire, wait); };
    f.stop = () => { if (timer) { clearTimeout(timer); timer = null; } };
    return f;
  };
  const textOut = paced(opts && opts.onText), thinkOut = paced(opts && opts.onThinking);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (payload === '[DONE]') { sawDone = true; continue; }
      if (!payload) continue;
      try {
        const evt = JSON.parse(payload);
        if (evt.meta) { meta = evt.meta; continue; }
        if (evt.model && opts && opts.onModel) { opts.onModel(evt.model); continue; }
        if (evt.status && opts && opts.onStatus) { opts.onStatus(String(evt.status)); continue; }
        const delta = (evt.choices || [{}])[0].delta || {};
        const thought = delta.reasoning_content || delta.reasoning;
        if (thought) { thinking += thought; if (thinkOut) thinkOut(() => thinking); }
        if (delta.content) {
          text += delta.content;
          if (textOut) textOut(() => stripThinking(text));
        }
      } catch {}
    }
  }
  if (textOut) textOut.stop();
  if (thinkOut) thinkOut.stop();
  const out = stripThinking(text).trim();
  if (opts && opts.onText && out) opts.onText(out);
  // the oeper.dev worker ends every normal answer with a meta line and [DONE]; a stream that just stops was cut off
  const truncated = !!(meta ? (meta.finish === 'length' || meta.stalled) : !sawDone);
  return { text: out, truncated };
}
export function stripThinking(s) {
  return String(s).replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?<\/think>/, '').replace(/<think>[\s\S]*$/, '').trimStart();
}

// ── one documents (oneWord) as stored by the one suite in this origin's localStorage ──
// Same shape oneword/js/doc.js uses (W.newDoc + ow-lib bookkeeping), so a
// document made here opens in oneWord and syncs to the account like any other.
const uid = () => Math.random().toString(36).slice(2, 9);
export function listOneDocs() {
  let lib;
  try { lib = JSON.parse(localStorage.getItem('ow-lib') || 'null'); } catch { lib = null; }
  const docs = (lib && lib.docs) || {};
  return Object.entries(docs)
    .filter(([id]) => localStorage.getItem('ow-doc-' + id) !== null)
    .map(([id, m]) => ({ id, title: m.title || 'Untitled', updated: m.updated || 0, words: m.words || 0 }))
    .sort((a, b) => b.updated - a.updated);
}
export function readOneDocText(id) {
  let d;
  try { d = JSON.parse(localStorage.getItem('ow-doc-' + id) || 'null'); } catch { d = null; }
  if (!d) return null;
  return { title: d.title || 'Untitled', text: htmlToText(d.html || '') };
}
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  doc.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  doc.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,tr,blockquote,pre').forEach(b => b.append('\n'));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
// oneWord has no LaTeX/KaTeX: an equation is saved as plain readable Unicode in its own <span class="eq"> (same idea as the Android app's Latex.toText).
const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', m: 'ᵐ', x: 'ˣ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', k: 'ᵏ', p: 'ᵖ', t: 'ᵗ' };
const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', n: 'ₙ', x: 'ₓ', m: 'ₘ', t: 'ₜ', k: 'ₖ' };
const TEX_WORDS = { times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', infty: '∞', degree: '°', circ: '°', rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', in: '∈', cup: '∪', cap: '∩', angle: '∠', triangle: '△', therefore: '∴', ldots: '…', dots: '…', pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', Sigma: 'Σ', omega: 'ω', Omega: 'Ω', phi: 'φ', epsilon: 'ε', rho: 'ρ', tau: 'τ', eta: 'η', quad: ' ', qquad: ' ' };
export function latexToText(tex) {
  const script = (str, map, mark) => {
    const t = str.trim();
    return t && [...t].every(ch => map[ch]) ? [...t].map(ch => map[ch]).join('') : mark + (t.length > 1 ? '(' + t + ')' : t);
  };
  // a {...} group or a single token starting at i: [content, nextIndex]
  const group = (src, i) => {
    if (src[i] === '{') {
      let depth = 1, j = i + 1;
      while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      return [src.slice(i + 1, j - 1), j];
    }
    if (src[i] === '\\') { const m = /^\\[A-Za-z]+/.exec(src.slice(i)); const len = m ? m[0].length : 2; return [src.slice(i, i + len), i + len]; }
    return [src[i] || '', i + 1];
  };
  const wrap = a => (a.length > 1 && /[^\w.]/.test(a) ? '(' + a + ')' : a);
  const conv = src => {
    let out = '', i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\') {
        const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
        const name = m[1]; i += m[0].length;
        if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
          const [a, ia] = group(src, i); const [b, ib] = group(src, ia); i = ib;
          out += wrap(conv(a)) + '/' + wrap(conv(b));
        } else if (name === 'sqrt') {
          let root = '';
          if (src[i] === '[') { const e = src.indexOf(']', i); root = src.slice(i + 1, e); i = e + 1; }
          const [a, ia] = group(src, i); i = ia;
          const A = conv(a);
          const r = root === '' || root === '2' ? '√' : root === '3' ? '∛' : root === '4' ? '∜' : script(root, SUP, '') + '√';
          out += r + (A.length > 1 ? '(' + A + ')' : A);
        } else if (['text', 'mathrm', 'textbf', 'mathbf', 'operatorname', 'mathit'].includes(name)) {
          const [a, ia] = group(src, i); i = ia; out += conv(a);
        } else if (name === 'left' || name === 'right') {
          if (src[i] === '.') i++;
        } else if (name === ',' || name === ';' || name === ':' || name === ' ') {
          out += ' ';
        } else if (name === '!') {
          // thin negative space: nothing
        } else if (name.length === 1 && !/[A-Za-z]/.test(name)) {
          out += name;
        } else out += TEX_WORDS[name] !== undefined ? TEX_WORDS[name] : name;
      } else if (ch === '^' || ch === '_') {
        const [a, ia] = group(src, i + 1); i = ia;
        out += script(conv(a), ch === '^' ? SUP : SUB, ch);
      } else if (ch === '{') {
        const [a, ia] = group(src, i); i = ia; out += conv(a);
      } else if (ch === '}' || ch === '\n') { i++; }
      else { out += ch; i++; }
    }
    return out;
  };
  return conv(String(tex || '')).replace(/\s+/g, ' ').trim();
}
// Only structural/inline tags survive; everything else (scripts, styles, event
// handlers, the chat UI's wrappers) is dropped, keeping the text.
const KEEP = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'U', 'CODE', 'PRE', 'BLOCKQUOTE', 'BR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'A', 'HR']);
export function sanitizeForOne(html) {
  const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
  // KaTeX output (visual copy + MathML copy) would come out doubled once the tags are stripped: swap each formula for its readable text first
  doc.body.querySelectorAll('.katex').forEach(k => {
    const src = k.querySelector('annotation[encoding="application/x-tex"]');
    const eq = doc.createElement('span');
    eq.className = 'eq';
    eq.textContent = src ? latexToText(src.textContent) : (k.textContent || '');
    (k.closest('.katex-display') || k).replaceWith(eq);
  });
  const walk = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) continue;
      if (child.nodeType !== 1) { child.remove(); continue; }
      if (['SCRIPT', 'STYLE', 'BUTTON', 'SVG', 'IFRAME', 'OBJECT'].includes(child.tagName) || child.classList.contains('material-symbols-rounded')) { child.remove(); continue; }
      walk(child);
      if (child.tagName === 'SPAN' && child.className === 'eq') continue;
      if (!KEEP.has(child.tagName)) { child.replaceWith(...child.childNodes); continue; }
      for (const a of [...child.attributes]) {
        if (child.tagName === 'A' && a.name === 'href' && /^https?:/i.test(a.value)) continue;
        child.removeAttribute(a.name);
      }
      if (child.tagName === 'A') { child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noopener'); }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML.trim();
}
export function createWordDoc(title, html) {
  const id = uid();
  const now = Date.now();
  const d = {
    id, title: String(title || 'Document').slice(0, 120), html: html || '<p><br></p>', updated: now,
    meta: { author: 'epic AI', subject: '', tags: '', created: now },
    layout: { size: 'letter', orient: 'portrait', margin: 'normal', m: [96, 96, 96, 96], cols: 1, colRule: false, hyph: false },
    design: { set: 'office', colors: 'office', spacing: 'default', pageColor: '', watermark: '', border: '' },
    hf: { header: '', footer: '', first: false }, comments: {}, sources: [], versions: [], readonly: false, final: false, track: false,
  };
  localStorage.setItem('ow-doc-' + id, JSON.stringify(d));
  let lib;
  try { lib = JSON.parse(localStorage.getItem('ow-lib') || 'null'); } catch { lib = null; }
  lib = lib || { current: null, docs: {} };
  lib.docs = lib.docs || {};
  lib.docs[id] = { title: d.title, updated: now, words: (htmlToText(d.html).match(/\S+/g) || []).length };
  localStorage.setItem('ow-lib', JSON.stringify(lib));
  return id;
}
export const oneDocUrl = (id, app = 'word') => '/one#open=' + app + ':' + encodeURIComponent(id);

/* a draft invoice or quotation in oneInvoice, in the same shape the app writes (one-src/oneinvoice/js/model.js) */
export function createInvoice(data) {
  const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  const num = v => { const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '';
  let biz = read('ov-biz', null);
  if (!biz || !biz.profiles || !biz.profiles.length) { const id = 'p' + uid(); biz = { active: id, profiles: [{ id, currency: '$', taxRate: '0', invPrefix: 'INV-', quoPrefix: 'QUO-', invNext: 1, quoNext: 1, style: 'classic', accent: '#4f46e5' }] }; }
  const p = biz.profiles.find(x => x.id === biz.active) || biz.profiles[0];
  const lib = read('ov-lib', null) || { current: null, docs: {} };
  lib.docs = lib.docs || {};
  const type = data.type === 'quote' ? 'quote' : 'invoice', quote = type === 'quote';
  const pre = (quote ? p.quoPrefix : p.invPrefix) || (quote ? 'QUO-' : 'INV-'), key = quote ? 'quoNext' : 'invNext';
  let number = str(data.number, 40);
  if (!number) {
    const taken = new Set(Object.values(lib.docs).filter(m => m.type === type).map(m => m.number));
    let n = +p[key] || 1;
    do { number = pre + String(n++).padStart(4, '0'); } while (taken.has(number));
  }
  if (number.startsWith(pre)) { const n = parseInt(number.slice(pre.length), 10); if (n >= (+p[key] || 1)) p[key] = n + 1; }
  const date = day(data.date) || iso(new Date());
  const later = new Date(date + 'T12:00');
  later.setDate(later.getDate() + (parseInt(quote ? p.quoteDays : p.dueDays, 10) || (quote ? 30 : 14)));
  const c = data.client || {};
  const items = (Array.isArray(data.items) ? data.items : []).slice(0, 300).map(i => ({ d: str(i && i.d, 1000), q: str(i && i.q, 20).replace(/,/g, '') || '1', p: str(i && i.p, 20).replace(/[^\d.-]/g, '') }));
  if (!items.length) items.push({ d: '', q: '1', p: '' });
  const now = Date.now(), id = uid();
  const d = { id, type, number, profile: p.id, date, due: day(data.due) || iso(later),
    client: { name: str(c.name, 200), address: str(c.address, 600), email: str(c.email, 200), phone: str(c.phone, 60) },
    items, discount: num(data.discount) ? str(data.discount, 20) : '', discType: data.discType === 'flat' ? 'flat' : '%', taxRate: String(Math.max(0, Math.min(100, num(data.taxRate)))),
    notes: str(data.notes, 4000), status: 'Draft', cur: str(data.currency, 8) || p.currency || '$', look: { style: p.style || 'classic', accent: p.accent || '#4f46e5' },
    biz: { ...p, invNext: undefined, quoNext: undefined }, created: now, updated: now };
  d.title = number + (d.client.name ? ' · ' + d.client.name : '');
  const sub = items.reduce((a, i) => a + Math.round(num(i.q) * Math.round(num(i.p) * 100)), 0);
  const off = d.discType === 'flat' ? Math.min(Math.round(num(d.discount) * 100), sub) : Math.round(sub * Math.min(num(d.discount), 100) / 100);
  const total = sub - off + Math.round((sub - off) * num(d.taxRate) / 100);
  localStorage.setItem('ov-doc-' + id, JSON.stringify(d));
  lib.docs[id] = { title: d.title, updated: now, created: now, type, status: 'Draft', number, client: d.client.name, date, due: d.due, cur: d.cur, total };
  localStorage.setItem('ov-lib', JSON.stringify(lib));
  localStorage.setItem('ov-biz', JSON.stringify(biz));
  return { id, title: d.title, app: 'invoice' };
}
