// epic AI desktop app: chats, streaming, screen, voice, attachments, account. See ../main.js for the native side.
import * as acct from './acct.js';
import * as api from './api.js';
import { runResearch } from './ai-research.js';
import { parseAiMarkdown, splitThinking, escHtml } from './md.js';
import { hydrateDiagrams } from './ai-diagrams.js';
import { injectCodeBlockStyles, wireCodeBlockCopy, copyToClipboard } from './code-block.js';
import { compactChat, toWireMessages, SCREEN_HINT } from './prompt.js';
import { readFileForAI, isImage } from './ai-files.js';
import { applySection, PROFILE_MAX, GET_TO_KNOW, factTimeline, factAge } from './ai-memory.js';
import * as sh from './shelf.js';
import { slashExpand, slashSuggest } from './ai-slash.js';
import { mountInbox } from './ai-inbox.js';
import { utteranceFor, mountVoicePicker } from './ai-voice.js';
import { faceMarkup, stillFaceMarkup, mountFace, setEmotion, flashEmotion, currentEmotion, gestureFor, GESTURE_MS } from './epic-face.js';
import { makeRefs, refFromStatus, basedOnEl } from './ai-based-on.js';
import { mountNotes } from './ai-notes.js';
import { openCompare, usableModels } from './ai-compare.js';
// the Claude-style parts (desktop only): side panes, projects, tools on this computer, plugins, pages
import * as desk from './desk.js';
import * as layout from './layout.js';
import './pane-tasks.js';
import './pane-terminal.js';
import './pane-changes.js';
import './pane-browser.js';
import './pane-files.js';
import * as agent from './agent.js';
import * as plugins from './plugins.js';
import { showPage, closePage, pageOpen, openSearch } from './pages.js';

const D = window.epicDesktop;
const $ = id => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const MARK = '<svg viewBox="0 0 381 486" aria-hidden="true"><g fill="currentColor"><rect x="2" width="80" height="300" rx="40"/><rect x="297" width="80" height="300" rx="40"/></g><path d="M40 421C140 454.333 240 454.333 340 421" fill="none" stroke="currentColor" stroke-width="80" stroke-linecap="round"/></svg>';
// The only face that changes: the one beside the newest answer (every other answer shows the still face).
// There is ONE face, and it sits in the spot beside the newest answer; a new answer makes it glide there from the old spot.
let faceEl = null, faceLast = null;   // faceLast = where it was just before the chat was redrawn (sending redraws the chat, which takes the face out of the page for a moment)
function liveFace(wrap, glide = true) {
  const av = wrap && wrap.querySelector('.mark'); if (!av) return;
  if (faceEl && av.contains(faceEl)) return;
  const from = !glide ? null : faceEl && faceEl.isConnected ? faceEl.getBoundingClientRect() : faceLast && performance.now() - faceLast.t < 1500 ? faceLast.r : null;
  if (!faceEl) { av.innerHTML = faceMarkup('face-msg'); faceEl = av.querySelector('.epic-face'); faceEl.dataset.live = '1'; }
  else av.appendChild(faceEl);
  mountFace(faceEl);
  if (from && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const to = faceEl.getBoundingClientRect(), lim = innerHeight * 0.7, dx = from.left - to.left, dy = Math.max(-lim, Math.min(lim, from.top - to.top));   // a trip across a long chat starts at the screen edge, so it is seen
    if (Math.abs(dx) + Math.abs(dy) > 1) {
      // a real trip: it flies from the old spot with a little sideways sway and a small overshoot, so it reads as moving, not blinking
      faceEl.getAnimations().forEach(a => a.cancel());
      faceEl.animate([
        { transform: `translate(${dx}px, ${dy}px) rotate(0deg)`, easing: 'cubic-bezier(.3,.7,.4,1)' },
        { transform: `translate(${dx * 0.4 + 12}px, ${dy * 0.4}px) rotate(-10deg)`, offset: 0.45, easing: 'cubic-bezier(.3,.7,.4,1)' },
        { transform: 'translate(0px, 0px) rotate(0deg)' }
      ], { duration: 520 + Math.min(420, Math.hypot(dx, dy) / 2.5), easing: 'ease-out' });
    }
  }
}
// When the newest answer is scrolled out of view, the face stays on screen: it sits beside the last answer that IS in view.
let faceViewRAF = 0;
function faceFollowView() {
  faceViewRAF = 0;
  if (!faceEl || !faceEl.isConnected) return;
  const sr = scroller.getBoundingClientRect(), all = scroller.querySelectorAll('.msg.assistant');
  for (let i = all.length - 1; i >= 0; i--) {
    const r = all[i].getBoundingClientRect();
    if (r.bottom > sr.top + 32 && r.top < sr.bottom - 32) {
      if (!all[i].contains(faceEl)) liveFace(all[i], true);
      return;
    }
  }
}
// Reply to a message: a bar over the composer, the sent message carries a quote (replyTo) and the model is told what it answers.
let replyTo = null;
// the quoted text keeps its formatting (bold, italics, code, links); a cut at 200 characters can leave a half-open marker, which is dropped
function quoteHtml(text) {
  let t = String(text);
  for (const mk of ['**', '`', '__']) { const n = t.split(mk).length - 1; if (n % 2) { const i = t.lastIndexOf(mk); t = t.slice(0, i) + t.slice(i + mk.length); } }
  return parseAiMarkdown(t);
}
function replyQuote(rt) { const q = el('div', 'reply-quote', '<b></b><span></span>'); q.querySelector('b').textContent = rt.role === 'assistant' ? 'epic AI' : 'You'; q.querySelector('span').innerHTML = quoteHtml(rt.text); return q; }
function setReply(rt) {
  replyTo = rt; const bar = $('replyBar'); if (!bar) return; bar.hidden = !rt;
  if (rt) { $('replyBarWho').textContent = 'Replying to ' + (rt.role === 'assistant' ? 'epic AI' : 'yourself'); $('replyBarText').innerHTML = quoteHtml(rt.text); }
}
function startReply(i) {
  const m = cur() && cur().messages[i]; if (!m || typeof m.content !== 'string') return;
  const text = splitDoc(m.content).text.replace(/\s+/g, ' ').trim().slice(0, 200); if (!text) return;
  setReply({ role: m.role, text }); $('input').focus();
}
const endFace = (b, text, done) => { if (b && b.classList.contains('error')) flashEmotion('dead', 4200); else { const g = !done && gestureFor(text); if (g) flashEmotion(g, GESTURE_MS[g]); else setEmotion('neutral'); } };
const KEYS = { chats: 'oe-ai-chats', cur: 'oe-ai-current-chat', settings: 'epic-desktop-settings' };
const SUGGESTIONS = [
  ['Explain something simply', 'Explain something simply: how do vaccines work?'],
  ['Help me write something', 'Help me write a short, friendly email asking my teacher for an extension.'],
  ['What is on my screen?', null],
  ['Plan my day', 'Give me a plan for a productive day.'],
];

// ── state ──
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const settings = Object.assign({ screen: 'ask', theme: 'system', notify: true, model: '', mode: '' }, JSON.parse(ls.get(KEYS.settings) || '{}'));
const saveSettings = () => ls.set(KEYS.settings, JSON.stringify(settings));
let chats = []; try { chats = JSON.parse(ls.get(KEYS.chats) || '[]'); } catch {}
let curId = ls.get(KEYS.cur);
let memTimes = {};                        // factKey -> when each quick fact was learned
let user = null, profile = null, selfContext = '', memory = [], memProfile = '', memLearn = true, usage = null;
let unsubChats = null, unsubMemory = null, applyingCloud = false;
let controller = null;                    // the reply being streamed
const pending = { image: null, doc: null, shot: null };   // attachments for the next message
const shots = new WeakMap();              // message -> screenshot, sent once and never stored
let info = { version: '', platform: D.platform };
let memoryListener = null;               // the account dialog's memory list, while it is open

const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const makeChat = () => ({ id: newId(), title: 'new chat', messages: [], updatedAt: Date.now() });
const cur = () => chats.find(c => c.id === curId);
function ensureChat() { if (!cur()) { if (chats.length && chats[0].messages.length === 0) curId = chats[0].id; else { const c = makeChat(); chats.unshift(c); curId = c.id; } } return cur(); }

function save() {
  ls.set(KEYS.chats, JSON.stringify(chats)); ls.set(KEYS.cur, curId || '');
  if (!applyingCloud) acct.pushChats(chats);
}
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }

sh.init({
  dialog: html => dialog(html), toast, user: () => user, picGet: id => PicStore.get(id), copy: copyToClipboard,
  openExternal: url => D.openExternal(url), onChange: () => renderList(),
});
Object.assign(desk.host, {
  cur, chats: () => chats, save, toast, dialog: html => dialog(html), user: () => user, call: api.call,
  openChat: id => openChatById(id), newChat: pid => newChat(pid), renderList: () => renderList(), attachProject: pid => attachProject(pid),
  insertText: t => { const i = $('input'); i.value = (i.value && !/\s$/.test(i.value) ? i.value + ' ' : i.value) + t; autoGrow(); i.focus(); },
  // a card needs the person's OK while they are in another window
  attention: () => { if (!document.hasFocus()) { try { const n = new Notification('epic AI needs your OK', { body: 'It wants to change a file or run a command.' }); n.onclick = () => D.focus(); } catch {} } },
});

// ── theme and window chrome ──
function applyTheme() {
  const glass = settings.theme.startsWith('glass-');
  const mode = glass ? settings.theme.slice(6) : settings.theme;
  const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';   // the glass reads this too
  document.documentElement.toggleAttribute('data-glass', glass);
  liquidGlass(glass);
  D.setTheme(mode);
  requestAnimationFrame(() => { const cs = getComputedStyle(document.documentElement); D.chromeColors(cs.getPropertyValue('--bg').trim(), cs.getPropertyValue('--text').trim()); desk.emit('theme'); });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => settings.theme === 'system' && applyTheme());
// Liquid glass (liquid-glass.js is built from oeperweb/glass-src): loaded only for the glass looks.
let liquid = null;
function liquidGlass(on) {
  if (!on && !liquid) return;
  liquid = liquid || import('./liquid-glass.js');
  liquid.then(m => document.documentElement.hasAttribute('data-glass') ? m.start() : m.stop()).catch(() => { liquid = null; });
}
document.body.classList.add(D.platform === 'darwin' ? 'mac' : D.platform === 'win32' ? 'win' : 'other');
if (!desk.native) document.body.classList.add('no-desk');
if (innerWidth < 760) document.body.classList.add('side-closed');

