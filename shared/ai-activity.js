// epic AI activities: interactive pages the model builds inside an answer (quizzes, flashcards, practice, small games, calculators,
// simulations). The model writes ONE ```activity fenced block holding a whole self-contained HTML document; the chat shows a card and
// "Open" runs it full screen in a sandboxed iframe: no same-origin (it cannot read the site, its storage or the person's account), and a
// CSP that blocks every network request, form post and navigation, so even a page built from untrusted text cannot send anything out.
// The desktop app has an identical copy (desktop/epicai/app/ai-activity.js): keep them the same. Android: Activity.kt does the same.
// Pure enough to import anywhere: the card's click handler and the styles are installed once, on first use.

export const ACTIVITY_PROMPT = 'Activities: when the person asks for a quiz, flashcards, a practice set, a drill, a game, a simulation, a calculator, a converter, a planner, a timer, a checklist, a small app, tool or web page, or anything they would click through rather than read (or says "make an activity" or "make an app"), build it as ONE interactive page in a fenced code block whose language tag is exactly activity (write ```activity, never ```html: only that tag makes the page playable in the chat). The block holds a complete HTML document (<!doctype html>, a short <title>, one <style>, one <script> at the end of <body>) with no external files, fonts, libraries or links, and no images except pictures you drew with generate_image in this same turn (use src="epic-pic:1" for the first, epic-pic:2 for the second; never any other image address, and only draw one when it really helps, they cost the person a daily picture) or inline SVG and emoji: the page runs in a sandbox with no network, no popups and no LaTeX renderer, so write maths as plain Unicode text (x², √, ×, −, π, ½), never $...$ or backslash commands. Quality bar. (1) It must work the first time: every id you use exists, every control is wired with addEventListener, no undefined functions, no placeholder text or TODO, no alert/confirm/prompt. (2) Real content: a quiz or flashcard set has 8-12 items unless the person asked otherwise, the answer options shuffled in code (Fisher-Yates) every time a question is shown so the right one is never always first, a one-line explanation for each; a game has a start, a score, a game over and play-again; a calculator rejects empty or invalid input with a clear message and shows units; a simulation has labelled sliders that update every readout from the input event AND once on load. (3) Get every fact and every number right: compute results in code from the same data you display, never type a result twice. (4) Design: font-family \'Google Sans\',system-ui,sans-serif (the app\'s own font is built in, never load fonts), tap targets of 44px or more, text 16px or larger, no sideways scrolling from 320px wide, light and dark through prefers-color-scheme with real contrast, a visible focus ring, keyboard works where natural, a progress indicator, a final score and a restart button. (5) Keep state in plain variables, not localStorage. Write one short sentence before the block, nothing after it, and do not repeat its content as text. Use an activity only for interactive things; normal answers stay normal text. A person can open an activity full screen and save it as a .html file that runs offline in any browser, so that is how you make an "app" here: you cannot build or install real phone or computer apps (APK, EXE), so for those say so in one sentence and offer the code as files instead.';

export const FILE_PROMPT = 'Files: when the person asks for a file to keep (a document, notes, a README, a CSV or JSON file, a script, a config, source code, a web page, an SVG picture) put the whole file in a fenced code block whose language tag is file: followed by the file name with its extension, for example ```file:notes.md or ```file:budget.csv or ```file:script.py. The chat shows it as a card with a Download button (and Open for web pages and pictures), so never also paste its content as plain text, and write one short sentence before the block. Text files only: you cannot make zip, image, PDF or other binary files here (for a PDF or a Word document use the document tools if you have them, or give the text as a file). Several files = several blocks. Use a file only when they want something to keep; normal answers and short code examples stay normal code blocks.';

const FENCE = 'activity';
export const isActivityKind = lang => String(lang || '').toLowerCase() === FENCE;

