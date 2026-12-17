// epic AI's face with emotions. The face is three strokes (left eye, right eye, mouth), each ONE cubic curve (start, two handles, end) like the
// template Downloads/eai-face-template.svg, plus a few "extras" (thinking dots, ?, tear, zzz, X eyes, sparks) that fade in around it.
// Every emotion is just a set of numbers for those strokes, so a change of emotion is a smooth morph of the numbers: the eyes lead, the mouth
// follows a moment later, extras fade in once the face has settled, and some emotions keep moving (the mouth talks, the face bounces, shakes or breathes).
// Every few seconds the eyes blink on their own. Everything is off under prefers-reduced-motion (the face just switches).
// One state for the whole page: every face mounted with mountFace() shows the same emotion. Web (ai.html) only so far; the desktop and Android apps still show the still face.

const mirror = a => [379 - a[0], a[1], 379 - a[2], a[3], 379 - a[4], a[5], 379 - a[6], a[7]];
const line = (a, b, c, d) => [a, b, a + (c - a) / 3, b + (d - b) / 3, a + 2 * (c - a) / 3, b + 2 * (d - b) / 3, c, d];
const arch = (cx, cy, hw, peak) => [cx - hw, cy, cx - hw * .55, cy - peak * 1.33, cx + hw * .55, cy - peak * 1.33, cx + hw, cy];
const EXTRAS = ['dots', 'q', 'tear', 'zzz', 'xeyes', 'spark'];
const NEUTRAL_MOUTH = [40, 421, 140, 454.333, 240, 454.333, 340, 421];

// L = left eye (the right eye is its mirror unless R is given), M = mouth, ew / mw = stroke widths, hide = no eye strokes (dead),
// rot / dy = tilt and drop of the whole face, x = extras shown, wob = shaking/bouncing {x, y, ms}, loopM = mouth keeps moving to this pose every ms,
// back = overshoot ease (a pop), then = [emotion, ms] it settles into by itself.
const DEFS = {
  neutral: { L: line(42, 40, 42, 260), M: NEUTRAL_MOUTH },
  thinking: { L: line(42, 70, 42, 230), R: line(337, 20, 337, 200), M: [140, 440, 190, 432, 250, 422, 330, 396], mw: 56, rot: -3, x: ['dots'] },
  listening: { L: line(42, 10, 42, 285), M: line(150, 445, 230, 445), mw: 56, wob: { y: 3, ms: 1400 } },
  speaking: { L: line(42, 40, 42, 260), M: [60, 415, 140, 470, 240, 470, 320, 415], mw: 66, loopM: { to: [150, 425, 160, 495, 220, 495, 230, 425], ms: 320 } },
  curious: { L: line(42, 0, 42, 270), R: line(337, 70, 337, 230), M: line(186, 430, 198, 430), mw: 64, rot: 4 },
  excited: { L: arch(42, 172, 48, 82), ew: 56, M: [10, 385, 120, 505, 260, 505, 370, 385], mw: 84, wob: { y: 14, ms: 340 }, x: ['spark'], back: true },
  proud: { L: arch(42, 178, 46, -42), ew: 50, M: [70, 415, 150, 448, 230, 448, 310, 415], mw: 66, rot: -5, dy: -6 },
  laughing: { L: arch(42, 172, 46, 58), ew: 54, M: [30, 380, 110, 520, 270, 520, 350, 380], mw: 100, wob: { x: 5, y: 4, ms: 110 } },
  surprised: { L: line(42, -5, 42, 235), ew: 92, M: [160, 415, 160, 505, 220, 505, 220, 415], mw: 62, back: true },
  confused: { L: line(42, 70, 42, 245), R: line(337, 10, 337, 190), M: [40, 440, 120, 385, 260, 495, 340, 430], mw: 58, rot: 5, x: ['q'] },
  sorry: { L: line(58, 60, 26, 250), ew: 70, M: [80, 462, 160, 418, 220, 418, 300, 462], mw: 60, dy: 4 },
  sad: { L: line(66, 110, 18, 260), ew: 70, M: [40, 478, 140, 408, 240, 408, 340, 478], mw: 76, dy: 8, x: ['tear'] },
  sleepy: { L: line(8, 215, 76, 215), ew: 50, M: line(158, 442, 226, 442), mw: 50, dy: 8, wob: { y: 6, ms: 2600 }, x: ['zzz'] },
  waking: { L: line(42, 150, 42, 250), ew: 70, M: line(150, 440, 230, 440), mw: 56, dy: 4, then: ['neutral', 700] },
  working: { L: line(8, 125, 76, 175), ew: 64, M: line(110, 442, 270, 442), mw: 56, wob: { x: 6, ms: 1800 } },
  dead: { L: line(42, 40, 42, 260), hide: true, M: [50, 447, 130, 410, 250, 484, 330, 440], mw: 56, rot: 8, dy: 14, x: ['xeyes'] },
};
export const EMOTIONS = Object.keys(DEFS);

