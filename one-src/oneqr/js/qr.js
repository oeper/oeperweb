/* oneQR: what a code holds (payload <-> fields) and how it is drawn. No DOM, no saving. */
'use strict';
const QR = window.QR = {};

QR.LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
QR.READER = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';

/* [key, label, input kind, placeholder, choices] */
QR.TYPES = {
  link:{ name:'Link', icon:'link', fields:[['url', 'Web address', 'url', 'example.com']] },
  text:{ name:'Text', icon:'notes', fields:[['text', 'Text', 'textarea', 'Anything you want the code to say']] },
  wifi:{ name:'Wi-Fi', icon:'wifi', fields:[['ssid', 'Network name', 'text', ''], ['pass', 'Password', 'password', ''], ['sec', 'Security', 'select', '', [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP (old)'], ['nopass', 'None (open network)']]], ['hidden', 'The network is hidden', 'check']] },
  contact:{ name:'Contact', icon:'person', fields:[['first', 'First name', 'text', ''], ['last', 'Last name', 'text', ''], ['phone', 'Phone', 'tel', ''], ['email', 'Email', 'email', ''], ['org', 'Organisation', 'text', ''], ['job', 'Job title', 'text', ''], ['url', 'Website', 'url', ''], ['address', 'Address', 'text', '']] },
  email:{ name:'Email', icon:'mail', fields:[['to', 'To', 'email', 'name@example.com'], ['subject', 'Subject', 'text', ''], ['body', 'Message', 'textarea', '']] },
  phone:{ name:'Phone', icon:'call', fields:[['number', 'Phone number', 'tel', '+60 12 345 6789']] },
  sms:{ name:'SMS', icon:'sms', fields:[['number', 'Phone number', 'tel', '+60 12 345 6789'], ['message', 'Message', 'textarea', '']] },
  event:{ name:'Event', icon:'event', fields:[['title', 'Event name', 'text', ''], ['start', 'Starts', 'datetime-local', ''], ['end', 'Ends', 'datetime-local', ''], ['location', 'Place', 'text', ''], ['notes', 'Details', 'textarea', '']] },
  place:{ name:'Location', icon:'location_on', fields:[['lat', 'Latitude', 'text', '3.1579'], ['lng', 'Longitude', 'text', '101.7116']] },
};

QR.STYLE = { fg:'#000000', bg:'#ffffff', clear:false, dots:'square', eyes:'square', eyeColor:'', ec:'M', margin:4, size:1024, logo:'', logoSize:22, caption:'' };

const clean = v => String(v == null ? '' : v).trim();
const oneLine = v => clean(v).replace(/[\r\n]+/g, ' ');
const wifiEsc = v => String(v || '').replace(/([\\;,:"])/g, '\\$1');
const cardEsc = v => String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([;,])/g, '\\$1');
const stamp = v => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(clean(v)); return m ? `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}00` : ''; };
// "example.com:8080" is an address without a scheme, "mailto:a@b" and "https://x" already have one
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d)/i;

/* The text that goes into the code; '' when there is nothing worth encoding yet. */
QR.payload = (type, f) => {
  f = f || {};
  if (type === 'link') { const u = clean(f.url); return !u ? '' : (HAS_SCHEME.test(u) ? u : 'https://' + u).replace(/\s/g, '%20'); }
  if (type === 'text') return clean(f.text) ? String(f.text) : '';
  if (type === 'wifi') {
    if (!f.ssid) return '';
    const sec = f.sec || 'WPA';
    return `WIFI:T:${sec};S:${wifiEsc(f.ssid)};${sec === 'nopass' ? '' : `P:${wifiEsc(f.pass)};`}${f.hidden ? 'H:true;' : ''};`;
  }
  if (type === 'contact') {
    const name = [f.first, f.last].map(oneLine).filter(Boolean).join(' ');
    if (!name && !clean(f.phone) && !clean(f.email) && !clean(f.org)) return '';
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${cardEsc(oneLine(f.last))};${cardEsc(oneLine(f.first))};;;`, `FN:${cardEsc(name || oneLine(f.org) || oneLine(f.email) || oneLine(f.phone))}`];
    const add = (tag, v) => { if (clean(v)) lines.push(`${tag}:${cardEsc(oneLine(v))}`); };
    add('ORG', f.org); add('TITLE', f.job); add('TEL', f.phone); add('EMAIL', f.email); add('URL', f.url);
    if (clean(f.address)) lines.push(`ADR:;;${cardEsc(oneLine(f.address))};;;;`);
    return lines.concat('END:VCARD').join('\n');
  }
  if (type === 'email') {
    const to = oneLine(f.to); if (!to) return '';
    const q = [['subject', f.subject], ['body', f.body]].filter(([, v]) => clean(v)).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    return `mailto:${to}${q ? '?' + q : ''}`;
  }
  if (type === 'phone') { const n = clean(f.number).replace(/[^\d+*#]/g, ''); return n ? 'tel:' + n : ''; }
  if (type === 'sms') { const n = clean(f.number).replace(/[^\d+*#]/g, ''); return n ? `SMSTO:${n}:${f.message || ''}` : ''; }
  if (type === 'event') {
    const start = stamp(f.start); if (!clean(f.title) || !start) return '';
    const lines = ['BEGIN:VEVENT', `SUMMARY:${cardEsc(oneLine(f.title))}`, `DTSTART:${start}`];
    if (stamp(f.end)) lines.push(`DTEND:${stamp(f.end)}`);
    if (clean(f.location)) lines.push(`LOCATION:${cardEsc(oneLine(f.location))}`);
    if (clean(f.notes)) lines.push(`DESCRIPTION:${cardEsc(f.notes)}`);
    return lines.concat('END:VEVENT').join('\n');
  }
  if (type === 'place') {
    const lat = Number(clean(f.lat)), lng = Number(clean(f.lng));
    if (!clean(f.lat) || !clean(f.lng) || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return '';
    return `geo:${lat},${lng}`;
  }
  return '';
};

/* The other way round, for a code that was read from a picture: { type, fields }. */
QR.parse = text => {
  const t = String(text || '');
  const unesc = v => String(v || '').replace(/\\([nN])|\\(.)/g, (_, nl, c) => nl ? '\n' : c);
  const split = (v, sep) => { const out = []; let cur = ''; for (let i = 0; i < v.length; i++) { if (v[i] === '\\' && i + 1 < v.length) { cur += v[i] + v[++i]; } else if (v[i] === sep) { out.push(cur); cur = ''; } else cur += v[i]; } out.push(cur); return out; };
  if (/^WIFI:/i.test(t)) {
    const f = { sec:'nopass', hidden:false };
    split(t.slice(5), ';').forEach(p => { const k = p.slice(0, 2).toUpperCase(), v = unesc(p.slice(2)); if (k === 'S:') f.ssid = v; if (k === 'P:') f.pass = v; if (k === 'T:') f.sec = /wep/i.test(v) ? 'WEP' : /nopass/i.test(v) || !v ? 'nopass' : 'WPA'; if (k === 'H:') f.hidden = /true/i.test(v); });
    return { type:'wifi', fields:f };
  }
  const card = () => { const map = {}; t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).forEach(l => { const i = l.indexOf(':'); if (i > 0) { const k = l.slice(0, i).split(';')[0].toUpperCase(); if (!(k in map)) map[k] = l.slice(i + 1); } }); return map; };
  if (/^BEGIN:VCARD/i.test(t)) {
    const m = card(), n = split(m.N || '', ';').map(unesc), adr = split(m.ADR || '', ';').map(unesc).filter(Boolean).join(', ');
    const f = { last:n[0] || '', first:n[1] || '', phone:unesc(m.TEL), email:unesc(m.EMAIL), org:unesc(m.ORG), job:unesc(m.TITLE), url:unesc(m.URL), address:adr };
    if (!f.first && !f.last) f.first = unesc(m.FN);
    return { type:'contact', fields:f };
  }
  if (/^BEGIN:V(EVENT|CALENDAR)/i.test(t)) {
    const m = card(), when = v => { const x = /(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/.exec(v || ''); return x ? `${x[1]}-${x[2]}-${x[3]}T${x[4]}:${x[5]}` : ''; };
    return { type:'event', fields:{ title:unesc(m.SUMMARY), start:when(m.DTSTART), end:when(m.DTEND), location:unesc(m.LOCATION), notes:unesc(m.DESCRIPTION) } };
  }
  if (/^mailto:/i.test(t)) {
    const [to, q = ''] = t.slice(7).split('?'), p = new URLSearchParams(q.replace(/\+/g, '%2B'));
    return { type:'email', fields:{ to:safeDecode(to), subject:p.get('subject') || '', body:p.get('body') || '' } };
  }
  if (/^tel:/i.test(t)) return { type:'phone', fields:{ number:t.slice(4) } };
  const sms = /^(?:smsto|sms):([^:?]*)(?::|\?body=)?([\s\S]*)$/i.exec(t);
  if (sms) return { type:'sms', fields:{ number:sms[1], message:sms[2] } };
  const geo = /^geo:(-?[\d.]+),(-?[\d.]+)/i.exec(t);
  if (geo) return { type:'place', fields:{ lat:geo[1], lng:geo[2] } };
  if (/^https?:\/\/\S+$/i.test(t)) return { type:'link', fields:{ url:t } };
  return { type:'text', fields:{ text:t } };
};
function safeDecode(v){ try { return decodeURIComponent(v); } catch { return v; } }

/* A short name for a code, from what is in it. */
QR.title = (type, f) => {
  f = f || {};
  const t = type === 'link' ? clean(f.url).replace(/^[a-z]+:\/\//i, '').replace(/^www\./, '').replace(/\/$/, '')
    : type === 'text' ? oneLine(f.text)
    : type === 'wifi' ? (f.ssid ? 'Wi-Fi ' + f.ssid : '')
    : type === 'contact' ? [f.first, f.last].map(oneLine).filter(Boolean).join(' ') || oneLine(f.org)
    : type === 'email' ? oneLine(f.to)
    : type === 'phone' || type === 'sms' ? oneLine(f.number)
    : type === 'event' ? oneLine(f.title)
    : clean(f.lat) && clean(f.lng) ? `${clean(f.lat)}, ${clean(f.lng)}` : '';
  return t.slice(0, 60);
};

/* ---------- drawing ---------- */
QR.matrix = (text, ec) => {
  const lib = window.qrcode;
  lib.stringToBytes = s => Array.from(new TextEncoder().encode(s)); // the library's own default mangles anything that is not Latin-1
  const q = lib(0, ec); q.addData(text, 'Byte'); q.make(); // throws when the text is too long for one code
  const n = q.getModuleCount();
  return { n, dark:(r, c) => r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c) };
};

const xml = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const rect = (x, y, w, h, r) => r ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${x} ${y}h${w}v${h}h${-w}z`;
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/* One code as an SVG string. Units are modules; `px` sets the width it is meant to be shown at. */
QR.svg = (m, style, px) => {
  const s = Object.assign({}, QR.STYLE, style), n = m.n, mg = Math.max(0, Math.min(10, Number(s.margin) || 0)), size = n + mg * 2;
  const eyeAt = [[0, 0], [0, n - 7], [n - 7, 0]];
  const inEye = (r, c) => eyeAt.some(([er, ec]) => r >= er && r < er + 7 && c >= ec && c < ec + 7);
  // a clear square in the middle for the logo (the higher error correction makes up for the modules it covers)
  const hole = s.logo ? Math.max(5, Math.round(n * Math.min(28, Math.max(12, s.logoSize)) / 100)) : 0;
  const from = Math.floor((n - hole) / 2), to = from + hole - 1 + ((n - hole) % 2);
  const inHole = (r, c) => hole && r >= from && r <= to && c >= from && c <= to;
  let body = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!m.dark(r, c) || inEye(r, c) || inHole(r, c)) continue;
    const x = c + mg, y = r + mg;
    body += s.dots === 'dots' ? circle(x + .5, y + .5, .5) : s.dots === 'rounded' ? rect(x, y, 1, 1, .25) : rect(x, y, 1, 1);
  }
  let eyes = '';
  eyeAt.forEach(([er, ec]) => {
    const x = ec + mg, y = er + mg;
    if (s.eyes === 'circle') eyes += circle(x + 3.5, y + 3.5, 3.5) + circle(x + 3.5, y + 3.5, 2.5) + circle(x + 3.5, y + 3.5, 1.5);
    else { const k = s.eyes === 'rounded' ? 1 : 0; eyes += rect(x, y, 7, 7, 2 * k) + rect(x + 1, y + 1, 5, 5, 1.3 * k) + rect(x + 2, y + 2, 3, 3, .8 * k); }
  });
  const caption = clean(s.caption), capH = caption ? Math.max(3.2, size * .11) : 0;
  const font = caption ? Math.min(capH * .62, size * 1.7 / Math.max(1, [...caption].length)) : 0; // shrink a long caption to fit
  const h = size + capH;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${h}" width="${px || size * 10}" height="${Math.round((px || size * 10) * h / size)}">`;
  if (!s.clear) out += `<rect width="${size}" height="${h}" fill="${xml(s.bg)}"/>`;
  out += `<path fill="${xml(s.fg)}" d="${body}"/><path fill="${xml(s.eyeColor || s.fg)}" fill-rule="evenodd" d="${eyes}"/>`;
  if (hole && /^data:image\//.test(s.logo)) {
    const a = from + mg, w = to - from + 1;
    out += `<image href="${xml(s.logo)}" x="${a + .5}" y="${a + .5}" width="${w - 1}" height="${w - 1}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  if (caption) out += `<text x="${size / 2}" y="${size + capH * .5 - mg * .25}" text-anchor="middle" dominant-baseline="middle" font-family="Google Sans, Roboto, Segoe UI, Arial, sans-serif" font-weight="600" font-size="${font}" fill="${xml(s.fg)}">${xml(caption)}</text>`;
  return out + '</svg>';
};

/* Contrast between the dots and the background: scanners want dark on light. */
QR.warning = style => {
  const s = Object.assign({}, QR.STYLE, style);
  const lum = hex => { const v = parseInt(String(hex).slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255].map(x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0); };
  const bg = s.clear ? 1 : lum(s.bg);
  for (const col of [s.fg, s.eyeColor || s.fg]) {
    const fg = lum(col);
    if (fg > bg) return 'Light dots on a dark background: many scanners can’t read that.';
    if ((bg + .05) / (fg + .05) < 3) return 'These colours are too close together to scan reliably.';
  }
  if (Number(s.margin) < 2) return 'Leave a quiet border of at least 2 around the code.';
  return '';
};
