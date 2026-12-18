// epic AI diagrams and charts on the website (and in the desktop app, which has its own copy of this file: keep them identical).
// The model writes a ```mermaid block (flowcharts, sequence diagrams, timelines, mind maps...) or a ```chart block (a small JSON spec); the page draws
// it with Mermaid / Chart.js, loaded once from jsDelivr when the first diagram appears. Layout is automatic, so nothing overlaps (the model never
// writes coordinates). parseAiMarkdown leaves a placeholder, hydrateDiagrams() fills it in; results are cached by source because a streaming answer
// is re-rendered on every chunk.

export const DIAGRAM_PROMPT = 'Diagrams and charts (the page draws them for you with automatic layout): for a flowchart, process, sequence of messages, timeline, mind map, state machine, class or ER diagram, org chart or gantt, write a fenced code block with the language mermaid containing plain Mermaid text (for example: graph TD, A[Start] --> B{Ready?}, B -->|yes| C[Go]; or sequenceDiagram, timeline, mindmap, stateDiagram-v2, erDiagram, gantt). Keep labels short, put any label with brackets, quotes or punctuation in double quotes, and use at most about 12 nodes. For numbers (bar, line, pie, doughnut, radar, scatter) write a fenced block with the language chart containing only JSON like {"type":"bar","title":"Sales","labels":["Jan","Feb"],"datasets":[{"label":"2025","data":[3,5]}],"xLabel":"Month","yLabel":"Units"}; optional fields: "horizontal":true for horizontal bars (long labels, rankings), "stacked":true, "colors":["#4f8cff",...], and "type":"line" on one dataset to put a line over bars. Values are written on bars and points automatically, so keep series short (about 12 points). Tapping any diagram, chart or picture opens it full screen with zoom and download. Pictures in the text: a web picture from search_images goes in as ![short description](thumbnail address) with the source linked; a picture you drew with generate_image in this reply can be put in the middle of the answer (a guide, story or lesson) with ![short description](epic-pic:1) on its own line (epic-pic:2 for the second), and then it is not shown again under the message; without that line it simply appears under the message. Never invent image addresses. Never draw diagrams as ASCII art. Use them only when they really help, and add a sentence or two of normal text around them.';

const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js';
const CHART_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.js';
const KINDS = ['mermaid', 'chart'];

const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML that parseAiMarkdown puts where a diagram block was; hydrateDiagrams() turns it into the drawing. */
export function diagramPlaceholder(kind, src) {
  return `<div class="ai-diagram" data-kind="${kind}" data-src="${attr(encodeURIComponent(src))}"><div class="ai-diagram-wait">Drawing…</div></div>`;
}
export const isDiagramKind = lang => KINDS.includes(String(lang || '').toLowerCase());

const loaded = {};
function loadScript(url) {
  return loaded[url] || (loaded[url] = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = url; s.async = true;
    s.onload = resolve; s.onerror = () => { delete loaded[url]; reject(new Error('could not load ' + url)); };
    document.head.appendChild(s);
  }));
}

const cache = new Map();
const inflight = new Map();   // the same drawing asked for again while it is still being made (every streamed chunk re-renders the answer)   // kind + source -> { html } (mermaid svg, chart as an image) or { error }

function textColor(el) { return getComputedStyle(el).color || '#888'; }
function toHex(c) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); if (!m) return '#888888';
  return '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('');
}
const isDark = hex => { const n = parseInt(hex.slice(1), 16); return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 128; };

function failHtml(why, src) {
  return `<div class="ai-diagram-fail">I could not draw this (${esc(why)}). Here is what was written:</div><pre class="ai-diagram-src">${esc(src)}</pre>`;
}

// the page's own typeface (Google Sans in this app): diagrams and charts use it too, and wait until it is loaded so text is measured with the real letters
const pageFont = () => getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
const fontReady = () => (document.fonts && document.fonts.load ? Promise.race([document.fonts.load('400 15px ' + pageFont().split(',')[0]), new Promise(r => setTimeout(r, 1200))]).catch(() => {}) : Promise.resolve());

