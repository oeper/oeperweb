/* oneInvoice — reading an invoice out of plain lines of text (cells split by tabs), with no AI and nothing sent anywhere.
   The Android app has the same rules in onekit/invoice/.../ReadRules.kt: change both together. */
(() => {
'use strict';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad2 = n => String(n).padStart(2, '0');
const isoOf = (y, m, d) => { y = +y; if (y < 100) y += 2000; m = +m; d = +d; return m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1990 && y < 2100 ? `${y}-${pad2(m)}-${pad2(d)}` : ''; };

/* every date written in a line */
function datesIn(s){
  const out = [];
  let m;
  const iso = /\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/g;
  while ((m = iso.exec(s))) out.push(isoOf(m[1], m[2], m[3]));
  const dmy = /(?<![\d/.-])(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d|\d\d)(?![\d/.-])/g;
  while ((m = dmy.exec(s))) out.push(+m[2] > 12 ? isoOf(m[3], m[1], m[2]) : isoOf(m[3], m[2], m[1]));
  const dMy = /\b(\d{1,2})(?:st|nd|rd|th)?[ -](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?[ -](20\d\d|\d\d)\b/gi;
  while ((m = dMy.exec(s))) out.push(isoOf(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]));
  const Mdy = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (20\d\d)\b/gi;
  while ((m = Mdy.exec(s))) out.push(isoOf(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]));
  return out.filter(Boolean);
}

const CURRENCY = /^(rm|myr|us\$|s\$|hk\$|a\$|\$|€|£|¥|₹|usd|sgd|eur|gbp|cny|rmb)$/i;
const NUMBER = /^-?\(?(?:rm|myr|us\$|s\$|hk\$|a\$|\$|€|£|¥|₹)?-?\d[\d,]*(?:\.\d+)?\)?$/i;
const valueOf = t => {
  let s = t.replace(/[^\d.,()-]/g, '');
  const neg = s.startsWith('-') || s.startsWith('(');
  s = s.replace(/[()-]/g, '');
  if (/,\d{2}$/.test(s) && !s.includes('.')) s = s.replace(/,(\d{2})$/, '.$1');
  const n = parseFloat(s.replace(/,/g, ''));
  return isFinite(n) ? (neg ? -n : n) : null;
};
const isMoney = t => /\.\d{2}\)?$|^\D*(rm|\$|€|£|¥|₹)/i.test(t);
/* the last amount on a line, for totals */
const lastAmount = s => { const t = s.split(/[\s\t]+/).filter(x => NUMBER.test(x)); return t.length ? valueOf(t[t.length - 1]) : null; };
const near = (a, b) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 0.0005);
const round2 = n => Math.round(n * 100) / 100;
const text = n => String(round2(n));

const HEAD_WORDS = /\b(description|item|items|particulars|details|product|service)\b/i;
const HEAD_COLS = /\b(qty|quantity|price|amount|rate|total|unit)\b/i;
const SUMMARY = /^\W*(sub\s*-?\s*total|total|grand total|amount due|balance|net total|total due|total amount|total payable)\b|\b(grand total|amount due|balance due|total due|total payable)\b/i;
const SKIP = /\b(sub\s*-?\s*total|total|tax|sst|gst|vat|discount|balance|amount due|paid|change|rounding|deposit received|tel|phone|fax|reg(istration)? no|account|bank|swift|iban)\b/i;

/* "Espresso machine service   2   450.00   900.00" -> {d, q, p} */
function itemOf(line, hasAmountColumn, inTable){
  if (datesIn(line).length && !inTable) return null;
  let tokens = line.split(/[\s\t]+/).filter(Boolean);
  if (tokens.length < 2) return null;
  const nums = [];
  let money = false;
  while (tokens.length) {
    const t = tokens[tokens.length - 1], prev = tokens[tokens.length - 2] || '';
    if (nums.length === 3 && !CURRENCY.test(t)) break;
    if (NUMBER.test(t)) { nums.unshift(valueOf(t)); if (isMoney(t)) money = true; tokens.pop(); }
    else if (CURRENCY.test(t)) { money = true; tokens.pop(); }
    else if (/^[x×@*]$/i.test(t) || /^\d+(\.\d+)?%$/.test(t) || /^(pcs?|units?|hrs?|hours?|ea|each|nos?|sets?|kg|box(es)?|lot|days?)\.?$/i.test(t) && nums.length && NUMBER.test(prev)) tokens.pop();
    else break;
  }
  if (!nums.length || (!inTable && !money)) return null;
  /* "(carton of 1000)" under an item is more of its name, not another item */
  if (inTable && !money && nums.length < 2 && !line.includes('\t')) return null;
  /* a bare row number at the start ("1. Widget", "2<tab>Widget") is not part of the name */
  let d = tokens.join(' ').replace(/^\d{1,3}[.)]\s+/, '');
  if (tokens.length > 1 && /^\d{1,2}$/.test(tokens[0]) && line.startsWith(tokens[0] + '\t')) d = tokens.slice(1).join(' ');
  let q = null;
  const lead = d.match(/^(\d+(?:\.\d+)?)\s*[x×]\s+(.*)$/i);
  if (lead) { q = +lead[1]; d = lead[2]; }
  d = d.replace(/(\s+[x×@*])+$/i, '').replace(/[\s:|–—-]+$/, '').trim();
  if (!d || !/\p{L}/u.test(d)) return null;
  let p = null;
  const n = nums.slice(-3);
  if (q !== null) p = n.length > 1 ? n[n.length - 2] : n[0] / (q || 1);
  else if (n.length === 3 && near(n[0] * n[1], n[2])) { q = n[0]; p = n[1]; }
  else if (n.length === 3 && near(n[1] * n[0], n[2])) { q = n[1]; p = n[0]; }
  else if (n.length === 3) { q = n[1]; p = q ? n[2] / q : n[2]; }
  else if (n.length === 2) {
    const [a, b] = n;
    if (near(a, b)) { q = 1; p = b; }
    else if (Number.isInteger(a) && a > 0 && a < 1000) { q = a; p = hasAmountColumn ? b / a : b; }
    else if (a > 0 && b > a && near(Math.round(b / a) * a, b)) { q = Math.round(b / a); p = a; }
    else { q = 1; p = b; }
  } else { q = 1; p = n[0]; }
  if (!inTable && !money) return null;
  return { d, q:text(q), p:text(p) };
}

