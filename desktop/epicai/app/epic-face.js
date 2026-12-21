// epic AI's face with emotions. The face is three strokes (left eye, right eye, mouth), each ONE cubic curve (start, two handles, end) like the
// template Downloads/eai-face-template.svg, plus a few "extras" (thinking dots, zzz, X eyes, sparks, ?) that fade in around it.
// Every emotion is just a set of numbers for those strokes, so a change of emotion is a smooth morph of the numbers: the eyes lead, the mouth
// follows a moment later, extras fade in once the face has settled, and some emotions keep moving (the mouth talks, the face bounces, shakes or breathes).
// Every few seconds the eyes blink on their own. Everything is off under prefers-reduced-motion (the face just switches).
// One state for the whole page: every face mounted with mountFace() shows the same emotion. The desktop app has an identical copy and the Android app a Kotlin port (keep the three in step).
// The faces are the owner's designs from Figma (page 3, frame "eai emotions"): copy a curve = the layer's points minus 60 (frame margin). A fourth stroke T (tongue / hook) exists for thinking and dead.

const mirror = a => [379 - a[0], a[1], 379 - a[2], a[3], 379 - a[4], a[5], 379 - a[6], a[7]];
const line = (a, b, c, d) => [a, b, a + (c - a) / 3, b + (d - b) / 3, a + 2 * (c - a) / 3, b + 2 * (d - b) / 3, c, d];
const arch = (cx, cy, hw, peak) => [cx - hw, cy, cx - hw * .55, cy - peak * 1.33, cx + hw * .55, cy - peak * 1.33, cx + hw, cy];
const GESTURE_MS_ONCE = 1200;   // a nod (two beats) or shake (three) lasts this long and then the head rests
const EXTRAS = ['dots', 'zzz', 'xeyes', 'spark', 'q'];
const NEUTRAL_MOUTH = [40, 421, 140, 454.333, 240, 454.333, 340, 421];

// L = left eye (the right eye is its mirror unless R is given), M = mouth, ew / mw = stroke widths, hide = no eye strokes (dead),
// rot / dy = tilt and drop of the whole face, x = extras shown, wob = shaking/bouncing {x, y, ms}, loopM = mouth keeps moving to this pose every ms,
// back = overshoot ease (a pop), then = [emotion, ms] it settles into by itself.
const DEFS = {
  neutral: { L: line(42, 40, 42, 260), M: NEUTRAL_MOUTH },
  thinking: { L: line(56, 73, 56, 243), R: line(330.5, 12.5, 330.5, 192.5), M: [151.1, 442.3, 200.6, 431.7, 260, 418.6, 338.5, 388.4], T: [337.3, 388.1, 330.7, 410, 322.4, 436.3, 299, 472], mw: 56, x: ['dots'] },
  listening: { L: line(42, 10, 42, 285), M: line(150, 445, 230, 445), mw: 56, wob: { y: 3, ms: 1400 } },
  speaking: { L: line(42, 40, 42, 260), M: [60, 415, 140, 470, 240, 470, 320, 415], mw: 66, loopM: { to: [60, 415, 142.5, 415, 241, 415, 320, 415], ms: 340 } },   // the owner's redesign (2026-12-19): the mouth flaps between the smile and a flat line of the same width
  excited: { L: [-6, 172, 15.6, 62.9, 68.4, 62.9, 90, 172], R: [385, 172, 363.4, 62.9, 310.6, 62.9, 289, 172], ew: 56, M: [10, 385, 120, 505, 260, 505, 370, 385], mw: 84, wob: { y: 14, ms: 340 }, x: ['spark'], back: true },
  proud: { L: [-7.8, 189.1, 17.7, 243, 68.1, 238.6, 83.9, 181.1], R: [377.7, 155.4, 362, 212.9, 311.6, 217.3, 286.1, 163.4], ew: 50, M: [86.6, 418.8, 169.2, 444.7, 248.8, 437.7, 325.7, 397.8], mw: 66 },
  confused: { L: [56.5, 57.7, 51.4, 115.8, 46.3, 174, 41.3, 232], R: [355.6, 23.6, 350.4, 83.4, 345.2, 143.2, 339.9, 203], M: [22.3, 426.1, 106.8, 378.3, 236.6, 500.1, 322, 442.3], mw: 58, x: ['q'] },
  sleepy: { L: line(8, 223, 76, 223), ew: 50, M: line(158, 450, 226, 450), mw: 50, wob: { y: 6, ms: 2600 }, x: ['zzz'] },
  waking: { L: line(42, 154, 42, 254), ew: 70, M: line(150, 444, 230, 444), mw: 56, then: ['neutral', 700] },
  working: { L: line(8, 125, 76, 175), ew: 64, M: line(110, 442, 270, 442), mw: 56, wob: { x: 6, ms: 1800 } },
  dead: { L: line(42, 40, 42, 260), hide: true, M: [52, 376.6, 136.4, 351.1, 244.9, 441.1, 330.3, 408.7], T: [224, 445, 224, 533, 341.7, 486.3, 328.5, 409.5], mw: 56, x: ['xeyes'] },
  // searching: eyes follow a magnifying glass that sweeps beside the face (mag = the glass extra, pose slot 43)
  searching: { L: line(140, 50, 140, 235), R: line(349, 50, 349, 235), M: [108.5, 383.5, 249.5, 346.9, 340, 338, 324.5, 373], mw: 66, mag: true },   // redesigned 2026-12-19: eyes and mouth look right, toward the glass
  // yes / no gestures: the head moves for a couple of beats (once = starts from rest when the emotion starts), then the caller goes back to whatever it was doing
  nod: { L: line(42, 40, 42, 260), M: [40, 415, 140, 462, 240, 462, 340, 415], wob: { y: 10, ms: 600, once: true } },
  shake: { L: line(42, 40, 42, 260), M: line(120, 440, 260, 440), mw: 60, wob: { x: 12, ms: 400, once: true } },
  // looking (at your screen): eyes wide open sweep across like reading, viewfinder corners frame the face and a scan line passes over it (scan = pose slot 44)
  looking: { L: line(42, 16, 42, 275), ew: 88, M: line(165, 446, 215, 446), mw: 56, scan: true },
  curious: { L: [58.4, -9.8, 52.1, 80, 45.8, 169.8, 39.6, 259.6], R: [347.8, 80.6, 344.1, 133.8, 340.4, 187.1, 336.6, 240.3], M: line(172.1, 429.2, 184, 430.1), mw: 64 },
};
export const EMOTIONS = Object.keys(DEFS);