const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The activity's name: its <title>, else its first heading, else "Activity". */
export function activityTitle(src) {
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(src) || /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(src);
  const s = t ? t[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim() : '';
  return (s || 'Activity').slice(0, 80);
}

/** The card parseAiMarkdown puts where a finished activity block was. */
export function activityCard(src) {
  installOnce();
  const title = activityTitle(src);
  return `<div class="ai-activity" data-src="${attr(encodeURIComponent(src))}"><span class="ai-activity-ico" aria-hidden="true">${ICON}</span>`
    + `<span class="ai-activity-text"><b>${esc(title)}</b><small>Interactive activity</small></span>`
    + `<button type="button" class="ai-activity-open" data-act="open">Open</button></div>`;
}

/** The card shown while an activity is still being written (the block has no closing fence yet). */
export function activityBuilding(src) {
  installOnce();
  const lines = String(src || '').split('\n').length;
  return `<div class="ai-activity building"><span class="ai-activity-ico" aria-hidden="true">${ICON}</span>`
    + `<span class="ai-activity-text"><b>Building an activity…</b><small>${lines} line${lines === 1 ? '' : 's'} so far</small></span><span class="ai-activity-spin" aria-hidden="true"></span></div>`;
}

/** For the model's own history: the page's code is left out (it is long, already shown and would trip the 4000-char message limit). */
export function foldActivities(text) {
  if (typeof text !== 'string' || (!text.includes('```activity') && !text.includes('```file:'))) return text;
  return text.replace(/```activity[^\n]*\n[\s\S]*?(```|$)/gi, (m) => `[you made an interactive activity here: "${activityTitle(m)}" (its code is not repeated)]`)
    .replace(/```(file:[^\n]+)\n[\s\S]*?(```|$)/gi, (m, l) => `[you made a downloadable file here: "${fileNameOf(l)}" (its content is not repeated)]`);
}

// ── files: ```file:name.ext blocks become a card with Download (and Open for pages / pictures / text) ──

const FILE_RE = /^file:(.+)$/i;
export const isFileKind = lang => FILE_RE.test(String(lang || ''));
const fileNameOf = lang => {
  const raw = (FILE_RE.exec(String(lang || '')) || [, ''])[1];
  let n = raw.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[\s.-]+/, '').trim().slice(0, 80) || 'file';
  if (!/\.[A-Za-z0-9]{1,8}$/.test(n) || /\.(exe|dll|msi|apk|bat|cmd|scr|com|jar)$/i.test(n)) n += '.txt';
  return n;
};
const MIME = { html: 'text/html', htm: 'text/html', svg: 'image/svg+xml', css: 'text/css', js: 'text/javascript', json: 'application/json', csv: 'text/csv', md: 'text/markdown', xml: 'application/xml' };
const extOf = n => (/\.([A-Za-z0-9]{1,8})$/.exec(n) || [, ''])[1].toLowerCase();
const FILE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6H6zm7 1.5L18.5 9H13V3.5zM8 13h8v1.5H8V13zm0 3h8v1.5H8V16z"/></svg>';