const LABELS = /^\s*(bill(?:ed)?\s*to|invoice(?:d)?\s*to|sold\s*to|ship\s*to|quot(?:e|ation)\s*(?:to|for)|prepared\s*for|customer|client|attention|attn|to)\b\s*[:.]?\s*/i;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const PHONE = /(?:\+?\d[\d\s().-]{5,}\d)/;

function clientOf(lines, tableAt){
  const c = { name:'', address:'', email:'', phone:'' };
  for (let i = 0; i < lines.length; i++) {
    const cells = lines[i].split('\t');
    const col = cells.findIndex(x => LABELS.test(x) && (!/^\s*to\b/i.test(x) || /^\s*to\s*[:.]|^\s*to\s*$/i.test(x)));
    if (col < 0) continue;
    const block = [];
    let same = cells[col].replace(LABELS, '').trim(), at = col;
    /* a spreadsheet keeps the name in the next cell along */
    if (!same && cells[col + 1] && !datesIn(cells[col + 1]).length && !/^(date|due|invoice|no\.)/i.test(cells[col + 1])) { same = cells[col + 1].trim(); at = col + 1; }
    if (same) block.push(same);
    for (let k = i + 1; k < lines.length && k <= i + 7 && block.length < 6; k++) {
      if (k === tableAt || (HEAD_WORDS.test(lines[k]) && HEAD_COLS.test(lines[k]))) break;
      const part = lines[k].split('\t');
      const v = (part[Math.min(col, part.length - 1)] || '').trim();
      if (!v) break;
      if (/^(invoice|quotation|date|due|no\.|ref|terms|payment|valid|total)\b/i.test(v) || SUMMARY.test(v) || /\d\.\d{2}(?!\d)/.test(lines[k]) && col === 0 && part.length === 1) break;
      block.push(v);
    }
    if (!block.length) continue;
    const rest = [];
    block.forEach((v, n) => {
      const mail = v.match(EMAIL);
      if (mail) { c.email = mail[0]; return; }
      const tel = /^(tel|phone|hp|mobile|contact)\b/i.test(v) || (/^[+\d][\d\s().-]{6,}$/.test(v));
      if (tel && PHONE.test(v)) { c.phone = v.match(PHONE)[0].trim(); return; }
      if (n === 0 && !c.name) c.name = v.replace(/^(mr|ms|mrs)\.?\s+/i, m => m); else rest.push(v);
    });
    c.address = rest.join(', ').replace(/,\s*,/g, ',');
    break;
  }
  return c;
}