// ── markdown rendering of an answer into a bubble ──
injectCodeBlockStyles();
wireCodeBlockCopy($('messages'));
function renderAnswer(bubble, reasoning, content, done) {
  const { thinking, answer, stillThinking } = splitThinking(reasoning, content, done);
  let block = bubble.querySelector('.thinking-block');
  if (thinking) {
    if (!block) {
      block = el('div', 'thinking-block', '<div class="thinking-summary"><span class="material-symbols-rounded thinking-caret">expand_more</span><span class="thinking-label"></span></div><div class="thinking-content-wrap"><div class="thinking-content-inner"></div></div>');
      block.querySelector('.thinking-summary').addEventListener('click', () => block.classList.toggle('open'));
      bubble.insertBefore(block, bubble.firstChild);
    }
    block.querySelector('.thinking-label').textContent = stillThinking ? 'Thinking…' : 'Show thinking';
    block.querySelector('.thinking-content-inner').textContent = thinking;
  } else if (block) block.remove();
  let a = bubble.querySelector('.answer-content');
  if (answer) { if (!a) { a = el('div', 'answer-content'); bubble.appendChild(a); } a.innerHTML = parseAiMarkdown(answer); hydrateDiagrams(a); }
  else if (a) a.remove();
  return answer;
}

// ── scrolling: follow the end of a streaming answer unless the reader scrolled away ──
const scroller = $('scroll');
let following = true, ownScrollUntil = 0, easing = false;
const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
scroller.addEventListener('scroll', () => { if (performance.now() > ownScrollUntil) following = nearBottom(); });
scroller.addEventListener('wheel', e => { if (e.deltaY < 0) following = false; }, { passive: true });
scroller.addEventListener('scroll', () => { if (!faceViewRAF) faceViewRAF = requestAnimationFrame(faceFollowView); }, { passive: true });
function follow() {
  if (!following || easing) return;
  easing = true;
  const step = () => {
    const diff = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    if (diff < 1 || !following) { easing = false; return; }
    ownScrollUntil = performance.now() + 60;
    scroller.scrollTop += diff * 0.16 + Math.sign(diff) * 0.4;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function jumpToEnd() { following = true; ownScrollUntil = performance.now() + 80; scroller.scrollTop = scroller.scrollHeight; }

// ── messages ──
const DOC_RE = /\n*<<one:([^>\n]*)>>[\s\S]*?<<\/one>>/;
const splitDoc = c => { const m = DOC_RE.exec(c || ''); return m ? { text: String(c).replace(DOC_RE, '').trim(), title: m[1] } : { text: c, title: null }; };

function actions(...btns) {
  const row = el('div', 'msg-actions');
  for (const [icon, title, fn] of btns) { const b = el('button', 'act', `<span class="ms">${icon}</span>`); b.title = title; b.addEventListener('click', fn); row.appendChild(b); }
  return row;
}
function viewImage(src) { const v = el('div', 'viewer', `<img src="${escHtml(src)}">`); v.addEventListener('click', () => v.remove()); document.body.appendChild(v); }

function userEl(m, i) {
  const wrap = el('div', 'msg user');
  if (m.imageUrl) { const img = el('img', 'attach'); img.src = m.imageUrl; img.addEventListener('click', () => viewImage(m.imageUrl)); wrap.appendChild(img); }
  const shot = shots.get(m);
  if (shot) { const img = el('img', 'shot'); img.src = shot; img.addEventListener('click', () => viewImage(shot)); wrap.appendChild(img); }
  else if (m.screen) wrap.appendChild(el('div', 'shot-tag', '<span class="ms">screenshot_monitor</span>Screen shown (not saved)'));
  const { text, title } = splitDoc(m.content);
  if (m.replyTo) wrap.appendChild(replyQuote(m.replyTo));
  if (text || title) {
    const b = el('div', 'bubble'); b.textContent = text || '';
    if (title) b.appendChild(el('div', 'doc-chip', `<span class="material-symbols-rounded">description</span>${escHtml(title)}`));
    wrap.appendChild(b);
  }
  wrap.appendChild(actions(['content_copy', 'Copy', () => copyToClipboard(text || '').then(() => toast('Copied'))], ['reply', 'Reply', () => startReply(i)], ['edit', 'Edit', () => editMessage(i)]));
  // press and hold (or right-click) a sent message: copy, edit, reply, delete
  const bub = wrap.querySelector('.bubble');
  if (bub) bub.addEventListener('contextmenu', e => {
    e.preventDefault();
    sh.showMenu({ x: e.clientX, y: e.clientY }, null, [
      { icon: 'content_copy', label: 'Copy', fn: () => copyToClipboard(text || '').then(() => toast('Copied')) },
      ...(controller ? [] : [{ icon: 'edit', label: 'Edit', fn: () => editMessage(i) }]),
      { icon: 'reply', label: 'Reply', fn: () => startReply(i) },
      ...(controller ? [] : [{ icon: 'delete', label: 'Delete', danger: true, fn: () => deleteExchange(i) }]),
    ]);
  });
  return wrap;
}
// ── pictures epic AI drew: the picture lives in this app's IndexedDB; the chat only keeps a small note about it ──
const PicStore = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('epic-pictures', 1); r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const run = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('p', mode); const out = fn(t.objectStore('p')); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); }); };
  return {
    put: async rec => { try { await run('readwrite', st => st.put(rec)); const keys = await run('readonly', st => st.getAllKeys()); if (keys.length > 80) await run('readwrite', st => { keys.sort().slice(0, keys.length - 80).forEach(k => st.delete(k)); }); } catch (e) { console.warn('picture not stored', e); } },
    get: async id => { try { return await run('readonly', st => st.get(id)); } catch { return null; } },
  };
})();
function picNode(p, rec) {
  const box = el('div');
  const src = 'data:' + (rec.mime || 'image/jpeg') + ';base64,' + rec.data;
  const ext = /png/.test(rec.mime || '') ? 'png' : /webp/.test(rec.mime || '') ? 'webp' : 'jpg';
  box.innerHTML = '<div class="pic"><img alt=""></div><div class="pic-bar"><a class="pic-btn" download="epic-ai-picture.' + ext + '"><span class="ms">download</span>Save</a>' + (p.best ? '<span class="pic-tag">best quality</span>' : '') + '</div>';
  const img = box.querySelector('img'); img.src = src; img.alt = p.prompt || 'picture epic AI drew';
  box.querySelector('a').href = src;
  img.addEventListener('click', () => { const lb = el('div', 'pic-lightbox', '<img alt="">'); lb.querySelector('img').src = src; lb.addEventListener('click', () => lb.remove()); document.body.appendChild(lb); });
  return box;
}
async function fillPic(slot, p) {
  const rec = await PicStore.get(p.id);
  if (!slot.isConnected) return;
  if (rec) slot.replaceChildren(picNode(p, rec));
  else slot.innerHTML = '<div class="pic-missing">This picture is saved on the device where it was made.' + (p.prompt ? ' It was drawn from: “' + escHtml(String(p.prompt).slice(0, 160)) + '”' : '') + '</div>';
}
function assistantEl(m, i, last) {
  const wrap = el('div', 'msg assistant', `<div class="mark"></div><div class="col"><div class="bubble"></div></div>`);
  const bubble = wrap.querySelector('.bubble');
  if (m.steps && m.steps.length && !m.error) {
    // a reply that used tools: its text and its tool steps in the order they happened
    bubble.remove();
    const col = wrap.querySelector('.col');
    for (const st of m.steps) {
      if (st.t === 'text') { const b = el('div', 'bubble'); renderAnswer(b, '', st.text || '', true); col.appendChild(b); }
      else if (st.card) col.appendChild(agent.cardEl(st.card));
    }
  } else if (m.error) { bubble.classList.add('error'); bubble.textContent = m.content; } else if (m.content) renderAnswer(bubble, '', m.content || '', true); else bubble.remove();
  for (const p of (m.images || [])) { const slot = el('div'); wrap.querySelector('.col').appendChild(slot); fillPic(slot, p); }
  const btns = [['content_copy', 'Copy', () => copyToClipboard(m.content || '').then(() => toast('Copied'))]];
  if (!m.error && m.content) {
    btns.push(['reply', 'Reply', () => startReply(i)]);
    btns.push(['volume_up', 'Read aloud', () => readAloud(m.content)]);
    btns.push(['ios_share', 'Share this answer', () => { const c = cur(); sh.openShare(c, i > 0 && c.messages[i - 1].role === 'user' ? i - 1 : i, i + 1); }]);
    btns.push(['thumb_up', 'Good answer', () => rate(m, 1)]);
    btns.push(['thumb_down', 'Not good', () => rate(m, -1)]);
  }
  if (last) btns.push(['refresh', 'Try again', () => regenerate(i)]);
  let basedRow = null;
  if (m.refs && m.refs.length && !m.error) { const bo = basedOnEl(m.refs, { openChat: id => openChatById(id), chatExists: id => chats.some(x => x.id === id), openMemory: () => openAccount(), openNotes: () => notesUi.open() }); if (bo) basedRow = bo; }
  const row = actions(...btns);
  if (basedRow) row.appendChild(basedRow);   // the Based on icons sit beside the buttons
  if (m.model && m.model.label) { const tag = el('span', 'model-tag'); tag.textContent = (m.model.fellBack ? 'answered by ' + m.model.label + ' (your pick was busy)' : m.model.label); row.appendChild(tag); }
  const marks = row.querySelectorAll('.act');
  btns.forEach((b, k) => { if ((b[0] === 'thumb_up' && m.rating === 1) || (b[0] === 'thumb_down' && m.rating === -1)) marks[k].classList.add('on'); });
  wrap.querySelector('.col').appendChild(row);
  return wrap;
}
// ── read aloud and thumbs ──
function readAloud(text) {
  const s = window.speechSynthesis; if (!s) { toast('This computer has no speech voice.'); return; }
  if (s.speaking) { s.cancel(); return; }
  const plain = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/<think>[\s\S]*?<\/think>/g, ' ').replace(/[*_`#>|]+/g, '').replace(/\[\[([^\]]*)\]\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
  if (!plain) return;
  s.speak(utteranceFor(plain.slice(0, 4000)));
}
function rate(m, v) {
  m.rating = m.rating === v ? 0 : v;
  const c = cur(); if (c) { c.updatedAt = Date.now(); save(); }
  renderChat(true);
  if (m.rating === 1) api.sendRating(info.version);
}

let shownChat = null;
function renderChat(keepScroll) {
  const was = scroller.scrollTop;
  const box = $('messages');
  if (faceEl && faceEl.isConnected) faceLast = { r: faceEl.getBoundingClientRect(), t: performance.now() };
  box.innerHTML = '';
  const c = cur();
  if (!pageOpen()) $('title').textContent = c && c.messages.length ? c.title : 'New chat';
  renderChips();
  if (curId !== shownChat) { shownChat = curId; desk.emit('chat'); }
  if (!c || !c.messages.length) {
    const w = el('div', 'hello-wrap', '<div class="hello">Hello</div><div class="hello-sub">How can I help you today?</div><div class="chips"></div>');
    const chips = w.querySelector('.chips');
    for (const [label, q] of SUGGESTIONS) {
      const b = el('button', 'chip'); b.textContent = label;
      b.addEventListener('click', () => q ? (($('input').value = q), send()) : lookAtScreen('What is on my screen right now?'));
      chips.appendChild(b);
    }
    box.appendChild(w);
  } else {
    c.messages.forEach((m, i) => box.appendChild(m.role === 'user' ? userEl(m, i) : assistantEl(m, i, i === c.messages.length - 1)));
    if (c.messages[c.messages.length - 1].role === 'assistant') liveFace([...box.querySelectorAll('.msg.assistant')].pop(), false);
  }
  if (keepScroll && !following) { ownScrollUntil = performance.now() + 80; scroller.scrollTop = was; } else jumpToEnd();
}

function deleteExchange(i) {
  if (controller) return;
  const c = cur(); const m = c.messages[i]; if (!m || m.role !== 'user') return;
  c.messages.splice(i, c.messages[i + 1] && c.messages[i + 1].role === 'assistant' ? 2 : 1);
  c.updatedAt = Date.now(); save(); renderChat(); renderList();
}
function editMessage(i) {
  if (controller) return;
  const c = cur(); const m = c.messages[i]; if (!m) return;
  $('input').value = splitDoc(m.content).text || ''; autoGrow();
  c.messages = c.messages.slice(0, i); c.updatedAt = Date.now(); save(); renderChat(); renderList(); $('input').focus();
}
async function regenerate(i) {
  if (controller) return;
  const c = cur(); if (!c || c.messages[i]?.role !== 'assistant') return;
  c.messages = c.messages.slice(0, i); save(); renderChat();
  await sendToModel(c);
}

// ── sending ──
function setSending(on) {
  if (on && currentEmotion() !== 'working') setEmotion('thinking');
  const b = $('sendBtn'); b.classList.toggle('stop', on); b.querySelector('.ms').textContent = on ? 'stop' : 'arrow_upward'; b.title = on ? 'Stop' : 'Send';
}
function autoGrow() { const t = $('input'); t.style.height = 'auto'; t.style.height = Math.min(200, t.scrollHeight) + 'px'; }
// the face beside the newest answer: listening while you type, sleepy after 90 s of nothing, waking when you touch the window
{
  let typing = 0, idle = 0;
  const calm = () => { clearTimeout(idle); idle = setTimeout(() => { if (!controller && currentEmotion() === 'neutral') setEmotion('sleepy'); }, 90000); };
  const touch = () => { if (currentEmotion() === 'sleepy') setEmotion('waking'); calm(); };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) document.addEventListener(ev, touch, { passive: true });
  $('input').addEventListener('input', () => {
    if (['neutral', 'listening', 'waking'].includes(currentEmotion())) setEmotion('listening');
    clearTimeout(typing); typing = setTimeout(() => { if (!controller && currentEmotion() === 'listening') setEmotion('neutral'); }, 1600);
  });
  calm();
}

// easter egg: ask epic AI to solve Cicada 3301 and it thinks for ten seconds, then the chat is gone (a chat with earlier messages only loses the question)
const CICADA = /\b(solve|crack|decode|decrypt|decipher|finish|complete|beat|figure out)\b[\s\S]{0,60}\bcicada\s*3301\b|\bcicada\s*3301\b[\s\S]{0,60}\b(solve|crack|decode|decrypt|decipher|solution|answer)\b/i;

async function send(opts = {}) {
  if (controller) return;
  const input = $('input');
  let text = input.value.trim();
  if (!text && !pending.image && !pending.doc && !pending.shot) return;
  // a plugin's slash command: what it says goes along as an attached document, the bubble shows what was typed
  let pluginCmd = false;
  if (desk.native && text.startsWith('/') && !pending.doc) {
    try {
      const pr = desk.chatProject(cur()); const pc = await plugins.expandCommand(text, pr && pr.folder);
      if (pc) { pluginCmd = true; pending.doc = { title: text.split(/\s/)[0] + ' command', text: pc.slice(0, 36000) }; }
    } catch (err) { toast('That command could not be read: ' + err.message); return; }
  }
  // slash commands (/summarize, /quiz, your own ...): expand into a prompt, or answer right here for /cmd
  const sl = pluginCmd ? null : slashExpand(text);
  if (sl && sl.kind === 'local') { input.value = ''; autoGrow(); hideSlash(); const d = dialog(`<h2>Commands</h2><div class="slash-help"></div><div class="actions"><button class="btn" data-close>OK</button></div>`); d.root.querySelector('.slash-help').textContent = sl.message; return; }
  if (sl && sl.kind === 'compare') {
    input.value = ''; autoGrow(); hideSlash();
    usableModels(api.AI, acct.idToken).then(models => {
      if (models.length < 2) { const d = dialog(`<h2>Compare models</h2><p class="slash-help"></p><div class="actions"><button class="btn" data-close>OK</button></div>`); d.root.querySelector('.slash-help').textContent = user ? 'Comparing needs two models, and you can use one right now. oeper+ adds Claude Haiku.' : 'Sign in with an oeper+ account to compare models: guests only get Gemma.'; return; }
      openCompare({ endpoint: api.AI, getToken: acct.idToken, question: sl.question, models: models.slice(0, 3), parse: md => parseAiMarkdown(md) });
    });
    return;
  }
  let researchTopic = null;   // /research <topic>: deep research (oeper+) instead of a normal answer
  if (sl && sl.kind === 'research') { researchTopic = sl.topic; text = '/research ' + sl.topic; } else if (sl) text = sl.text;
  hideSlash();
  const doc = pending.doc, image = pending.image, shot = pending.shot;
  if (!doc && !image && !shot && CICADA.test(text)) {
    closePage(); input.value = ''; autoGrow(); setSending(true);
    const c = ensureChat(), fresh = !c.messages.length;
    c.messages.push({ role: 'user', content: text }); renderChat();
    c.messages.pop();   // shown, never saved
    $('messages').appendChild(el('div', 'msg assistant', `<div class="mark"></div><div class="col"><div class="bubble thinking"></div></div>`));
    try { await new Promise(r => setTimeout(r, 10000)); } finally { setSending(false); }
    if (fresh) deleteChat(c.id);
    if (fresh) newChat(); else renderChat();
    return;
  }
  if (doc) text = (text || 'Summarize this document.') + `\n\n<<one:${doc.title.replace(/[<>\n]/g, ' ')}>>\n${doc.text}\n<</one>>`;
  closePage();
  if (shot && !text) text = 'What is on my screen?';
  pending.image = pending.doc = pending.shot = null; renderAttachments();
  input.value = ''; autoGrow();
  const c = ensureChat();
  const msg = { role: 'user', content: text };
  if (replyTo) { msg.replyTo = replyTo; setReply(null); }
  setSending(true);
  try {
    if (image) {
      try { msg.imageUrl = await api.uploadImage(image); }
      catch (err) { toast('Could not upload the image: ' + err.message); return; }
    }
    if (shot) { msg.screen = true; shots.set(msg, shot); }
    c.messages.push(msg);
    if (c.title === 'new chat' && text) { const t = splitDoc(text).text || text; c.title = t.slice(0, 40) + (t.length > 40 ? '…' : ''); }
    c.updatedAt = Date.now(); save(); renderChat(); renderList();
    if (researchTopic) await sendResearch(c, researchTopic); else await sendToModel(c);
  } finally { if (!controller) setSending(false); }
}

// Deep research (oeper+ / owners): the steps run in ai-research.js (a copy of shared/ai-research.js); this shows progress and saves the report as a normal reply.
async function sendResearch(c, topic) {
  controller = new AbortController(); setSending(true); setEmotion('working'); following = true;
  const wrap = el('div', 'msg assistant', `<div class="mark"></div><div class="col"><div class="status"></div><div class="bubble thinking"></div></div>`);
  const bubble = wrap.querySelector('.bubble'), statusEl = wrap.querySelector('.status');
  $('messages').appendChild(wrap); liveFace(wrap); follow();
  const show = md => { bubble.classList.remove('thinking'); renderAnswer(bubble, '', md, false); follow(); };
  let plan = null, report = '', lastPaint = 0;
  const prior = c.messages.slice(-3, -1).map(m => (m.role === 'user' ? 'Person: ' : 'epic AI: ') + String(m.content || '').slice(0, 500)).join('\n');
  try {
    const token = await acct.idToken();
    if (!token) { bubble.classList.remove('thinking'); bubble.textContent = 'Deep research is part of oeper+. Sign in with an oeper+ account to use it.'; bubble.classList.add('error'); return; }
    const out = await runResearch({
      base: api.AI, token, question: topic, context: prior, model: settings.model || undefined, signal: controller.signal,
      onPlan: p => { plan = p; show(`**Researching: ${p.title}**\n\n` + p.steps.map(s => '- ' + s.question).join('\n') + '\n\n*Searching…*'); },
      onProgress: p => {
        if (!plan || report) return;
        const line = p.phase === 'write' ? `*Read ${p.sources} sources. Writing the report…*` : p.phase === 'refine' ? '*Checking for gaps…*' : `*Searching and reading: ${Math.min(p.done + 1, p.total)} of ${p.total} searches, ${p.sources} pages so far…*`;
        show(`**Researching: ${plan.title}**\n\n` + plan.steps.map(s => '- ' + s.question).join('\n') + '\n\n' + line);
      },
      onReport: t => { report = t; const now = Date.now(); if (now - lastPaint >= Math.min(600, 100 + Math.floor(t.length / 150))) { lastPaint = now; show(t); } },
    });
    renderAnswer(bubble, '', out.report, true); follow();
    c.messages.push({ role: 'assistant', content: out.report });
    c.updatedAt = Date.now(); save(); renderList();
  } catch (err) {
    bubble.classList.remove('thinking'); statusEl.textContent = '';
    if (err.name === 'AbortError') { if (report) renderAnswer(bubble, '', report, true); else bubble.textContent = '(stopped)'; }
    else { bubble.textContent = err.plus ? 'Deep research is part of oeper+.' : (err.message || 'Deep research failed.'); bubble.classList.add('error'); }
  } finally { controller = null; setSending(false); endFace(bubble); }
}

const sessionNote = () => `[Session: you are the epic AI desktop app on the person's ${info.platform === 'darwin' ? 'Mac' : 'Windows PC'}, in your own window. You cannot see their screen unless a screenshot is attached to their message.]`;

async function sendToModel(c, { retried = false } = {}) {
  controller = new AbortController(); setSending(true); following = true;
  const signal = controller.signal;
  const lastUser = [...c.messages].reverse().find(m => m.role === 'user');
  const canLook = settings.screen !== 'off' && !retried && lastUser && !shots.has(lastUser) && !lastUser.imageUrl;
  const box = $('messages');
  const wrap = el('div', 'msg assistant', `<div class="mark"></div><div class="col"><div class="status"></div><div class="bubble thinking"></div></div>`);
  const col = wrap.querySelector('.col'), statusEl = wrap.querySelector('.status');
  let bubble = wrap.querySelector('.bubble');
  box.appendChild(wrap); liveFace(wrap); follow();
  let reasoning = '', content = '', timedOut = false, lastActivity = Date.now(), lastPaint = 0, paintTimer = null, sawText = false, busyWithTools = false, gestured = false;
  const asksScreen = t => canLook && t.trim() && ('<<screen>>'.startsWith(t.trim()) || t.trim().startsWith('<<screen>>'));
  const paint = () => {
    paintTimer = null; lastPaint = Date.now();
    if (asksScreen(content)) { statusEl.textContent = 'Looking at your screen…'; setEmotion('looking'); return; }
    statusEl.textContent = '';
    renderAnswer(bubble, reasoning, content); follow();
  };
  // a stalled connection gives up after 45 s; waiting for the person's OK or for a command is not a stall
  const watchdog = setInterval(() => { if (busyWithTools) lastActivity = Date.now(); else if (Date.now() - lastActivity > 45000) { timedOut = true; controller.abort(); } }, 5000);
  let answer = '', failed = false, answeredBy = null, rounds = 0;
  const turnRefs = makeRefs();
  const pics = [], steps = [];   // steps: { t: 'text', text } | { t: 'tool', card } in the order they happened
  // epic AI's tools on this computer (files of the chat's project, commands, the Browser pane, plugins); the worker hands calls back to us
  const tools = desk.native ? agent.toolsFor(c) : [];
  const turn = [];             // this turn's tool calls and results, sent along on every continuation
  try {
    const compact = await compactChat(c, () => save());
    const extra = sessionNote() + (canLook ? ' ' + SCREEN_HINT : '') + (tools.length ? '\n\n' + agent.agentPrompt(c) : '');
    const wire = await toWireMessages(compact.msgs, { summary: compact.summary, selfContext, memoryFacts: memory, memoryProfile: memProfile, memoryLearn: memLearn, extra, shots, chats, curId, refs: turnRefs });
    // the picture epic AI drew (or edited) in its previous reply, so "make it darker" / "remove the cat from it" can edit it: the worker only gets it when edit_image needs it
    let lastPicture;
    try {
      const prev = [...compact.msgs].reverse().find(m => m.role === 'assistant');
      const note = prev && prev.images && prev.images[prev.images.length - 1];
      const rec = note && await PicStore.get(note.id);
      if (rec && rec.data && rec.data.length < 1500000) lastPicture = 'data:' + (rec.mime || 'image/jpeg') + ';base64,' + rec.data;
    } catch {}
    for (;;) {
      let handoff = null;
      content = ''; reasoning = ''; sawText = false;
      await api.streamChat({
        messages: [...wire, ...turn], signal, model: settings.model, mode: settings.mode, clientTools: tools, lastPicture, kbTools: !!(user && memLearn),
        onActivity: () => { lastActivity = Date.now(); },
        onEvent: j => {
          if (j.clientCalls) { handoff = j.clientCalls; return; }
          if (j.kb) { for (const k of j.kb) turnRefs.add('Notes', String(k.title || 'Note') + (k.wrote ? ' (saved)' : '')); return; }
          if (j.status) { refFromStatus(turnRefs, j.status); if (!sawText) { statusEl.textContent = j.status; if (/^(Searching|Reading|Looking)/i.test(String(j.status))) setEmotion('searching'); } return; }
          if (j.model) { answeredBy = j.model; }
          else if (j.profile) { if (memLearn) { const next = applySection(memProfile, j.profile.section, j.profile.text); if (next !== memProfile) { memProfile = next; acct.saveProfile(next).catch(() => {}); if (memoryListener) memoryListener(); } } }
          else if (j.remember) { if (memLearn) acct.rememberFact(j.remember); }
          else if (j.updateMemory) { if (memLearn) acct.updateFact(j.updateMemory.old, j.updateMemory.new); }
          else if (j.forget) acct.forgetFact(j.forget);
          else if (j.setFollow) acct.setFollow(j.setFollow.handle, j.setFollow.follow);
          else if (j.image) {
            const im = j.image, id = 'pic_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            const note = { id, w: im.w || 0, h: im.h || 0, best: !!im.best, prompt: String(im.prompt || '').slice(0, 400) };
            pics.push(note);
            PicStore.put({ id, mime: im.mime, data: im.data, w: note.w, h: note.h, best: note.best, prompt: note.prompt });
            bubble.classList.remove('thinking'); sawText = true;
            col.appendChild(picNode(note, { mime: im.mime, data: im.data })); follow();
          }
        },
        onDelta: (cn, rs) => {
          content = cn; reasoning = rs;
          if (!gestured && cn.length >= 12) { gestured = true; const g = gestureFor(cn); if (g) flashEmotion(g, GESTURE_MS[g], 'speaking'); }
          if (!sawText) { sawText = true; setEmotion('speaking'); bubble.classList.remove('thinking'); statusEl.textContent = ''; }
          const gap = Math.min(600, 100 + Math.floor((rs.length + cn.length) / 150));
          const wait = gap - (Date.now() - lastPaint);
          if (wait <= 0) paint(); else if (!paintTimer) paintTimer = setTimeout(paint, wait);
        },
      });
      if (paintTimer) { clearTimeout(paintTimer); paintTimer = null; }
      bubble.classList.remove('thinking');
      answer = splitThinking(reasoning, content, true).answer;
      const askedForScreen = canLook && !rounds && !handoff && answer.trim().startsWith('<<screen>>');
      if (!askedForScreen) {
        statusEl.textContent = '';
        if (content || reasoning) renderAnswer(bubble, reasoning, content, true);
        if (answer.trim()) steps.push({ t: 'text', text: answer });
        else if (!reasoning) bubble.remove();
      }
      if (!handoff || !Array.isArray(handoff.calls) || !handoff.calls.length) break;
      // run the calls meant for this app (asking first where needed), then go on with every result
      if (++rounds > 40) { steps.push({ t: 'text', text: '*I stopped here: that was a lot of steps for one message. Say "go on" to let me continue.*' }); col.appendChild(el('div', 'bubble', '<p><em>Stopped after many steps. Say "go on" to continue.</em></p>')); break; }
      busyWithTools = true;
      const results = [];
      for (const call of handoff.calls) {
        if (signal.aborted) break;
        const pendingEl = el('div', 'tool-step running', `<span class="ms spin">progress_activity</span><span class="lbl"></span>`);
        pendingEl.querySelector('.lbl').textContent = agent.pendingLabel(call);
        col.appendChild(pendingEl); follow();
        const r = await agent.run(call, c, { place: node => { pendingEl.before(node); follow(); } }, signal);
        pendingEl.replaceWith(agent.cardEl(r.card)); follow();
        steps.push({ t: 'tool', card: agent.storedCard(r.card) });
        results.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: String(r.content).slice(0, 23800) });
      }
      busyWithTools = false; lastActivity = Date.now();
      if (signal.aborted) { const e = new Error('stopped'); e.name = 'AbortError'; throw e; }
      const asst = { role: 'assistant', content: String(handoff.assistant.content || '').slice(0, 3900), tool_calls: handoff.assistant.tool_calls };
      turn.push(asst, ...(handoff.results || []).map(m => ({ ...m, content: String(m.content || '').slice(0, 23800) })), ...results);
      // the worker takes up to 160 messages: the oldest tool rounds of this turn go first
      while (wire.length + turn.length > 150) { const next = turn.findIndex((m, k) => k > 0 && m.role === 'assistant'); if (next < 0) break; turn.splice(0, next); }
      bubble = el('div', 'bubble thinking'); col.appendChild(bubble); follow();
    }
  } catch (err) {
    failed = true;
    busyWithTools = false;
    if (paintTimer) { clearTimeout(paintTimer); paintTimer = null; }
    bubble.classList.remove('thinking'); statusEl.textContent = '';
    if (timedOut) { bubble.textContent = content || 'The connection stalled and never responded. Try again.'; bubble.classList.add('error'); }
    else if (err.name === 'AbortError') { if (!content) bubble.textContent = '(stopped)'; }
    else { bubble.textContent = content || (err.isLimit ? err.message : 'Could not reach epic AI: ' + err.message); bubble.classList.add('error'); }
  } finally {
    clearInterval(watchdog); controller = null; setSending(false); endFace(bubble, content, gestured);
  }
  // it could not tell what the message refers to: look at the screen (asking first unless allowed) and ask again, once
  if (!failed && canLook && !rounds && answer.trim().startsWith('<<screen>>')) {
    statusEl.textContent = ''; bubble.remove();
    const go = async () => {
      card.remove(); col.appendChild(el('div', 'status', 'Looking at your screen…')); setEmotion('looking');
      const r = await D.captureScreen({ hideWindow: true });
      wrap.remove();
      if (!r.dataUrl) { screenProblem(r.error); return; }
      lastUser.screen = true; shots.set(lastUser, r.dataUrl); save(); renderChat();
      await sendToModel(c, { retried: true });
    };
    const card = el('div', 'ask-screen', '<span class="ms">screenshot_monitor</span><span>epic AI wants to look at your screen to answer.</span>');
    if (settings.screen === 'auto') { col.appendChild(card); go(); return; }
    const yes = el('button', null, 'Show my screen'), no = el('button', 'ghost', 'No thanks');
    yes.addEventListener('click', go);
    no.addEventListener('click', async () => { wrap.remove(); lastUser.noScreen = true; c.messages.push({ role: 'assistant', content: "No problem. Tell me what you mean, or attach what you're looking at, and I'll help." }); save(); renderChat(); });
    card.append(yes, no); col.appendChild(card); follow();
    return;
  }
  const usedTools = steps.some(s => s.t === 'tool');
  // a stopped or failed reply that already changed things is kept, so the chat shows what happened
  if (failed && usedTools && content) steps.push({ t: 'text', text: splitThinking(reasoning, content, true).answer });
  const finalAnswer = steps.filter(s => s.t === 'text').map(s => s.text).join('\n\n').trim();
  if ((finalAnswer || pics.length || usedTools) && (!failed || usedTools)) {
    const reply = { role: 'assistant', content: finalAnswer || '' }; if (pics.length) reply.images = pics;
    if (usedTools) reply.steps = steps;
    { const rl = turnRefs.list(); if (rl.length) reply.refs = rl; }
    // only worth showing when it isn't the everyday model: a pick of yours, or a fallback when your pick failed
    if (answeredBy && (answeredBy.fellBack || (modelList.def && answeredBy.key !== modelList.def))) reply.model = { label: String(answeredBy.label || answeredBy.key || '').slice(0, 40), fellBack: !!answeredBy.fellBack };
    c.messages.push(reply); c.updatedAt = Date.now(); save();
    if (!failed) renderChat(true);
    if (settings.notify && !document.hasFocus() && finalAnswer && !failed) {
      try { const n = new Notification('epic AI replied', { body: finalAnswer.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) }); n.onclick = () => D.focus(); } catch {}
    }
  } else if (!failed && !finalAnswer && (content || reasoning)) { wrap.remove(); }
  renderList(); refreshUsage();
}