// pose vector: L(0-7) R(8-15) M(16-23) ew(24) mw(25) eyeOpacity(26) rot(27) dy(28) extras(29-34)
function poseOf(d) {
  const p = [...d.L, ...(d.R || mirror(d.L)), ...(d.M || NEUTRAL_MOUTH), d.ew || 80, d.mw || 80, d.hide ? 0 : 1, d.rot || 0, d.dy || 0];
  EXTRAS.forEach(n => p.push(d.x && d.x.includes(n) ? 1 : 0));
  return p;
}
const POSES = Object.fromEntries(EMOTIONS.map(k => [k, poseOf(DEFS[k])]));

const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const back = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const clamp01 = t => Math.max(0, Math.min(1, t));
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const f = n => Math.round(n * 10) / 10;
const dPath = a => `M${f(a[0])} ${f(a[1])}C${f(a[2])} ${f(a[3])} ${f(a[4])} ${f(a[5])} ${f(a[6])} ${f(a[7])}`;

const st = { name: 'neutral', cur: [...POSES.neutral], from: [...POSES.neutral], to: [...POSES.neutral], t0: 0, dur: 0, ease, def: DEFS.neutral, blinkAt: 0, blinkT0: -1, timer: 0, raf: 0, faces: new Set(), settle: 0 };

export const faceMarkup = cls => `<svg class="epic-face ${cls || ''}" viewBox="-40 -50 461 576" aria-hidden="true"><g class="ef-body"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">`
  + '<path class="ef-l"/><path class="ef-r"/><path class="ef-m"/></g>'
  + '<g class="ef-x ef-dots" fill="currentColor"><circle cx="140" cy="-14" r="15"/><circle cx="190" cy="-14" r="15"/><circle cx="240" cy="-14" r="15"/></g>'
  + '<g class="ef-x ef-q"><text x="318" y="60" font-size="130" font-weight="800" font-family="system-ui,sans-serif" fill="currentColor">?</text></g>'
  + '<g class="ef-x ef-tear"><path d="M42 292C16 330 16 356 42 356 68 356 68 330 42 292Z" fill="currentColor"/></g>'
  + '<g class="ef-x ef-zzz" fill="currentColor" font-family="system-ui,sans-serif" font-weight="800"><text x="290" y="70" font-size="70">z</text><text x="330" y="10" font-size="56">z</text><text x="362" y="-36" font-size="42">z</text></g>'
  + '<g class="ef-x ef-xeyes" fill="none" stroke="currentColor" stroke-width="34" stroke-linecap="round"><path d="M2 110L82 190M82 110L2 190M297 110L377 190M377 110L297 190"/></g>'
  + '<g class="ef-x ef-spark" fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round"><path d="M-12 40h40M8 20v40M372 20h40M392 0v40M368 300h36M386 282v36"/></g>'
  + '</g></svg>';

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return; styled = true;
  const s = document.createElement('style');
  s.textContent = `.epic-face{display:block;overflow:visible}.epic-face .ef-x{opacity:0;transform-box:fill-box;transform-origin:center}
.epic-face .ef-dots circle{transform-box:fill-box;transform-origin:center;animation:efDot 1.2s ease-in-out infinite}.epic-face .ef-dots circle:nth-child(2){animation-delay:.18s}.epic-face .ef-dots circle:nth-child(3){animation-delay:.36s}
@keyframes efDot{0%,100%{transform:translateY(0);opacity:.45}40%{transform:translateY(-14px);opacity:1}}
.epic-face .ef-tear path{animation:efTear 2.2s ease-in infinite;transform-box:fill-box}@keyframes efTear{0%{transform:translateY(-14px) scale(.6);opacity:0}25%{opacity:1}100%{transform:translateY(90px) scale(1);opacity:0}}
.epic-face .ef-zzz text{animation:efZ 2.4s ease-in-out infinite;transform-box:fill-box}.epic-face .ef-zzz text:nth-child(2){animation-delay:.5s}.epic-face .ef-zzz text:nth-child(3){animation-delay:1s}
@keyframes efZ{0%{transform:translate(-10px,10px);opacity:0}30%{opacity:1}100%{transform:translate(12px,-16px);opacity:0}}
.epic-face .ef-spark path{animation:efSpark .9s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:center}@keyframes efSpark{from{transform:scale(.7) rotate(-8deg);opacity:.5}to{transform:scale(1.1) rotate(8deg);opacity:1}}
.epic-face .ef-q text{animation:efQ 1.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes efQ{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(10deg)}}
@media (prefers-reduced-motion:reduce){.epic-face *{animation:none!important}}`;
  document.head.appendChild(s);
}