function parse(input){
  const lines = input.map(l => String(l).replace(/ /g, ' ').replace(/ {2,}/g, ' ').trim()).filter(Boolean);
  const all = lines.join('\n');
  const out = { type:'invoice', number:'', date:'', due:'', cur:'', client:null, items:[], discount:'', discType:'%', taxRate:'0', notes:'', total:null };

  const top = lines.slice(0, 14).join(' ');
  if (/\b(quotation|quote|estimate|pro\s*-?\s*forma)\b/i.test(top) && !/\btax invoice\b/i.test(top)) out.type = 'quote';

  const cur = all.match(/\b(RM|MYR)\b|RM(?=\d)|S\$|\bSGD\b|US\$|\bUSD\b|€|\bEUR\b|£|\bGBP\b|₹|¥|\b(CNY|RMB)\b|\$/);
  if (cur) { const c = cur[0].toUpperCase(); out.cur = /RM$|MYR/.test(c) && c !== 'RMB' ? 'RM' : c === 'S$' || c === 'SGD' ? 'S$' : c === 'EUR' ? '€' : c === 'GBP' ? '£' : c === 'CNY' || c === 'RMB' ? '¥' : c === 'USD' || c === 'US$' ? '$' : cur[0]; }

  /* the number: a labelled one first, then anything shaped like INV-0007 */
  const labelled = /\b(?:invoice|inv|quotation|quote|estimate|reference|ref|bill|document|doc)\s*(?:no\.?|number|num\b|#)?\s*[:#.]?[\s\t]*((?=[A-Z\-/]{0,8}\d)[A-Z0-9][A-Z0-9\-/]{1,24})/i;
  const shaped = /\b(?:INV|QUO|QUOT|QT|EST|IV|SI|PI)[-/ ]?\d{2,}(?:[-/]\d+)*\b/i;
  const bare = /^(?:no\.?|number|#)\s*[:#.]?[\s\t]*((?=\D{0,8}\d)[A-Z0-9][A-Z0-9\-/]{1,24})/i;
  for (const l of lines) { const m = l.match(shaped); if (m) { out.number = m[0].replace(' ', '-'); break; } }
  if (!out.number) for (const l of lines) { const m = l.match(labelled) || l.match(bare); if (m && !datesIn(m[1]).length) { out.number = m[1]; break; } }

  let firstDate = '';
  lines.forEach((l, i) => {
    l.split('\t').forEach((cell, k, cells) => {
      const ds = datesIn(cell); if (!ds.length) return;
      /* the label may sit in the cell before, or on the line above */
      const label = (cell + ' ' + (k ? cells[k - 1] : '') + ' ' + (/^[\d\s,./-]+$|^\d{1,2}[ -]\w+[ -]\d+$/.test(cell) && !k ? lines[i - 1] || '' : '')).toLowerCase();
      const own = cell.toLowerCase();
      const isDue = /due|payable|valid|expir/.test(own) || (!/date|issued/.test(own) && /due|payable|valid|expir/.test(label));
      if (isDue) out.due = out.due || ds[0];
      else if (/date|issued/.test(label) && !out.date) out.date = ds[0];
      else firstDate = firstDate || ds[0];
    });
  });
  out.date = out.date || firstDate;

  const tableAt = lines.findIndex(l => HEAD_WORDS.test(l) && HEAD_COLS.test(l));
  out.client = clientOf(lines, tableAt);

  const hasAmount = tableAt >= 0 && /\b(amount|total)\b/i.test(lines[tableAt]);
  const scan = tableAt >= 0 ? lines.slice(tableAt + 1) : lines;
  for (const l of scan) {
    if (tableAt >= 0 && SUMMARY.test(l)) break;
    if (tableAt < 0 && (SKIP.test(l) || /^(date|invoice|quotation|no\.|due)\b/i.test(l))) continue;
    const it = itemOf(l, hasAmount, tableAt >= 0);
    if (it) out.items.push(it);
    else if (tableAt >= 0 && out.items.length) {
      if (/^(discount|tax|sst|gst|vat|service tax)\b/i.test(l) || /^(notes?|terms|remarks|payment)\b/i.test(l)) break;
      const last = out.items[out.items.length - 1];
      /* a description that runs on to a second line */
      if (l.length < 90 && !/\d\.\d{2}/.test(l)) last.d += ' ' + l.replace(/\t/g, ' ');
    }
  }

  let sub = null;
  for (const l of lines) {
    const flat = l.replace(/\t/g, ' ');
    const pct = flat.match(/(\d{1,2}(?:\.\d+)?)\s*%/);
    if (/sub\s*-?\s*total/i.test(flat)) sub = lastAmount(flat) ?? sub;
    else if (/\bdiscount\b/i.test(flat)) {
      if (pct) { out.discount = pct[1]; out.discType = '%'; }
      else { const a = lastAmount(flat); if (a) { out.discount = text(Math.abs(a)); out.discType = 'flat'; } }
    } else if (/\b(sst|gst|vat|tax|service tax|sales tax)\b/i.test(flat) && !/tax invoice|tax (id|no|reg)|(incl|excl)/i.test(flat)) {
      if (pct) out.taxRate = pct[1];
      else { const a = lastAmount(flat); if (a && sub) out.taxRate = text(a / sub * 100); }
    } else if (/\b(grand total|total due|amount due|balance due|total payable|total amount|total)\b/i.test(flat)) {
      const a = lastAmount(flat);
      if (a !== null && (out.total === null || /grand|due|payable/i.test(flat) || a > out.total)) out.total = a;
    }
  }

  const at = lines.findIndex((l, i) => i > tableAt && /^(notes?|remarks|terms( (and|&) conditions)?|payment (terms|details|instructions|info))\b\s*:?/i.test(l));
  if (at >= 0) out.notes = [lines[at].replace(/^(notes?|remarks|terms( (and|&) conditions)?|payment (terms|details|instructions|info))\b\s*:?/i, '')].concat(lines.slice(at + 1, at + 7)).map(s => s.replace(/\t/g, ' ').trim()).filter(Boolean)
    .filter((s, i, a) => !a.slice(0, i + 1).some((x, k) => k && /^(payment|bank)\b/i.test(x))).join('\n');
  return out;
}

const api = { parse, datesIn };
if (typeof window !== 'undefined') window.OVPARSE = api;
if (typeof module !== 'undefined') module.exports = api;
})();