// ── screen ──
function screenProblem(code) {
  if (code === 'permission') { toast('Allow epic AI to record the screen in System Settings → Privacy & Security → Screen Recording, then try again.', 6000); D.openScreenSettings(); }
  else toast('Could not capture the screen' + (code && code !== 'empty' ? ': ' + code : '.'));
}
async function lookAtScreen(question) {
  const btn = $('screenBtn'); btn.classList.add('busy');
  try {
    const r = await D.captureScreen({ hideWindow: true });
    if (!r.dataUrl) { screenProblem(r.error); return; }
    pending.shot = r.dataUrl; renderAttachments();
    if (question) { $('input').value = question; send(); } else $('input').focus();
  } finally { btn.classList.remove('busy'); }
}

// ── attachments ──
function renderAttachments() {
  const row = $('attachRow'); row.innerHTML = '';
  const add = (thumb, name, sub, onRemove) => {
    const a = el('div', 'att', `${thumb ? `<img src="${thumb}">` : '<span class="ms">description</span>'}<div><div class="nm">${escHtml(name)}</div><div class="sub">${escHtml(sub || '')}</div></div><button class="x" title="Remove"><span class="ms">close</span></button>`);
    a.querySelector('.x').addEventListener('click', () => {
      const go = () => { onRemove(); renderAttachments(); };
      if (!a.animate) return go();
      const anim = a.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.8)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
      anim.onfinish = go;
    });
    row.appendChild(a);
  };
  if (pending.shot) add(pending.shot, 'My screen', 'sent once, not saved', () => { pending.shot = null; });
  if (pending.image) add(URL.createObjectURL(pending.image), 'Image', '', () => { pending.image = null; });
  if (pending.doc) add(null, pending.doc.title, pending.doc.note || '', () => { pending.doc = null; });
}
async function attachFile(file) {
  if (!file) return;
  try {
    if (isImage(file)) { try { pending.image = await api.resizeImage(file); } catch { pending.image = file; } }
    else { const r = await readFileForAI(file, { maxChars: 24000 }); pending.doc = { title: r.title, text: r.text, note: r.note }; }
    renderAttachments(); $('input').focus();
  } catch (err) { toast(err.message || 'Could not read that file'); }
}
$('attachBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; attachFile(f); });
$('input').addEventListener('paste', e => {
  for (const it of e.clipboardData ? e.clipboardData.items : []) if (it.kind === 'file' && it.type.startsWith('image/')) { e.preventDefault(); attachFile(it.getAsFile()); return; }
});
let dragDepth = 0;
addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragDepth++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) attachFile(f); });