// pose vector: L(0-7) R(8-15) M(16-23) ew(24) mw(25) eyeOpacity(26) rot(27) dy(28) extras(29-33) T(34-41) Topacity(42) magnifier(43) screen scan(44)
function poseOf(d) {
  const p = [...d.L, ...(d.R || mirror(d.L)), ...(d.M || NEUTRAL_MOUTH), d.ew || 80, d.mw || 80, d.hide ? 0 : 1, d.rot || 0, d.dy || 0];
  EXTRAS.forEach(n => p.push(d.x && d.x.includes(n) ? 1 : 0));
  p.push(...(d.T || d.M || NEUTRAL_MOUTH), d.T ? 1 : 0, d.mag ? 1 : 0, d.scan ? 1 : 0);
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
  + '<path class="ef-l"/><path class="ef-r"/><path class="ef-m"/><path class="ef-t"/></g>'
  + '<g class="ef-x ef-dots" fill="currentColor"><circle cx="660" cy="235" r="30"/><circle cx="750" cy="235" r="30"/><circle cx="840" cy="235" r="30"/></g>'
  + '<g class="ef-x ef-zzz" fill="currentColor" font-family="system-ui,sans-serif" font-weight="800"><text x="290" y="70" font-size="70">z</text><text x="330" y="10" font-size="56">z</text><text x="362" y="-36" font-size="42">z</text></g>'
  + '<g class="ef-x ef-xeyes" fill="none" stroke="currentColor" stroke-width="34" stroke-linecap="round"><path d="M20.5 99L88.6 189.4M99.8 110.1L9.4 178.2M312.7 140.1L380.7 230.4M391.9 151.2L301.5 219.3"/></g>'
  + '<g class="ef-x ef-spark" fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round"><path d="M-12 40h40M8 20v40M372 20h40M392 0v40M368 300h36M386 282v36"/></g>'
  + '<g class="ef-mag"><g fill="none" stroke="currentColor" stroke-linecap="round"><circle cx="530" cy="213" r="62" stroke-width="24"/><path d="M484 259L420 319" stroke-width="30"/></g></g>'
  + '<g class="ef-scan"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M-52 40V-44H32M432 40V-44H348M-52 428V512H32M432 428V512H348" stroke-width="30"/><path class="ef-scanline" d="M-34 -14H414" stroke-width="20" opacity=".6"/></g></g>'
  + '<g class="ef-x ef-q"><text x="158" y="175" font-size="120" font-weight="800" font-family="system-ui,sans-serif" fill="currentColor">?</text></g>'
  + '</g></svg>';

/** A still neutral face (nothing moves, never changes with the emotion): for the header and the empty chat. */
export const stillFaceMarkup = cls => {
  const n = POSES.neutral;
  return `<svg class="epic-face ${cls || ''}" viewBox="-40 -50 461 576" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">`
    + `<path d="${dPath(n.slice(0, 8))}" stroke-width="${n[24]}"/><path d="${dPath(n.slice(8, 16))}" stroke-width="${n[24]}"/><path d="${dPath(n.slice(16, 24))}" stroke-width="${n[25]}"/></g></svg>`;
};

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return; styled = true;
  const s = document.createElement('style');
  s.textContent = `.epic-face{display:block;overflow:visible}.epic-face .ef-x,.epic-face .ef-mag,.epic-face .ef-scan{opacity:0;transform-box:fill-box;transform-origin:center}.epic-face .ef-scanline{animation:efScan 2s ease-in-out infinite alternate}@keyframes efScan{from{transform:translateY(0)}to{transform:translateY(496px)}}.epic-face .ef-mag>g{animation:efMag 1.9s ease-in-out infinite;transform-box:fill-box;transform-origin:30% 30%}@keyframes efMag{0%,100%{transform:translate(0,-26px) rotate(-6deg)}50%{transform:translate(-8px,34px) rotate(7deg)}}
.epic-face .ef-dots circle{transform-box:fill-box;transform-origin:center;animation:efDot 1.2s ease-in-out infinite}.epic-face .ef-dots circle:nth-child(2){animation-delay:.18s}.epic-face .ef-dots circle:nth-child(3){animation-delay:.36s}
@keyframes efDot{0%,100%{transform:translateY(0);opacity:.45}40%{transform:translateY(-40px);opacity:1}}
.epic-face .ef-zzz text{animation:efZ 2.4s ease-in-out infinite;transform-box:fill-box}.epic-face .ef-zzz text:nth-child(2){animation-delay:.5s}.epic-face .ef-zzz text:nth-child(3){animation-delay:1s}
@keyframes efZ{0%{transform:translate(-10px,10px);opacity:0}30%{opacity:1}100%{transform:translate(12px,-16px);opacity:0}}
.epic-face .ef-spark path{animation:efSpark .9s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:center}@keyframes efSpark{from{transform:scale(.7) rotate(-8deg);opacity:.5}to{transform:scale(1.1) rotate(8deg);opacity:1}}
.epic-face .ef-q text{animation:efQ 1.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes efQ{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(10deg)}}
@media (prefers-reduced-motion:reduce){.epic-face *{animation:none!important}}`;
  document.head.appendChild(s);
}

