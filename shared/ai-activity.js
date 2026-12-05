// epic AI activities: interactive pages the model builds inside an answer (quizzes, flashcards, practice, small games, calculators,
// simulations). The model writes ONE ```activity fenced block holding a whole self-contained HTML document; the chat shows a card and
// "Open" runs it full screen in a sandboxed iframe: no same-origin (it cannot read the site, its storage or the person's account), and a
// CSP that blocks every network request, form post and navigation, so even a page built from untrusted text cannot send anything out.
// The desktop app has an identical copy (desktop/epicai/app/ai-activity.js): keep them the same. Android: Activity.kt does the same.
// Pure enough to import anywhere: the card's click handler and the styles are installed once, on first use.

export const ACTIVITY_PROMPT = 'Activities: when the person asks for a quiz, flashcards, a practice set, a drill, a game, a simulation, a calculator, a checklist or anything they would click through rather than read (or says "make an activity"), build it as ONE interactive page in a fenced code block with the language activity. The block holds a complete HTML document: a short <title>, inline <style> and <script> only, no external files, fonts, images or links (all network access is blocked), works on a phone (responsive, big tap targets) and in dark or light (use prefers-color-scheme), clear progress and score, instant feedback that explains the right answer, a restart button. Get every fact right. Write one short sentence before the block, nothing after it, and do not repeat its content as text. Use an activity only for interactive things; normal answers stay normal text.';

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
  if (typeof text !== 'string' || !text.includes('```activity')) return text;
  return text.replace(/```activity[^\n]*\n[\s\S]*?(```|$)/gi, (m) => `[you made an interactive activity here: "${activityTitle(m)}" (its code is not repeated)]`);
}

// ── running one ──

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'";
function sandboxDoc(src) {
  let html = String(src || '');
  if (!/<html[\s>]/i.test(html)) html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + html + '</body></html>';
  // the policy has to be the first thing in <head> so nothing in the page runs before it
  // (the one thing the page may tell the chat: Escape was pressed inside it, so the overlay can close)
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<script>addEventListener('keydown',function(e){if(e.key==='Escape')try{parent.postMessage({epicActivity:'close'},'*')}catch(_){}})</script>`
    // storage is blocked in the sandbox, so a page that saves a high score gets an in-memory stand-in instead of crashing
    + `<script>(function(){function mem(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('x')}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}})})()</script>`;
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
  frame.srcdoc = sandboxDoc(src);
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
    let src = ''; try { src = decodeURIComponent(b.closest('.ai-activity').dataset.src || ''); } catch { return; }
    if (src) openActivity(src);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay) closeActivity(); });
  window.addEventListener('message', e => {
    const f = overlay && overlay.querySelector('iframe');
    if (f && e.source === f.contentWindow && e.data && e.data.epicActivity === 'close') closeActivity();
  });
}