// ── voice ──
let rec = null;
async function toggleMic() {
  const b = $('micBtn');
  if (rec) { rec.stop(); return; }
  if (!user) { toast('Sign in to use voice.'); return; }
  if (!(await D.micAccess())) { toast('Allow the microphone for epic AI in your system settings.'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('No microphone available.'); return; }
  const chunks = [];
  const mr = new MediaRecorder(stream, MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? { mimeType: 'audio/webm;codecs=opus' } : undefined);
  rec = mr; b.classList.add('rec'); $('hint').textContent = 'Listening… tap the microphone again when you are done';
  const limit = setTimeout(() => mr.state === 'recording' && mr.stop(), 60000);
  mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  mr.onstop = async () => {
    clearTimeout(limit); stream.getTracks().forEach(t => t.stop()); rec = null; b.classList.remove('rec');
    const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
    if (blob.size < 1500) { $('hint').textContent = ''; return; }
    $('hint').textContent = 'Writing that down…';
    try {
      const text = await api.transcribe(blob);
      if (text) { const i = $('input'); i.value = (i.value ? i.value + ' ' : '') + text; autoGrow(); i.focus(); }
      else toast('I did not catch that.');
    } catch (err) { toast(err.message); }
    $('hint').textContent = '';
  };
  mr.start();
}
$('micBtn').addEventListener('click', toggleMic);
$('replyBarClose').addEventListener('click', () => setReply(null));

// ── composer ──
$('sendBtn').addEventListener('click', () => controller ? controller.abort() : send());
$('input').addEventListener('input', autoGrow);
$('input').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!controller) send(); } });
$('screenBtn').addEventListener('click', () => lookAtScreen());
$('newChat').addEventListener('click', newChat);
$('sideToggle').addEventListener('click', () => document.body.classList.toggle('side-closed'));
$('settingsBtn').addEventListener('click', openSettings);
$('acct').addEventListener('click', openAccount);