function refs(svg) {
  if (!svg._ef) svg._ef = { l: svg.querySelector('.ef-l'), r: svg.querySelector('.ef-r'), m: svg.querySelector('.ef-m'), t: svg.querySelector('.ef-t'), body: svg.querySelector('.ef-body'), x: EXTRAS.map(n => svg.querySelector('.ef-' + n)), mag: svg.querySelector('.ef-mag'), scan: svg.querySelector('.ef-scan') };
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
  // a nod / shake is the head TURNING, not the picture sliding: a nod tips the face forward (eyes drop toward the mouth, the face is squashed from top to bottom), a shake turns it side to side (features slide and squeeze together, a small tilt)
  if (d.wob && d.wob.once && !still && now - st.t0 < GESTURE_MS_ONCE) {
    const ph = (now - st.t0) / d.wob.ms * 2 * Math.PI;
    if (d.wob.y) { const s = (1 - Math.cos(ph)) / 2, k = 1 - .2 * s; for (let i = 1; i < 16; i += 2) p[i] += 22 * s; for (let i = 1; i < 24; i += 2) p[i] = 230 + (p[i] - 230) * k; p[24] *= 1 - .08 * s; }
    if (d.wob.x) { const g = Math.sin(ph), k = 1 - .16 * Math.abs(g); for (let i = 0; i < 16; i += 2) p[i] += 16 * g; for (let i = 16; i < 24; i += 2) p[i] += 6 * g; for (let i = 0; i < 24; i += 2) p[i] = 190 + (p[i] - 190) * k; p[27] += 5 * g; }
  }
  if (d.loopM && !still) { const k = (Math.sin(now / d.loopM.ms * 2 * Math.PI) + 1) / 2; for (let i = 0; i < 8; i++) p[16 + i] += (d.loopM.to[i] - p[16 + i]) * k; if (d.loopM.w) p[25] += (d.loopM.w - p[25]) * k; }
  let dx = 0, dy = 0;
  if (d.wob && !still) {
    if (d.wob.once) { if (now - st.t0 < GESTURE_MS_ONCE) { const ph = (now - st.t0) / d.wob.ms * 2 * Math.PI; dx = (d.wob.x || 0) * Math.sin(ph); dy = (d.wob.y || 0) * (1 - Math.cos(ph)) / 2; } }   // nod = down and back up, shake = left and right; it stops by itself after 1.2 s, never goes on forever
    else { const a = Math.sin(now / d.wob.ms * 2 * Math.PI); dx = (d.wob.x || 0) * a; dy = (d.wob.y || 0) * Math.sin(now / d.wob.ms * 2 * Math.PI + (d.wob.x ? 1.3 : 0)); }
  }
  // looking at the screen: the eyes also sweep across it by themselves (and the mouth drifts a touch with them)
  const sc = still ? 0 : clamp01(p[44]);
  if (sc > 0.001) {
    const ex = sc * .95 * Math.sin(now / 1500 * 2 * Math.PI), ey = sc * (.25 + .35 * Math.sin(now / 2300 * 2 * Math.PI));
    for (const o of [0, 8]) for (let i = 0; i < 8; i += 2) { p[o + i] += ex * 34; p[o + i + 1] += ey * 26; }
    for (let i = 0; i < 8; i += 2) { p[16 + i] += ex * 10; p[16 + i + 1] += ey * 6; }
  }
  for (const svg of st.faces) {
    if (!svg.isConnected) continue;
    const r = refs(svg);
    r.l.setAttribute('d', dPath(p.slice(0, 8))); r.r.setAttribute('d', dPath(p.slice(8, 16))); r.m.setAttribute('d', dPath(p.slice(16, 24))); r.t.setAttribute('d', dPath(p.slice(34, 42))); r.t.setAttribute('stroke-width', Math.max(14, f(p[25]))); r.t.style.opacity = clamp01(p[42]);
    r.l.setAttribute('stroke-width', Math.max(14, f(p[24]))); r.r.setAttribute('stroke-width', Math.max(14, f(p[24]))); r.m.setAttribute('stroke-width', Math.max(14, f(p[25])));
    const eo = clamp01(p[26]); r.l.style.opacity = r.r.style.opacity = eo;
    r.body.setAttribute('transform', `translate(${f(dx)} ${f(dy + p[28])}) rotate(${f(p[27])} 190 230)`);
    r.x.forEach((g, i) => { if (g) g.style.opacity = clamp01(p[29 + i]); });
    if (r.mag) r.mag.style.opacity = clamp01(p[43]);
    if (r.scan) r.scan.style.opacity = clamp01(p[44]);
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
      if (i === 43 || i === 44) pr =st.to[i] > st.from[i] ? ease(clamp01((t - .45) / .55)) : ease(clamp01(t * 2));   // the glass appears last, goes first
      else if (i < 16 || i === 24 || i === 26) pr = st.ease(t);                           // eyes lead
      else if (i < 26 || i >= 34) pr = st.ease(clamp01((t - .12) / .88));            // the mouth (and its tongue / hook) follows a moment later
      else if (i < 29) pr = ease(t);                                                 // tilt and drop with the eyes
      else pr = st.to[i] > st.from[i] ? ease(clamp01((t - .45) / .55)) : ease(clamp01(t * 2));  // extras appear last, go first
      st.cur[i] = st.from[i] + (st.to[i] - st.from[i]) * pr;
    }
    if (t >= 1) { st.dur = 0; st.cur = [...st.to]; } else busy = true;
  }
  if (st.blinkT0 >= 0) busy = true;
  if (st.def.scan && !reduced()) busy = true;
  if ((st.def.wob || st.def.loopM) && !reduced() && !(st.def.wob && st.def.wob.once && now - st.t0 >= GESTURE_MS_ONCE && !st.def.loopM)) busy = true;
  render(now);
  if (busy) st.raf = requestAnimationFrame(frame);
}
const wake = () => { if (!st.raf && typeof requestAnimationFrame === 'function') st.raf = requestAnimationFrame(frame); };