async function drawMermaid(src, color) {
  await loadScript(MERMAID_URL);
  await fontReady();
  const dark = isDark(color), t = color;
  window.mermaid.initialize({
    startOnLoad: false, suppressErrorRendering: true, securityLevel: 'strict', theme: 'base', fontFamily: pageFont(),
    themeVariables: { darkMode: dark, background: 'transparent', textColor: t, primaryTextColor: t, secondaryTextColor: t, tertiaryTextColor: t, lineColor: t,
      primaryColor: dark ? '#3b4252' : '#e4e9f4', primaryBorderColor: dark ? '#8892a8' : '#8a96b4', secondaryColor: dark ? '#33463f' : '#e0f0e8', tertiaryColor: dark ? '#4a3b52' : '#f0e4f4',
      noteBkgColor: dark ? '#4a4630' : '#fff6c8', noteTextColor: dark ? '#f0ecd0' : '#333', edgeLabelBackground: 'transparent', clusterBkg: dark ? '#2c313c' : '#f3f5fa', clusterBorder: dark ? '#5a6378' : '#b8c0d4', fontSize: '15px' },
    flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' }, sequence: { useMaxWidth: true }, gantt: { useMaxWidth: true },
  });
  const id = 'm' + Math.random().toString(36).slice(2);
  try {
    const r = await window.mermaid.render(id, src);
    return `<div class="ai-diagram-svg">${r.svg}</div>`;
  } catch { document.getElementById('d' + id)?.remove(); throw new Error('syntax problem'); }
}

async function drawChart(src, color) {
  await loadScript(CHART_URL);
  await fontReady();
  window.Chart.defaults.font.family = pageFont();
  let spec; try { spec = JSON.parse(src); } catch { throw new Error('the data is not valid JSON'); }
  const t = color, pal = Array.isArray(spec.colors) && spec.colors.length ? spec.colors.map(String) : ['#4f8cff', '#ff7a59', '#34c38f', '#f1c40f', '#a66cff', '#ff5fa2', '#2ec4d6', '#9aa5b1'];
  const type = spec.type || 'bar', pie = type === 'pie' || type === 'doughnut' || type === 'polarArea', radar = type === 'radar';
  const horizontal = spec.horizontal === true && (type === 'bar'), stacked = spec.stacked === true && (type === 'bar' || type === 'line');
  const sets = (spec.datasets || []).map((d, i) => {
    const c = pal[i % pal.length], cols = (d.data || []).map((_, j) => pal[j % pal.length]), own = d.type && !pie && !radar ? d.type : null;
    const line = (own || type) === 'line';
    return { type: own || undefined, label: d.label || '', data: d.data || [], backgroundColor: pie ? cols : (line || radar ? c + '33' : c), borderColor: pie ? 'rgba(0,0,0,0)' : c, borderWidth: 2, tension: .3, fill: radar || spec.fill === true, pointRadius: 3, borderRadius: line ? 0 : 4, order: own === 'line' ? 0 : 1 };
  });
  const grid = t + '26';
  const axis = label => ({ stacked, ticks: { color: t }, grid: { color: grid }, border: { color: grid }, title: { display: !!label, text: label || '', color: t } });
  const points = sets.reduce((n, d) => n + d.data.length, 0);
  // the value on top of each bar / point (not on a crowded or stacked chart, nor a pie)
  const values = { id: 'values', afterDatasetsDraw(chart) {
    if (pie || radar || stacked || spec.values === false || points > 24) return;
    const ctx = chart.ctx; ctx.save(); ctx.fillStyle = t; ctx.font = '600 12px ' + pageFont();
    chart.data.datasets.forEach((ds, di) => {
      const meta = chart.getDatasetMeta(di); if (meta.hidden) return;
      meta.data.forEach((el, i) => {
        const v = ds.data[i]; if (v == null || !isFinite(v)) return;
        const txt = Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
        if (horizontal) { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, el.x + 6, el.y); }
        else { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(txt, el.x, el.y - 6); }
      });
    });
    ctx.restore();
  } };
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:640px;height:' + (horizontal ? Math.max(340, 64 + (spec.labels || []).length * 34) : 340) + 'px';
  const cv = document.createElement('canvas'); box.appendChild(cv); document.body.appendChild(box);
  try {
    const chart = new window.Chart(cv, { type, data: { labels: spec.labels || [], datasets: sets }, plugins: [values], options: {
      responsive: true, maintainAspectRatio: false, animation: false, devicePixelRatio: 2, indexAxis: horizontal ? 'y' : 'x', layout: { padding: { top: 18, right: horizontal ? 28 : 8 } },
      plugins: { title: { display: !!spec.title, text: spec.title || '', color: t, font: { size: 15 } }, legend: { display: sets.length > 1 || pie, labels: { color: t } } },
      scales: pie ? {} : radar ? { r: { ticks: { color: t, backdropColor: 'rgba(0,0,0,0)' }, grid: { color: grid }, angleLines: { color: grid }, pointLabels: { color: t } } } : { x: axis(horizontal ? spec.yLabel : spec.xLabel), y: Object.assign(axis(horizontal ? spec.xLabel : spec.yLabel), { beginAtZero: spec.beginAtZero !== false }) } } });
    const url = cv.toDataURL('image/png'); chart.destroy();
    return `<img class="ai-diagram-img" alt="${attr(spec.title || 'chart')}" src="${url}">`;
  } finally { box.remove(); }
}