function newChat(projectId) {
  if (controller) controller.abort();
  setReply(null);
  closePage();
  const c = chats[0];
  if (c && !c.messages.length) curId = c.id; else { const n = makeChat(); chats.unshift(n); curId = n.id; }
  const pid = typeof projectId === 'string' && desk.projects.get(projectId) ? projectId : undefined;
  if (pid) cur().projectId = pid; else delete cur().projectId;
  save(); renderChat(); renderList(); $('input').focus();
}
function openChatById(id) {
  if (!chats.some(c => c.id === id)) return;
  if (id !== curId) setReply(null);
  if (controller && id !== curId) controller.abort();
  closePage(); curId = id; save(); renderChat(); renderList();
}
/** puts the open chat in a project (its folder becomes epic AI's working folder); null takes it out */
function attachProject(pid) {
  const c = ensureChat();
  if (pid) c.projectId = pid; else delete c.projectId;
  save(); renderChips(); renderList(); desk.emit('chat');
}
function renderChips() {
  if (!desk.native) return;
  const pr = desk.chatProject(cur());
  const fc = $('folderChip');
  fc.querySelector('.lbl').textContent = pr ? pr.name : 'Open a folder';
  fc.classList.toggle('set', !!pr); fc.title = pr ? pr.folder : 'Give epic AI a folder to work in for this chat';
  const mc = $('modeChip');
  mc.hidden = !pr;
  if (pr) { const m = pr.mode || 'ask'; mc.querySelector('.lbl').textContent = m === 'all' ? 'Allow everything' : m === 'edits' ? 'Accept edits' : 'Ask first'; mc.classList.toggle('warn', m === 'all'); }
}
if (desk.native) {
  $('folderChip').addEventListener('click', e => {
    const pr = desk.chatProject(cur());
    sh.showMenu(e.currentTarget, 'Folder for this chat', [
      ...desk.projects.list.slice(0, 8).map(p => ({ icon: p.id === (pr && pr.id) ? 'check' : 'folder', label: p.name, fn: () => attachProject(p.id) })),
      { icon: 'create_new_folder', label: 'Open a folder…', fn: async () => { const p = await desk.pickProjectFolder(); if (p) attachProject(p.id); } },
      ...(pr ? [{ icon: 'folder_off', label: 'No folder', fn: () => attachProject(null) }, { icon: 'tune', label: 'Project settings', fn: () => showPage('projects', pr.id) }] : []),
    ]);
  });
  $('modeChip').addEventListener('click', e => {
    const pr = desk.chatProject(cur()); if (!pr) return;
    sh.showMenu(e.currentTarget, 'What epic AI may do without asking', Object.entries(desk.MODES).map(([k, v]) => ({ icon: (pr.mode || 'ask') === k ? 'check' : k === 'all' ? 'warning' : 'shield', label: v, fn: () => { desk.projects.update(pr.id, { mode: k }); renderChips(); } })));
  });
  desk.on('projects', () => { renderChips(); renderList(); });
}