/** The card parseAiMarkdown puts where a finished ```file:name block was. */
export function fileCard(lang, code) {
  installOnce();
  const name = fileNameOf(lang), ext = extOf(name), lines = String(code).replace(/\n$/, '').split('\n').length;
  const openable = ['html', 'htm', 'svg'].includes(ext) || ['md', 'txt', 'csv', 'json', 'xml', 'css', 'js', 'py', 'sh'].includes(ext);
  return `<div class="ai-activity ai-file" data-name="${attr(name)}" data-src="${attr(encodeURIComponent(String(code).replace(/\n$/, '')))}"><span class="ai-activity-ico" aria-hidden="true">${FILE_ICON}</span>`
    + `<span class="ai-activity-text"><b>${esc(name)}</b><small>${lines} line${lines === 1 ? '' : 's'} · ${esc(ext.toUpperCase() || 'TEXT')}</small></span>`
    + (openable ? '<button type="button" class="ai-activity-open ghost" data-act="file-open">Open</button>' : '')
    + '<button type="button" class="ai-activity-open" data-act="file-dl">Download</button></div>';
}
/** Shown while a file is still being written (no closing fence yet). */
export function fileBuilding(lang, code) {
  installOnce();
  const lines = String(code || '').split('\n').length;
  return `<div class="ai-activity building"><span class="ai-activity-ico" aria-hidden="true">${FILE_ICON}</span>`
    + `<span class="ai-activity-text"><b>Writing ${esc(fileNameOf(lang))}…</b><small>${lines} line${lines === 1 ? '' : 's'} so far</small></span><span class="ai-activity-spin" aria-hidden="true"></span></div>`;
}
function downloadFile(name, text) {
  const ext = extOf(name);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: (MIME[ext] || 'text/plain') + ';charset=utf-8' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function openFile(name, text) {
  const ext = extOf(name);
  if (ext === 'html' || ext === 'htm') return openActivity(text);
  if (ext === 'svg') return openActivity('<!doctype html><title>' + esc(name) + '</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">' + text + '</body>');
  openActivity('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(name) + '</title><style>body{margin:0;padding:16px;font:14px/1.5 ui-monospace,Consolas,monospace;background:#fff;color:#111}@media(prefers-color-scheme:dark){body{background:#121212;color:#eee}}pre{white-space:pre-wrap;word-break:break-word;margin:0}</style><pre>' + esc(text) + '</pre>');
}

// ── running one ──

// $...$ left in the page text by the model becomes Unicode maths (no LaTeX renderer exists in the sandbox)
const MATH_FIX = String.raw`(function(){
var SUP={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','n':'ⁿ'};
function sup(s){return s.replace(/\^\{?([0-9+\-n]+)\}?/g,function(_,a){return a.split('').map(function(c){return SUP[c]||c}).join('')})}
function tex(m){m=m.replace(/\\cdot/g,'·').replace(/\\times/g,'×').replace(/\\pm/g,'±').replace(/\\le(q)?\b/g,'≤').replace(/\\ge(q)?\b/g,'≥').replace(/\\pi\b/g,'π').replace(/\\theta\b/g,'θ').replace(/\\sqrt\{([^}]*)\}/g,'√($1)').replace(/\\(left|right|text|mathrm)\b/g,'').replace(/[{}\\]/g,'');return sup(m).replace(/ - /g,' − ').replace(/(^|[(=])-(?=[0-9a-z(])/g,'$1−')}
var RE=/\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?![0-9])/g;
function walk(n){if(n.nodeType===3){var t=n.nodeValue;if(t.indexOf('$')>=0){var u=t.replace(RE,function(_,m){return tex(m)});if(u!==t)n.nodeValue=u}return}
if(n.nodeType===1&&!/^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName))for(var c=n.firstChild;c;c=c.nextSibling)walk(c)}
function go(){try{walk(document.body)}catch(e){}}
setTimeout(go,30);setTimeout(go,400);addEventListener('load',go);
try{var q=0;new MutationObserver(function(){if(q)return;q=setTimeout(function(){q=0;go()},50)}).observe(document.body,{childList:true,subtree:true,characterData:true})}catch(e){}
})();`;
// The app's own typeface (Google Sans). The sandbox cannot reach Google Fonts (its policy allows nothing but data:), so the Latin part of the font is
// fetched here once, outside the sandbox, and handed to the page inline. A page that names no font gets it; a page that names one keeps its own.
let fontCss = '', fontWait = null;
function warmAppFont() {
  if (fontWait) return fontWait;
  fontWait = (async () => {
    try {
      const css = await (await fetch('https://fonts.googleapis.com/css2?family=Google+Sans:wght@400..700&display=swap')).text();
      const block = css.split('/* ').find(b => b.startsWith('latin */')), url = block && (block.match(/url\((https:[^)]+)\)/) || [])[1];
      if (!url) return;
      const blob = await (await fetch(url)).blob();
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
      fontCss = `@font-face{font-family:'Google Sans';font-style:normal;font-weight:400 700;src:url(${data}) format('woff2')}html,body{font-family:'Google Sans',system-ui,sans-serif}`;
    } catch (_) { /* offline: the page falls back to the system font */ }
  })();
  return fontWait;
}
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'";
function sandboxDoc(src) {
  let html = String(src || '');
  if (!/<html[\s>]/i.test(html)) html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + html + '</body></html>';
  // the policy has to be the first thing in <head> so nothing in the page runs before it
  // (the one thing the page may tell the chat: Escape was pressed inside it, so the overlay can close)
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><style>*{-webkit-tap-highlight-color:transparent}</style>`
    + (fontCss ? `<style>${fontCss}</style>` : '')
    + `<script>addEventListener('keydown',function(e){if(e.key==='Escape')try{parent.postMessage({epicActivity:'close'},'*')}catch(_){}})</script>`
    // storage is blocked in the sandbox, so a page that saves a high score gets an in-memory stand-in instead of crashing
    + `<script>(function(){function mem(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('x')}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}})})()</script>`
    // a script error used to leave a silent, half-working page: say so on screen (and tell the chat)
    + `<script>(function(){var shown=0;function show(m){m=String(m||'script error').slice(0,160);try{parent.postMessage({epicActivity:'error',message:m},'*')}catch(_){}if(shown++)return;function put(){var b=document.createElement('div');b.setAttribute('role','alert');b.setAttribute('style','position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;padding:10px 12px;border-radius:10px;background:#7a1f1f;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.4)');b.textContent='Something in this activity broke ('+m+'). Try Start again, or ask epic AI to fix it.';(document.body||document.documentElement).appendChild(b)}document.body?put():addEventListener('DOMContentLoaded',put)}`
    + `addEventListener('error',function(e){if(/ResizeObserver/.test(e.message||''))return;show(e.message)});addEventListener('unhandledrejection',function(e){show(e.reason&&e.reason.message||e.reason)})})()</script>`
    // there is no LaTeX renderer in here: turn any $...$ that slips through into plain Unicode maths
    + `<script>${MATH_FIX}</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, m => m + meta);
  return html.replace(/<html[^>]*>/i, m => m + '<head>' + meta + '</head>');
}