const BUSY_FACE = ['thinking', 'searching', 'looking'];   // waiting faces blink more often, so you can see it is alive
function scheduleBlink() {
  clearTimeout(st.timer);
  if (reduced()) return;
  st.timer = setTimeout(() => {
    const flat = st.def.hide || ['sleepy', 'waking'].includes(st.name);
    if (!flat && !document.hidden && st.dur === 0) { st.blinkT0 = performance.now(); wake(); }
    scheduleBlink();
  }, BUSY_FACE.includes(st.name) ? 800 + Math.random() * 1300 : 2400 + Math.random() * 4200);
}

/** Show an emotion (one of EMOTIONS) on every mounted face; the faces morph from whatever they show now. `ms` = how long the change takes. */
export function setEmotion(name, ms) {
  if (!POSES[name]) return;
  clearTimeout(st.settle); clearTimeout(st.flash);
  st.name = name; st.def = DEFS[name]; st.from = [...st.cur]; st.to = [...POSES[name]];
  st.ease = st.def.back ? back : ease;
  st.dur = reduced() ? 0 : (ms || (name === 'dead' ? 220 : 380));
  st.t0 = performance.now() || 1;
  if (!st.dur) { st.cur = [...st.to]; }
  if (st.def.then) st.settle = setTimeout(() => setEmotion(st.def.then[0]), st.def.then[1]);
  if (BUSY_FACE.includes(name) && st.timer) scheduleBlink();
  wake(); if (!st.raf) render(performance.now());
}
/** Show an emotion for a while, then go to another one (default neutral). */
export function flashEmotion(name, ms, next) {
  setEmotion(name);
  clearTimeout(st.flash); st.flash = setTimeout(() => setEmotion(next || 'neutral'), ms);
}
export const currentEmotion = () => st.name;