// ── chat list ──
let activeNotebook = null;
function renderNotebooks() {
  const box = $('notebookList'); box.innerHTML = '';
  for (const n of sh.shelf.notebooks) {
    const it = el('button', 'chat-item' + (n.id === activeNotebook ? ' active' : ''), `<span class="ms nb-ic">menu_book</span><span class="name">${escHtml(n.name)}</span><span class="nb-count">${n.chats.length}</span><span class="del" title="More"><span class="ms">more_vert</span></span>`);
    const gone = id => { if (activeNotebook === id) activeNotebook = null; };
    it.addEventListener('click', e => {
      if (e.target.closest('.del')) { sh.openNotebookMenu(n.id, e.target.closest('.del'), gone); return; }
      activeNotebook = activeNotebook === n.id ? null : n.id; renderList();
    });
    it.addEventListener('contextmenu', e => { e.preventDefault(); sh.openNotebookMenu(n.id, { x: e.clientX, y: e.clientY }, gone); });
    box.appendChild(it);
  }
}
function openChatMenu(c, anchor) {
  const pinned = sh.shelf.pinned.includes(c.id);
  sh.showMenu(anchor, c.title, [
    { icon: 'ios_share', label: 'Share conversation', fn: () => sh.openShare(c) },
    { icon: 'push_pin', label: pinned ? 'Unpin' : 'Pin', fn: () => { sh.shelf.pinned = pinned ? sh.shelf.pinned.filter(x => x !== c.id) : [...sh.shelf.pinned, c.id]; sh.saveShelf(); renderList(); } },
    { icon: 'menu_book', label: 'Add to notebook', keepOpen: true, fn: () => sh.openNotebookPicker(c, anchor) },
    { icon: 'edit', label: 'Rename', fn: async () => { if (await sh.renameChat(c)) { save(); renderChat(true); renderList(); } } },
    { icon: 'delete', label: 'Delete', danger: true, fn: () => deleteChat(c.id) },
  ]);
}
function renderList() {
  renderNotebooks();
  const nb = sh.shelf.notebooks.find(n => n.id === activeNotebook); if (!nb) activeNotebook = null;
  const box = $('chatList'), q = '';
  box.innerHTML = '';
  if (nb) {
    const bar = el('div', 'nb-filter', `<span class="ms">menu_book</span><span class="name">In ${escHtml(nb.name)}</span><button class="act" title="Show all chats"><span class="ms">close</span></button>`);
    bar.querySelector('button').addEventListener('click', () => { activeNotebook = null; renderList(); });
    box.appendChild(bar);
  }
  const isPinned = c => sh.shelf.pinned.includes(c.id);
  const list = chats.filter(c => c.messages.length && (!nb || nb.chats.includes(c.id)) && (!q || (c.title || '').toLowerCase().includes(q) || c.messages.some(m => (m.content || '').toLowerCase().includes(q))))
    .sort((a, b) => (isPinned(b) - isPinned(a)) || (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!list.length) { box.appendChild(el('div', 'empty-list', q ? 'No chats match.' : nb ? "Open a chat's menu and choose Add to notebook." : 'Your chats show up here.')); return; }
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const day = 86400000; let group = '';
  const snippetFor = (c, q) => {
    if ((c.title || '').toLowerCase().includes(q)) return '';
    for (const m of c.messages) {
      const t = String(m.content || ''), i = t.toLowerCase().indexOf(q); if (i < 0) continue;
      const a = Math.max(0, i - 24); return '<span class="snip">' + (a > 0 ? '…' : '') + escHtml(t.slice(a, i + q.length + 46).replace(/\*\*|__|`|^#{1,6}\s+|!?\[([^\]]*)\]\([^)]*\)?/gm, '$1').replace(/\s+/g, ' ')) + '</span>';
    }
    return '';
  };
  const item = (c, extra) => {
    const it = el('button', 'chat-item' + (c.id === curId ? ' active' : '') + (extra || ''), `<span class="nm"><span class="name">${escHtml(c.title || 'new chat')}</span>${q ? snippetFor(c, q) : ''}</span>${isPinned(c) ? '<span class="ms pin-ind" title="Pinned">push_pin</span>' : ''}<span class="del" title="More"><span class="ms">more_vert</span></span>`);
    it.addEventListener('click', e => {
      if (e.target.closest('.del')) { openChatMenu(c, e.target.closest('.del')); return; }
      openChatById(c.id);
      if (innerWidth < 760) document.body.classList.add('side-closed');
    });
    it.addEventListener('contextmenu', e => { e.preventDefault(); openChatMenu(c, { x: e.clientX, y: e.clientY }); });
    return it;
  };
  // like the Claude app: pinned first, then each project with its latest chats, then everything else by day
  const pinned = list.filter(isPinned);
  if (pinned.length) { box.appendChild(el('div', 'chat-group', 'Pinned')); pinned.forEach(c => box.appendChild(item(c))); }
  const rest = list.filter(c => !isPinned(c));
  if (!nb && desk.native) {
    let titled = false;
    for (const p of desk.projects.list) {
      const mine = rest.filter(c => c.projectId === p.id);
      if (!mine.length) continue;
      if (!titled) { titled = true; box.appendChild(el('div', 'chat-group', 'Projects')); }
      const head = el('div', 'proj-group', `<span class="ms">folder</span><span class="name">${escHtml(p.name)}</span><button class="act" title="New chat in ${escHtml(p.name)}"><span class="ms">add</span></button>`);
      head.addEventListener('click', e => { if (e.target.closest('.act')) newChat(p.id); else showPage('projects', p.id); });
      box.appendChild(head);
      mine.slice(0, 5).forEach(c => box.appendChild(item(c, ' in-proj')));
      if (mine.length > 5) { const more = el('button', 'chat-item in-proj more', `<span class="name">${mine.length - 5} more…</span>`); more.onclick = () => showPage('projects', p.id); box.appendChild(more); }
    }
  }
  const loose = !nb && desk.native ? rest.filter(c => !c.projectId || !desk.projects.get(c.projectId)) : rest;
  for (const c of loose) {
    const t = c.updatedAt || 0;
    const g = t >= today.getTime() ? 'Today' : t >= today.getTime() - day ? 'Yesterday' : t >= today.getTime() - 7 * day ? 'Previous 7 days' : 'Older';
    if (g !== group) { group = g; box.appendChild(el('div', 'chat-group', g)); }
    box.appendChild(item(c));
  }
}
function deleteChat(id) {
  sh.forgetChat(id);
  chats = chats.filter(c => c.id !== id);
  if (curId === id) { curId = chats[0] ? chats[0].id : null; }
  save(); renderChat(); renderList();
}
$('newNotebook').addEventListener('click', () => sh.newNotebook(null));
$('navSearch').addEventListener('click', () => openSearch());
document.querySelectorAll('.nav-item[data-page]').forEach(b => b.addEventListener('click', () => { if (pageOpen() === b.dataset.page) { closePage(); renderChat(true); } else showPage(b.dataset.page); }));
// Ctrl+` opens or closes the terminal, Ctrl+K searches (the native shortcuts handler sends 'search')
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === '`' && desk.native) { e.preventDefault(); layout.toggle('terminal'); } });

// ── dialogs ──
function dialog(html) {
  const o = $('overlay'); o.innerHTML = `<div class="dialog">${html}</div>`; o.classList.add('open');
  const close = () => { o.classList.remove('open'); o.innerHTML = ''; memoryListener = null; };
  o.onclick = e => { if (e.target === o) close(); };
  o.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  return { root: o.firstElementChild, close };
}
addEventListener('keydown', e => { if (e.key === 'Escape') { $('overlay').classList.remove('open'); $('overlay').innerHTML = ''; memoryListener = null; } });
const kfmt = n => n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
const planName = u => !u ? 'Guest' : u.plan === 'plus' ? 'oeper+' : u.signedIn === false ? 'Guest' : 'Free';

async function refreshUsage() {
  usage = await api.usage();
  const plan = $('acctPlan');
  if (!usage) { plan.textContent = user ? 'Signed in' : 'Sign in for more'; return; }
  if (!user) plan.textContent = `Guest · ${Math.max(0, usage.messageLimit - usage.messagesUsed)} of ${usage.messageLimit} messages left`;
  else plan.textContent = `${planName(usage)} · ${Math.max(0, 100 - Math.min(100, Math.round(usage.used / usage.limit * 100)))}% left today`;
}

function signInCard() {
  return `<div class="signin-card"><svg class="epic-mark" viewBox="0 0 381 486" aria-hidden="true"><g fill="currentColor"><rect x="2" width="80" height="300" rx="40"/><rect x="297" width="80" height="300" rx="40"/></g><path d="M40 421C140 454.333 240 454.333 340 421" fill="none" stroke="currentColor" stroke-width="80" stroke-linecap="round"/></svg>
    <h2>Sign in to epic AI</h2><div class="sub">Your chats and what epic AI remembers follow you between this app, the website and your phone. Signed-in people get a bigger daily allowance and voice input.</div>
    <button class="btn g-btn" id="doSignIn"><span class="ms">login</span>Continue with Google</button>
    <div class="fine">Sign-in opens in your browser. By continuing you agree to the <a data-link="https://oeper.dev/terms">terms</a> and <a data-link="https://oeper.dev/privacy">privacy policy</a>.</div></div>`;
}
function wireLinks(root) { root.querySelectorAll('[data-link]').forEach(a => a.addEventListener('click', () => D.openExternal(a.dataset.link))); }

function openAccount() {
  if (!user) {
    const d = dialog(signInCard() + '<div class="actions"><button class="btn ghost" data-close>Not now</button></div>');
    wireLinks(d.root);
    d.root.querySelector('#doSignIn').addEventListener('click', async e => {
      e.target.closest('button').disabled = true;
      try { await acct.signIn(); d.close(); toast('Signed in'); } catch (err) { toast(err.message || 'Sign-in did not finish'); e.target.closest('button').disabled = false; }
    });
    return;
  }
  const u = usage, pct = u ? Math.min(100, Math.round(u.used / u.limit * 100)) : 0;
  const reset = u ? new Date(u.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  const d = dialog(`<h2>${escHtml(profile ? profile.name : 'Account')}</h2><div class="sub">${escHtml(user.email)}${profile && profile.handle ? ' · @' + escHtml(profile.handle) : ''}</div>
    <span class="plan-badge">${planName(u).toUpperCase()}</span>
    ${u ? `<div class="meter"><div style="width:${pct}%"></div></div><div class="sub" style="margin-bottom:6px"><b>${kfmt(Math.round(Math.min(u.used, u.limit)))} of ${kfmt(u.limit)}</b> neurons used today · resets at ${reset}${u.bonus ? `<br><b>${kfmt(Math.round(u.bonus))}</b> bonus neurons saved up` : ''}</div>` : ''}
    <div class="row"><div style="flex:1"><div class="t">Have a code?</div><input type="text" id="code" placeholder="Enter a code" autocomplete="off" spellcheck="false"><div class="msg-line" id="codeMsg"></div></div><button class="btn" id="redeemBtn">Redeem</button></div>
    <div class="row" style="display:block"><div class="t">Your memory file</div><div class="d">epic AI keeps notes about you here so it can help you better over time. You can read and change anything: what you write is treated as the truth, and it is saved to your account only.</div>
      <label class="memory-learn"><input type="checkbox" id="memLearn"> Let epic AI learn about me as we chat (and ask the odd question to get to know me)</label>
      <textarea id="memFile" class="memory-file" spellcheck="false" placeholder="Nothing here yet. epic AI fills this in as you chat, or write your own notes, e.g.&#10;## About you&#10;- call me Sam&#10;## Preferences&#10;- keep answers short"></textarea>
      <div class="memory-bar"><button class="btn" id="memSave" disabled>Save</button><button class="btn ghost" id="memKnow">Get to know me</button><span style="flex:1"></span><span class="d" id="memCount"></span></div>
      <div class="t" style="margin-top:10px">Quick facts it saved</div><div class="memory-list" id="memList"></div></div>
    <div class="actions"><button class="btn danger" id="signOut">Sign out</button><button class="btn ghost" data-close>Close</button></div>`);
  let memDirty = false;
  const memFile = d.root.querySelector('#memFile'), memSave = d.root.querySelector('#memSave'), memLearnEl = d.root.querySelector('#memLearn'), memCount = d.root.querySelector('#memCount');
  memFile.addEventListener('input', () => { memDirty = true; memSave.disabled = false; memCount.textContent = memFile.value.length + ' / ' + PROFILE_MAX; });
  memSave.addEventListener('click', async () => { memSave.disabled = true; try { await acct.saveProfile(memFile.value); memProfile = memFile.value.slice(0, PROFILE_MAX); memDirty = false; toast('Saved'); } catch { memSave.disabled = false; toast('Could not save'); } });
  memLearnEl.addEventListener('change', () => { memLearn = memLearnEl.checked; acct.setLearn(memLearn); });
  d.root.querySelector('#memKnow').addEventListener('click', () => {
    if (!memLearn) { memLearn = true; acct.setLearn(true); }
    d.close(); newChat(); $('input').value = GET_TO_KNOW; send();
  });
  const renderMem = () => {
    if (!memDirty) { memFile.value = memProfile; memSave.disabled = true; }
    memLearnEl.checked = memLearn; memCount.textContent = memFile.value.length + ' / ' + PROFILE_MAX;
    const l = d.root.querySelector('#memList'); if (!l) return; l.innerHTML = '';
    // add your own, then the facts newest first, grouped by when epic AI learned them; each can be edited or forgotten
    const add = el('form', 'fact-add', '<input maxlength="300" placeholder="Add something for epic AI to remember"><button class="btn ghost" type="submit">Add</button>');
    add.addEventListener('submit', e => { e.preventDefault(); const v = add.firstChild.value.trim(); if (v) { acct.rememberFact(v); add.firstChild.value = ''; } });
    l.appendChild(add);
    if (!memory.length) l.appendChild(el('div', 'd', 'Nothing yet.'));
    for (const g of factTimeline(memory, memTimes)) {
      l.appendChild(el('div', 'fact-when', escHtml(g.label)));
      for (const { fact: f, at } of g.items) {
        const r = el('div', 'fact', `<span>${escHtml(f)}${at ? `<small>${escHtml(factAge(at))}</small>` : ''}</span>`);
        const ed = el('button', 'act', '<span class="ms">edit</span>'); ed.title = 'Edit';
        ed.addEventListener('click', () => {
          const inp = el('input', 'fact-edit'); inp.maxLength = 300; inp.value = f; r.replaceChildren(inp); inp.focus(); inp.select();
          let done = false;
          const finish = save => { if (done) return; done = true; const v = inp.value.trim(); if (save && v && v !== f) acct.updateFact(f, v); else renderMem(); };
          inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
          inp.addEventListener('blur', () => finish(true));
        });
        const x = el('button', 'act', '<span class="ms">close</span>'); x.title = 'Forget this'; x.addEventListener('click', () => acct.forgetFact(f));
        r.append(ed, x); l.appendChild(r);
      }
    }
  };
  renderMem(); memoryListener = renderMem;
  const go = async () => {
    const code = d.root.querySelector('#code').value.trim(), msg = d.root.querySelector('#codeMsg');
    if (!code) return; const b = d.root.querySelector('#redeemBtn'); b.disabled = true; msg.className = 'msg-line'; msg.textContent = '';
    try { const r = await api.redeem(code); msg.className = 'msg-line ok'; msg.textContent = `Redeemed. You got ${r.summary}.`; d.root.querySelector('#code').value = ''; refreshUsage(); }
    catch (err) { msg.className = 'msg-line bad'; msg.textContent = err.message; }
    b.disabled = false;
  };
  d.root.querySelector('#redeemBtn').addEventListener('click', go);
  d.root.querySelector('#code').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  d.root.querySelector('#signOut').addEventListener('click', async () => { await acct.signOutUser(); d.close(); toast('Signed out'); });
}

async function openSettings() {
  const login = await D.getLogin();
  const sw = (id, on) => `<button class="switch${on ? ' on' : ''}" id="${id}" role="switch" aria-checked="${!!on}"></button>`;
  const d = dialog(`<h2>Settings</h2><div class="sub">epic AI ${escHtml(info.version)}</div>
    <h3 class="grp">Look and feel</h3>
    <div class="row"><div><div class="t">Appearance</div></div><select id="theme"><option value="system">Match system</option><option value="dark">Dark</option><option value="light">Light</option><option value="glass-dark">Glass dark</option><option value="glass-light">Glass light</option></select></div>
    <h3 class="grp">Voice</h3>
    <div class="row vrow"><div style="flex:1"><div class="t">Reading voice</div><div class="d">The voice used when you press the speaker under an answer.</div><div id="voiceHost" class="vhost"></div></div></div>
    <h3 class="grp">epic AI</h3>
    <div class="row"><div><div class="t">Looking at your screen</div><div class="d">When a message points at something epic AI can't see ("this error", "that window"), it can ask to look at your screen. Screenshots are sent once and never stored.</div></div><select id="screenMode"><option value="ask">Ask me first</option><option value="auto">Look automatically</option><option value="off">Never</option></select></div>
    <div class="row"><div><div class="t">Google Docs and Sheets</div><div class="d" id="gDesc">Sign in to connect.</div></div><button class="btn ghost" id="gBtn" disabled>Connect</button></div>
    <h3 class="grp">This computer</h3>
    <div class="row"><div><div class="t">Notify me when an answer is ready</div><div class="d">Only when epic AI isn't the window you're looking at.</div></div>${sw('swNotify', settings.notify)}</div>
    <div class="row"><div><div class="t">Start epic AI when I sign in to my computer</div></div>${sw('swLogin', login)}</div>
    <div class="row"><div><div class="t">Quick entry</div><div class="d">Press ${info.platform === 'darwin' ? '⌘⇧Space' : 'Ctrl+Shift+Space'} anywhere to ask without opening the app. In the box, the screen button adds a screenshot.</div></div></div>
    <h3 class="grp">Help</h3>
    <div class="row"><div><div class="t">Help</div></div><div><button class="btn ghost" data-link="https://oeper.dev/feedback">Send feedback</button> <button class="btn ghost" data-link="https://oeper.dev/usage">Usage</button></div></div>
    <div class="actions"><button class="btn" data-close>Done</button></div>`);
  wireLinks(d.root);
  mountVoicePicker(d.root.querySelector('#voiceHost'));
  d.root.querySelector('#theme').value = settings.theme; d.root.querySelector('#screenMode').value = settings.screen;
  d.root.querySelector('#theme').addEventListener('change', e => { settings.theme = e.target.value; saveSettings(); applyTheme(); });
  d.root.querySelector('#screenMode').addEventListener('change', e => { settings.screen = e.target.value; saveSettings(); });
  const flip = (id, fn) => d.root.querySelector(id).addEventListener('click', e => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-checked', on); fn(on); });
  flip('#swNotify', on => { settings.notify = on; saveSettings(); if (on && Notification.permission === 'default') Notification.requestPermission(); });
  flip('#swLogin', on => D.setLogin(on));
  // Google Docs / Sheets: connect opens Google's page in the browser; coming back to this window re-reads the status
  const gBtn = d.root.querySelector('#gBtn'), gDesc = d.root.querySelector('#gDesc');
  let gOn = false;
  const gRefresh = async () => {
    if (!user) { gDesc.textContent = 'Sign in to connect.'; gBtn.disabled = true; return; }
    try {
      const s = await api.googleStatus(); gOn = !!s.connected;
      gDesc.textContent = !s.configured ? 'Not set up yet.' : gOn ? 'Connected' + (s.googleEmail ? ' as ' + s.googleEmail : '') + '. epic AI can create Docs and Sheets, and read or add to ones you paste the link of.' : "Lets epic AI create Google Docs and Sheets, and read or add to ones you paste the link of. It can't browse the rest of your Drive.";
      gBtn.textContent = gOn ? 'Disconnect' : 'Connect'; gBtn.disabled = !s.configured;
    } catch (err) { gDesc.textContent = err.message; }
  };
  gBtn.addEventListener('click', async () => {
    gBtn.disabled = true;
    try { if (gOn) await api.googleDisconnect(); else D.openExternal(await api.googleConnectUrl()); } catch (err) { gDesc.textContent = err.message; }
    await gRefresh();
  });
  const gFocus = () => gRefresh();
  addEventListener('focus', gFocus);
  const gObs = new MutationObserver(() => { if (!document.body.contains(d.root)) { removeEventListener('focus', gFocus); gObs.disconnect(); } });
  gObs.observe(document.body, { childList: true, subtree: true });
  gRefresh();
}

// ── account state ──
const accountListeners = [];
acct.onUser(async u => {
  user = u; profile = null; selfContext = '';
  accountListeners.forEach(f => { try { f(); } catch {} });
  desk.emit('account');
  loadModels();
  if (unsubChats) { unsubChats(); unsubChats = null; } if (unsubMemory) { unsubMemory(); unsubMemory = null; }
  memory = []; memProfile = ''; memLearn = true;
  const av = $('acctAvatar');
  if (!u) { $('acctName').textContent = 'Guest'; av.innerHTML = '<span class="ms">person</span>'; refreshUsage(); return; }
  $('acctName').textContent = u.displayName || 'Signed in';
  if (u.photoURL) { av.innerHTML = ''; const im = el('img'); im.src = u.photoURL; im.referrerPolicy = 'no-referrer'; av.appendChild(im); }
  unsubMemory = acct.watchMemory(m => { memory = m.facts; memTimes = m.times || {}; memProfile = m.profile; memLearn = m.learn; if (memoryListener) memoryListener(); });
  unsubChats = acct.watchChats(cloud => {
    const byId = new Map(chats.map(c => [c.id, c]));
    for (const c of cloud) { const e = byId.get(c.id); if (!e || (c.updatedAt || 0) > (e.updatedAt || 0)) byId.set(c.id, c); }
    const merged = [...byId.values()];
    const changed = JSON.stringify(merged) !== JSON.stringify(chats);
    if (!changed) return;
    chats = merged; if (!chats.some(c => c.id === curId) && chats.length) curId = chats[0].id;
    applyingCloud = true; save(); applyingCloud = false;
    if (!controller) renderChat(); renderList();
    acct.pushChats(chats);   // a new device ends up with the merged result on both sides
  });
  profile = await acct.profileOf(u);
  $('acctName').textContent = profile.name;
  selfContext = await acct.selfContextFor(u, profile);
  refreshUsage();
});

// ── model and mode pickers (models other than the everyday one need oeper+; the worker checks that again) ──
const modelList = { def: '' };
const MODES = [['', 'Straight talk'], ['gentle', 'Gentle'], ['roast', 'Roast me'], ['brief', 'Brief'], ['study', 'Study (tutor)']];
function fillModes() {
  const s = $('modePick'); s.innerHTML = MODES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  s.value = MODES.some(m => m[0] === settings.mode) ? settings.mode : '';
}
async function loadModels() {
  const r = await api.models();
  const s = $('modelPick');
  if (!r || !Array.isArray(r.models) || !r.models.length) { s.hidden = true; return; }
  modelList.def = r.default || r.models[0].key;
  s.innerHTML = r.models.map(m => `<option value="${escHtml(m.key)}"${m.locked ? ' disabled' : ''}>${escHtml(m.label)}${m.locked ? ' (oeper+)' : ''}</option>`).join('');
  const ok = r.models.find(m => m.key === settings.model && !m.locked);
  s.value = ok ? ok.key : modelList.def;
  s.hidden = true;
  modelList.items = r.models; paintModelBtn();
  s.title = (r.models.find(m => m.key === s.value) || {}).note || 'Model';
}
// "epic AI Gemma v": the header button is the model picker (the hidden select keeps the value)
const shortModel = l => String(l || '').replace(/^claude\s+/i, '').split(/\s+/)[0];
function paintModelBtn() {
  const items = modelList.items || [], cur = items.find(m => m.key === $('modelPick').value);
  $('modelBtn').closest('.model-wrap').hidden = !items.length;
  $('modelName').textContent = cur ? shortModel(cur.label) : 'Gemma';
}
function closeModelMenu() {
  const m = $('modelMenu'); $('modelBtn').setAttribute('aria-expanded', 'false');
  if (m.hidden || m.classList.contains('closing')) return;
  m.classList.add('closing');   // fade out first, then hide (the timer covers reduced motion)
  const done = () => { m.classList.remove('closing'); if ($('modelBtn').getAttribute('aria-expanded') !== 'true') m.hidden = true; };
  m.addEventListener('animationend', e => { if (e.target === m) done(); }, { once: true });
  setTimeout(() => { if (m.classList.contains('closing')) done(); }, 260);
}
$('modelBtn').addEventListener('click', e => {
  e.stopPropagation();
  const menu = $('modelMenu'); if (!menu.hidden && !menu.classList.contains('closing')) { closeModelMenu(); return; }
  const cur = $('modelPick').value; menu.innerHTML = '';
  for (const m of modelList.items || []) {
    const row = el('button', '', ''); row.setAttribute('role', 'menuitemradio'); row.setAttribute('aria-checked', String(m.key === cur));
    row.innerHTML = `<span class="mm-text"><span>${escHtml(shortModel(m.label))}</span><span class="mm-note">${escHtml(m.note || '')}</span></span>${m.locked ? '<span class="mm-lock">oeper+</span>' : m.key === cur ? '<span class="ms">check</span>' : ''}`;
    row.addEventListener('click', () => {
      closeModelMenu();
      if (m.locked) { D.openExternal('https://oeper.dev/plus'); return; }
      $('modelPick').value = m.key; $('modelPick').dispatchEvent(new Event('change'));
    });
    menu.appendChild(row);
  }
  menu.classList.remove('closing'); menu.hidden = false; $('modelBtn').setAttribute('aria-expanded', 'true');
});
document.addEventListener('click', e => { if (!e.target.closest('#modelMenu')) closeModelMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModelMenu(); });
$('modelPick').addEventListener('change', e => { settings.model = e.target.value === modelList.def ? '' : e.target.value; saveSettings(); loadModels(); });
$('modePick').addEventListener('change', e => { settings.mode = e.target.value; saveSettings(); });
fillModes();

// ── "/" in the composer offers the slash commands ──
function hideSlash() { const p = $('slashPop'); p.classList.remove('open'); p.innerHTML = ''; }
function showSlash() {
  const v = $('input').value, m = v.match(/^\/([\w.:-]*)$/);
  const list = [...(desk.native && m ? plugins.commandList().filter(c => c.name.startsWith(m[1].toLowerCase())).slice(0, 6) : []), ...slashSuggest(v)].slice(0, 10), p = $('slashPop');
  if (!list.length) { hideSlash(); return; }
  p.innerHTML = list.map((c, k) => `<button data-name="${escHtml(c.name)}"${k === 0 ? ' class="on"' : ''}><b>/${escHtml(c.name)}</b><span>${escHtml(c.desc)}</span></button>`).join('');
  p.classList.add('open');
}
function pickSlash(name) { const i = $('input'); i.value = '/' + name + ' '; autoGrow(); hideSlash(); i.focus(); }
$('slashPop').addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); pickSlash(b.dataset.name); } });
$('input').addEventListener('input', showSlash);
$('input').addEventListener('keydown', e => {
  const p = $('slashPop'); if (!p.classList.contains('open')) return;
  const items = [...p.querySelectorAll('button')], at = items.findIndex(b => b.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; items.forEach((b, k) => b.classList.toggle('on', k === n)); }
  else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && /^\/[a-z0-9_-]*$/i.test($('input').value) && items[at])) { e.preventDefault(); e.stopImmediatePropagation(); pickSlash(items[Math.max(0, at)].dataset.name); }
  else if (e.key === 'Escape') { e.stopPropagation(); hideSlash(); }
}, true);
$('input').addEventListener('blur', () => setTimeout(hideSlash, 120));