// ── full-screen viewer ──
// Tapping a diagram, chart or picture in an answer opens it large: wheel / pinch to zoom, drag to move, double-click to reset, a download button
// (SVG for diagrams, the picture itself otherwise) and Esc / a tap on the dark area to close. One delegated handler for the whole page.
const VIEW_SEL = '.ai-diagram-img, .ai-diagram-svg, .md-img, .pic-fig img, .ai-view';
let viewerOn = false;
function installViewer() {
  if (viewerOn || typeof document === 'undefined') return; viewerOn = true;
  const st = document.createElement('style');
  st.textContent = `${VIEW_SEL.split(', ').map(x => '.msg-bubble ' + x + ', .share-body ' + x).join(', ')}{cursor:zoom-in}
.ai-viewer{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.86);display:flex;align-items:center;justify-content:center;touch-action:none;overflow:hidden;animation:aiv-in .18s ease-out}
@keyframes aiv-in{from{opacity:0}to{opacity:1}}
.ai-viewer .aiv-stage{transform-origin:0 0;will-change:transform;cursor:grab}
.ai-viewer .aiv-stage>img,.ai-viewer .aiv-stage>svg{display:block;max-width:92vw;max-height:84vh;width:auto;height:auto;background:#fff;border-radius:10px;padding:10px;box-sizing:content-box}
.ai-viewer .aiv-stage>svg{width:min(92vw,1100px);height:auto}
.ai-viewer .aiv-bar{position:absolute;top:max(12px,env(safe-area-inset-top));right:12px;display:flex;gap:8px}
.ai-viewer .aiv-bar button{border:0;border-radius:999px;padding:10px 16px;font:600 14px system-ui,sans-serif;background:rgba(255,255,255,.16);color:#fff;cursor:pointer;backdrop-filter:blur(10px)}
.ai-viewer .aiv-bar button:hover{background:rgba(255,255,255,.28)}
@media (prefers-reduced-motion:reduce){.ai-viewer{animation:none}}`;
  document.head.appendChild(st);
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest(VIEW_SEL);
    if (!el || !el.closest('.msg-bubble, .share-body, .answer-content') || el.closest('a, button')) return;
    e.preventDefault(); openViewer(el);
  });
}
function openViewer(el) {
  const isImg = el.tagName === 'IMG', svg = !isImg && el.querySelector('svg');
  if (!isImg && !svg) return;
  const wrap = document.createElement('div'); wrap.className = 'ai-viewer'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', 'Full-screen view');
  const stage = document.createElement('div'); stage.className = 'aiv-stage';
  let node, fileName = 'epic-ai', blobUrl = null;
  if (isImg) { node = new Image(); node.src = el.currentSrc || el.src; node.alt = el.alt || ''; fileName = (el.alt || 'epic-ai-picture').replace(/[^\w -]+/g, '').trim().slice(0, 40) || 'epic-ai-picture'; }
  else { node = svg.cloneNode(true); node.removeAttribute('style'); node.removeAttribute('width'); node.removeAttribute('height'); fileName = 'epic-ai-diagram'; }
  stage.appendChild(node);
  const bar = document.createElement('div'); bar.className = 'aiv-bar';
  const dl = document.createElement('button'); dl.type = 'button'; dl.textContent = 'Download';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close';
  bar.append(dl, close); wrap.append(stage, bar); document.body.appendChild(wrap);
  let k = 1, x = 0, y = 0;
  const apply = () => { stage.style.transform = `translate(${x}px,${y}px) scale(${k})`; };
  const center = () => { const r = stage.getBoundingClientRect(); k = 1; x = (innerWidth - r.width / (stage._k || 1)) / 2 - (stage.offsetLeft || 0); y = (innerHeight - r.height / (stage._k || 1)) / 2 - (stage.offsetTop || 0); apply(); };
  stage.style.position = 'absolute'; stage.style.left = '0'; stage.style.top = '0';
  requestAnimationFrame(() => { const w = stage.offsetWidth, h = stage.offsetHeight; x = (innerWidth - w) / 2; y = (innerHeight - h) / 2; apply(); });
  const zoomAt = (f, cx, cy) => { const nk = Math.min(8, Math.max(.5, k * f)); x = cx - (cx - x) * (nk / k); y = cy - (cy - y) * (nk / k); k = nk; apply(); };
  wrap.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  const ptrs = new Map(); let lastDist = 0, moved = 0;
  wrap.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; lastDist = 0; });
  wrap.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (lastDist) zoomAt(d / lastDist, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); lastDist = d; }
    else if (ptrs.size === 1) { x += dx; y += dy; apply(); }
  });
  const up = e => { ptrs.delete(e.pointerId); lastDist = 0; if (!ptrs.size && moved < 6 && e.target === wrap) shut(); };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
  wrap.addEventListener('dblclick', () => { k = 1; x = (innerWidth - stage.offsetWidth) / 2; y = (innerHeight - stage.offsetHeight) / 2; apply(); });
  const onKey = e => { if (e.key === 'Escape') shut(); };
  document.addEventListener('keydown', onKey);
  function shut() { document.removeEventListener('keydown', onKey); if (blobUrl) URL.revokeObjectURL(blobUrl); wrap.remove(); }
  close.addEventListener('click', shut);
  dl.addEventListener('click', () => {
    const a = document.createElement('a');
    if (svg) { const xml = new XMLSerializer().serializeToString(node); blobUrl = URL.createObjectURL(new Blob([xml.includes('xmlns=') ? xml : xml.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')], { type: 'image/svg+xml' })); a.href = blobUrl; a.download = fileName + '.svg'; }
    else { a.href = node.src; a.download = fileName + (/^data:image\/(\w+)/.exec(node.src) ? '.' + RegExp.$1.replace('jpeg', 'jpg') : '.png'); a.target = '_blank'; a.rel = 'noopener'; }
    document.body.appendChild(a); a.click(); a.remove();
  });
}
if (typeof document !== 'undefined') installViewer();

/** Draws every diagram placeholder inside [root] (safe to call again: finished ones are left alone, cached ones are filled in at once). */
export function hydrateDiagrams(root) {
  if (!root) return;
  root.querySelectorAll('.ai-diagram:not([data-done])').forEach(async el => {
    const kind = el.dataset.kind; let src = '';
    try { src = decodeURIComponent(el.dataset.src || ''); } catch { return; }
    const key = kind + '\n' + src, hit = cache.get(key);
    if (hit) { el.innerHTML = hit.html; el.dataset.done = '1'; return; }
    el.dataset.done = '1';
    if (!inflight.has(key)) {
      const color = toHex(textColor(el));
      inflight.set(key, (async () => {
        let html;
        try { html = kind === 'mermaid' ? await drawMermaid(src, color) : await drawChart(src, color); }
        catch (e) { html = failHtml(e.message || 'error', src); }
        cache.set(key, { html }); inflight.delete(key);
        return html;
      })());
    }
    const html = await inflight.get(key);
    if (el.isConnected) el.innerHTML = html;
  });
}