/** 'nod' when an answer opens with a yes, 'shake' when it opens with a no, else null (so the face can nod or shake along). */
export function gestureFor(text) {
  const t = String(text || '').replace(/^[\s"'*_>#-]+/, '').slice(0, 40);
  if (/^(yes|yeah|yep|yup|sure|absolutely|definitely|correct|exactly|of course|indeed)\b/i.test(t)) return 'nod';
  if (/^(no(?!\s+(problem|worries|doubt))|nope|nah|not really|not quite|unfortunately|sadly|never)\b/i.test(t)) return 'shake';
  return null;
}
/** How long the gesture lasts (two nods / three shakes). */
export const GESTURE_MS = { nod: 1200, shake: 1200 };

/** Make an <svg> made by faceMarkup() show the face. */
export function mountFace(svg) {
  style(); for (const o of st.faces) if (!o.isConnected) st.faces.delete(o);
  st.faces.add(svg); refs(svg);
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
  if (on('dots')) extra.push('<g id="dots" fill="#111" stroke="none"><circle cx="660" cy="235" r="30"/><circle cx="750" cy="235" r="30"/><circle cx="840" cy="235" r="30"/></g>');
  if (on('zzz')) extra.push('<g id="zzz" fill="#111" stroke="none" font-family="sans-serif" font-weight="800"><text x="290" y="70" font-size="70">z</text><text x="330" y="10" font-size="56">z</text><text x="362" y="-36" font-size="42">z</text></g>');
  if (on('xeyes')) extra.push('<path id="x-eyes" d="M20.5 99L88.6 189.4M99.8 110.1L9.4 178.2M312.7 140.1L380.7 230.4M391.9 151.2L301.5 219.3" stroke-width="34"/>');
  if (on('spark')) extra.push('<path id="sparks" d="M-12 40h40M8 20v40M372 20h40M392 0v40M368 300h36M386 282v36" stroke-width="14"/>');
  if (d.mag) extra.push('<g id="magnifier"><circle cx="530" cy="213" r="62" stroke-width="24"/><path d="M484 259L420 319" stroke-width="30"/></g>');
  if (d.scan) extra.push('<g id="screen-scan"><path d="M-52 40V-44H32M432 40V-44H348M-52 428V512H32M432 428V512H348" stroke-width="30"/><path d="M-34 241H414" stroke-width="20" opacity=".6"/></g>');
  if (on('q')) extra.push('<text id="question" x="158" y="175" font-size="120" font-weight="800" font-family="sans-serif" fill="#111" stroke="none">?</text>');
  const body = `<g fill="none" stroke="#111" stroke-linecap="round" stroke-linejoin="round">${d.hide ? '' : w(p.slice(0, 8), 'eye-left', p[24]) + w(p.slice(8, 16), 'eye-right', p[24])}${w(p.slice(16, 24), 'mouth', p[25])}${p[42] ? w(p.slice(34, 42), 'mouth', p[25]) : ''}${extra.join('')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 980 606" width="980" height="606"><g transform="translate(0 ${f(p[28])}) rotate(${f(p[27])} 190 230)">${body}</g></svg>\n`;
}