function refs(svg) {
  if (!svg._ef) svg._ef = { l: svg.querySelector('.ef-l'), r: svg.querySelector('.ef-r'), m: svg.querySelector('.ef-m'), body: svg.querySelector('.ef-body'), x: EXTRAS.map(n => svg.querySelector('.ef-' + n)) };
  return svg._ef;
}

function render(now) {
  const p = st.cur.slice(), d = st.def, still = reduced();
  // blink: the eyes close to a short line and open again (not while they are already flat or hidden)
  let b = 0;
  if (st.blinkT0 >= 0) { const k = (now - st.blinkT0) / 170; if (k >= 1) st.blinkT0 = -1; else b = 1 - Math.abs(k * 2 - 1); }
  if (b > 0) for (const o of [0, 8]) {
    const cx = (p[o] + p[o + 6]) / 2, cy = (p[o + 1] + p[o + 7]) / 2, c = [cx - 38, cy, cx - 13, cy, cx + 13, cy, cx + 38, cy];
    for (let i = 0; i < 8; i++) p[o + i] += (c[i] - p[o + i]) * b;
    p[24] += (52 - p[24]) * b;
  }
  if (d.loopM && !still) { const k = (Math.sin(now / d.loopM.ms * 2 * Math.PI) + 1) / 2; for (let i = 0; i < 8; i++) p[16 + i] += (d.loopM.to[i] - p[16 + i]) * k; }
  let dx = 0, dy = 0;
  if (d.wob && !still) { const a = Math.sin(now / d.wob.ms * 2 * Math.PI); dx = (d.wob.x || 0) * a; dy = (d.wob.y || 0) * Math.sin(now / d.wob.ms * 2 * Math.PI + (d.wob.x ? 1.3 : 0)); }
  for (const svg of st.faces) {
    if (!svg.isConnected) continue;
    const r = refs(svg);
    r.l.setAttribute('d', dPath(p.slice(0, 8))); r.r.setAttribute('d', dPath(p.slice(8, 16))); r.m.setAttribute('d', dPath(p.slice(16, 24)));
    r.l.setAttribute('stroke-width', Math.max(14, f(p[24]))); r.r.setAttribute('stroke-width', Math.max(14, f(p[24]))); r.m.setAttribute('stroke-width', Math.max(14, f(p[25])));
    const eo = clamp01(p[26]); r.l.style.opacity = r.r.style.opacity = eo;
    r.body.setAttribute('transform', `translate(${f(dx)} ${f(dy + p[28])}) rotate(${f(p[27])} 190 230)`);
    r.x.forEach((g, i) => { if (g) g.style.opacity = clamp01(p[29 + i]); });
  }
}

function frame(now) {
  st.raf = 0;
  const live = [...st.faces].some(s => s.isConnected);
  if (!live) return;
  let busy = false;
  if (st.dur > 0 && st.t0) {
    const t = clamp01((now - st.t0) / st.dur);
    for (let i = 0; i < st.cur.length; i++) {
      let pr;
      if (i < 16 || i === 24 || i === 26) pr = st.ease(t);                           // eyes lead
      else if (i < 26) pr = st.ease(clamp01((t - .12) / .88));                       // the mouth follows a moment later
      else if (i < 29) pr = ease(t);                                                 // tilt and drop with the eyes
      else pr = st.to[i] > st.from[i] ? ease(clamp01((t - .45) / .55)) : ease(clamp01(t * 2));  // extras appear last, go first
      st.cur[i] = st.from[i] + (st.to[i] - st.from[i]) * pr;
    }
    if (t >= 1) { st.dur = 0; st.cur = [...st.to]; } else busy = true;
  }
  if (st.blinkT0 >= 0) busy = true;
  if ((st.def.wob || st.def.loopM) && !reduced()) busy = true;
  render(now);
  if (busy) st.raf = requestAnimationFrame(frame);
}
const wake = () => { if (!st.raf && typeof requestAnimationFrame === 'function') st.raf = requestAnimationFrame(frame); };