let overlay = null;
export function openActivity(src) {
  installOnce();
  closeActivity();
  const title = activityTitle(src);
  overlay = document.createElement('div');
  overlay.className = 'ai-activity-overlay';
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', title);
  overlay.innerHTML = `<div class="ai-activity-panel"><div class="ai-activity-bar"><b>${esc(title)}</b>`
    + `<button type="button" data-act="restart" title="Start again">${ICON_RESTART}</button>`
    + `<button type="button" data-act="save" title="Save as a file">${ICON_SAVE}</button>`
    + `<button type="button" data-act="close" title="Close (Esc)">${ICON_CLOSE}</button></div>`
    + `<iframe sandbox="allow-scripts allow-modals" referrerpolicy="no-referrer" title="${attr(title)}"></iframe></div>`;
  const frame = overlay.querySelector('iframe');
  Promise.race([warmAppFont(), new Promise(r => setTimeout(r, 1500))]).then(() => { if (overlay && frame.isConnected) frame.srcdoc = sandboxDoc(src); });
  // keyboard games (arrow keys, typing) work straight away, also after "Start again"
  frame.addEventListener('load', () => { try { frame.focus(); frame.contentWindow.focus(); } catch (_) {} });
  overlay.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (e.target === overlay || (b && b.dataset.act === 'close')) closeActivity();
    else if (b && b.dataset.act === 'restart') frame.srcdoc = sandboxDoc(src);
    else if (b && b.dataset.act === 'save') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([sandboxDoc(src)], { type: 'text/html' }));
      a.download = title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + '.html';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  });
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay && overlay.classList.add('open'));
  frame.focus();
}
export function closeActivity() { if (overlay) { overlay.remove(); overlay = null; } }

// ── once per page: styles + one click handler for every card (cards are re-created on every streamed chunk) ──