// ── inbox: what scheduled tasks (daily brief, page watches) wrote ──
const notesUi = mountNotes({ button: $('notesBtn'), call: api.call, getUser: () => user });
mountInbox({ button: $('inboxBtn'), badge: $('inboxBadge'), call: api.call, getUser: () => user, onAccountChange: f => accountListeners.push(f), parse: md => parseAiMarkdown(md) });

// ── from the native side: menu items and the quick-entry window ──
D.onMenu(name => {
  if (name === 'new-chat') newChat();
  else if (name === 'settings') openSettings();
  else if (name === 'sidebar') document.body.classList.toggle('side-closed');
  else if (name === 'search') openSearch();
});
D.onQuick(async p => {
  if (controller) controller.abort();
  const n = makeChat(); chats.unshift(n); curId = n.id; save(); renderChat(); renderList();
  if (p.screenError) screenProblem(p.screenError);
  if (p.screen) pending.shot = p.screen;
  renderAttachments();
  $('input').value = p.text || ''; autoGrow();
  if (p.text || p.screen) send(); else $('input').focus();
});

// ── start ──
(async () => {
  info = (await D.info()) || info;
  applyTheme();
  if (!chats.length) { const c = makeChat(); chats.push(c); }
  if (!cur()) curId = chats[0].id;
  // the chat that was open last stays open; an empty one is reused for the next conversation
  if (desk.native) { layout.mount(); plugins.startServers(); }
  renderChat(); renderList(); refreshUsage();
  if (settings.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  D.ready();
  $('input').focus();
  setTimeout(checkForUpdate, 8000); setInterval(checkForUpdate, 6 * 3600e3);
})();

// ── a newer desktop build is out: one quiet banner (the CI workflow publishes /download/epic-ai-desktop.json with every build) ──
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkForUpdate() {
  try {
    if (!info.version || document.getElementById('update-bar')) return;
    const r = await fetch('/download/epic-ai-desktop.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !newer(j.version, info.version) || localStorage.getItem('epic-update-skip') === j.version) return;
    const url = info.platform === 'win32' ? 'https://oeper.dev/download/epic-ai-windows.exe' : info.platform === 'darwin' ? 'https://oeper.dev/download/epic-ai-mac.dmg' : 'https://oeper.dev/epicenter#app=dev.oeper.epicai';
    const bar = document.createElement('div');
    bar.id = 'update-bar'; bar.className = 'update-bar'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>epic AI ${escHtml(j.version)} is out.</span><button class="get">Download</button><button class="later" aria-label="Not now">Not now</button>`;
    bar.querySelector('.get').onclick = () => { D.openExternal(url); bar.remove(); };
    bar.querySelector('.later').onclick = () => { localStorage.setItem('epic-update-skip', j.version); bar.remove(); };
    document.body.appendChild(bar);
  } catch {}
}