function scheduleBlink() {
  clearTimeout(st.timer);
  if (reduced()) return;
  st.timer = setTimeout(() => {
    const flat = st.def.hide || ['sleepy', 'waking'].includes(st.name);
    if (!flat && !document.hidden && st.dur === 0) { st.blinkT0 = performance.now(); wake(); }
    scheduleBlink();
  }, 2400 + Math.random() * 4200);
}

/** Show an emotion (one of EMOTIONS) on every mounted face; the faces morph from whatever they show now. `ms` = how long the change takes. */
export function setEmotion(name, ms) {
  if (!POSES[name]) return;
  clearTimeout(st.settle); clearTimeout(st.flash);
  st.name = name; st.def = DEFS[name]; st.from = [...st.cur]; st.to = [...POSES[name]];
  st.ease = st.def.back ? back : ease;
  st.dur = reduced() ? 0 : (ms || (name === 'dead' || name === 'surprised' ? 220 : 380));
  st.t0 = performance.now() || 1;
  if (!st.dur) { st.cur = [...st.to]; }
  if (st.def.then) st.settle = setTimeout(() => setEmotion(st.def.then[0]), st.def.then[1]);
  wake(); if (!st.raf) render(performance.now());
}
/** Show an emotion for a while, then go to another one (default neutral). */
export function flashEmotion(name, ms, next) {
  setEmotion(name);
  clearTimeout(st.flash); st.flash = setTimeout(() => setEmotion(next || 'neutral'), ms);
}
export const currentEmotion = () => st.name;

/** Make an <svg> made by faceMarkup() show the face. */
export function mountFace(svg) {
  style(); st.faces.add(svg); refs(svg);
  render(performance.now()); wake();
  if (!st.timer) scheduleBlink();
  return svg;
}

/** A standalone, still SVG of one emotion (same structure as the template: eye-left, eye-right, mouth, extras), for editing in Figma or any vector tool. */
export function staticFaceSvg(name) {
  const p = POSES[name], d = DEFS[name]; if (!p) return '';
  const w = (a, id, sw, op) => `<path id="${id}" d="${dPath(a)}" stroke-width="${f(sw)}"${op === 0 ? ' opacity="0"' : ''}/>`;
  const on = n => d.x && d.x.includes(n);
  const extra = [];
  if (on('dots')) extra.push('<g id="dots" fill="#111" stroke="none"><circle cx="140" cy="-14" r="15"/><circle cx="190" cy="-14" r="15"/><circle cx="240" cy="-14" r="15"/></g>');
  if (on('q')) extra.push('<text id="question" x="318" y="60" font-size="130" font-weight="800" font-family="sans-serif" fill="#111" stroke="none">?</text>');
  if (on('tear')) extra.push('<path id="tear" d="M42 292C16 330 16 356 42 356 68 356 68 330 42 292Z" fill="#111" stroke="none"/>');
  if (on('zzz')) extra.push('<g id="zzz" fill="#111" stroke="none" font-family="sans-serif" font-weight="800"><text x="290" y="70" font-size="70">z</text><text x="330" y="10" font-size="56">z</text><text x="362" y="-36" font-size="42">z</text></g>');
  if (on('xeyes')) extra.push('<path id="x-eyes" d="M2 110L82 190M82 110L2 190M297 110L377 190M377 110L297 190" stroke-width="34"/>');
  if (on('spark')) extra.push('<path id="sparks" d="M-12 40h40M8 20v40M372 20h40M392 0v40M368 300h36M386 282v36" stroke-width="14"/>');
  const body = `<g fill="none" stroke="#111" stroke-linecap="round" stroke-linejoin="round">${d.hide ? '' : w(p.slice(0, 8), 'eye-left', p[24]) + w(p.slice(8, 16), 'eye-right', p[24])}${w(p.slice(16, 24), 'mouth', p[25])}${extra.join('')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 501 606" width="501" height="606"><g transform="translate(0 ${f(p[28])}) rotate(${f(p[27])} 190 230)">${body}</g></svg>\n`;
}