const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5zm6 3.5v7l5.5-3.5L10 8.5z"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg>';
const ICON_RESTART = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>';
const ICON_SAVE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M11 4h2v9.2l3.3-3.3 1.4 1.4-5.7 5.7-5.7-5.7 1.4-1.4 3.3 3.3V4zM5 18h14v2H5z"/></svg>';
const CSS = `
.ai-activity{display:flex;align-items:center;gap:12px;margin:12px 0;padding:12px 12px 12px 14px;border-radius:18px;border:1px solid var(--md-sys-color-outline-variant,rgba(128,128,128,.35));background:var(--md-sys-color-surface-container,rgba(128,128,128,.08));max-width:520px}
.ai-activity-ico{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--md-sys-color-primary-container,rgba(128,128,128,.18));color:var(--md-sys-color-on-primary-container,currentColor)}
.ai-activity-text{flex:1;min-width:0;display:flex;flex-direction:column}.ai-activity-text b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ai-activity-text small{opacity:.7;font-size:12.5px}
.ai-activity-open{flex:none;font:inherit;font-weight:600;border:0;border-radius:999px;padding:9px 18px;cursor:pointer;background:var(--md-sys-color-primary,#444);color:var(--md-sys-color-on-primary,#fff);transition:transform .15s,filter .15s}
.ai-activity-open.ghost{background:none;color:inherit;border:1px solid var(--md-sys-color-outline-variant,rgba(128,128,128,.5))}.ai-activity-open+.ai-activity-open{margin-left:-4px}
.ai-activity-open:hover{filter:brightness(1.08)}.ai-activity-open:active{transform:scale(.96)}
.ai-activity-spin{flex:none;width:20px;height:20px;margin-right:6px;border-radius:50%;border:2.5px solid currentColor;border-right-color:transparent;opacity:.6;animation:aiActSpin .8s linear infinite}
@keyframes aiActSpin{to{transform:rotate(360deg)}}
.ai-activity-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;opacity:0;transition:opacity .18s}
.ai-activity-overlay.open{opacity:1}
.ai-activity-panel{width:min(980px,100%);height:min(860px,100%);display:flex;flex-direction:column;border-radius:22px;overflow:hidden;background:var(--md-sys-color-surface,#1c1c1c);color:var(--md-sys-color-on-surface,#eee);box-shadow:0 20px 60px rgba(0,0,0,.45);transform:translateY(12px) scale(.98);transition:transform .22s cubic-bezier(.2,.8,.2,1)}
.ai-activity-overlay.open .ai-activity-panel{transform:none}
.ai-activity-bar{display:flex;align-items:center;gap:4px;padding:8px 8px 8px 18px;border-bottom:1px solid var(--md-sys-color-outline-variant,rgba(128,128,128,.3))}
.ai-activity-bar b{flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ai-activity-bar button{border:0;background:none;color:inherit;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;cursor:pointer}.ai-activity-bar button:hover{background:rgba(128,128,128,.18)}
.ai-activity-panel iframe{flex:1;width:100%;border:0;background:#fff}
@media (prefers-color-scheme:dark){.ai-activity-panel iframe{background:#121212}}
@media (max-width:640px){.ai-activity-overlay{padding:0}.ai-activity-panel{width:100%;height:100%;border-radius:0}}
@media (prefers-reduced-motion:reduce){.ai-activity-overlay,.ai-activity-panel{transition:none}.ai-activity-spin{animation:none}}`;

let installed = false;
function installOnce() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.ai-activity [data-act="open"]');
    if (!b) return;
    const card = b.closest('.ai-activity');
    let src = ''; try { src = decodeURIComponent(card.dataset.src || ''); } catch { return; }
    if (!src) return;
    // pictures epic AI drew for this answer: the page asks for them as epic-pic:1, epic-pic:2... and gets them inlined as data: images
    if (/epic-pic:\d/.test(src) && typeof window.epicPics === 'function') {
      Promise.resolve(window.epicPics(card)).then(urls => openActivity(urls ? src.replace(/epic-pic:(\d+)/g, (m, n) => urls[n - 1] || m) : src), () => openActivity(src));
    } else openActivity(src);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.ai-file [data-act]');
    if (!b) return;
    const card = b.closest('.ai-file');
    let src = ''; try { src = decodeURIComponent(card.dataset.src || ''); } catch { return; }
    if (b.dataset.act === 'file-dl') downloadFile(card.dataset.name, src); else if (b.dataset.act === 'file-open') openFile(card.dataset.name, src);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay) closeActivity(); });
  window.addEventListener('message', e => {
    const f = overlay && overlay.querySelector('iframe');
    if (f && e.source === f.contentWindow && e.data && e.data.epicActivity === 'close') closeActivity();
  });
}
