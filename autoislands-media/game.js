/* The game on oeper.dev/autoislands: a small world with your island, the hub and slime island. A tiny macro does what the real one does.
   Every job is a generator that gets the seconds since the last picture; stopping the macro is dropping the generator. */
(() => {
  const $ = id => document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const farm = $('farm'), f = farm.getContext('2d');
  const WIDE = 52, TALL = 24.5, LEFT = 11, TOP = 11.8;                 // the whole world, in half tiles
  const rand = (a, b) => a + Math.random() * (b - a), pick = l => l[Math.floor(Math.random() * l.length)];
  const odd = (x, y) => Math.abs(Math.sin(x * 127.1 + y * 311.7) * 43758.5) % 1;
  const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  const DIRT = ['#8a6238', '#7d5832', '#694927'], STONE = ['#8d99a5', '#7a8692', '#66727e'], TRUNK = ['#8a5a33', '#7a4e2b', '#653f22'], LEAF = ['#3f9b3a', '#338331', '#2a6f29'];
  const WOOD = ['#c98f4c', '#b27a3b', '#97652e'], IRON = ['#e0a783', '#d19570', '#b97f5c'], RARE = ['#8df5ee', '#5fdcd5', '#3fbcb8'], CLAY = ['#ec5a43', '#c94733', '#a83726'], AQUA = ['#5fe0d0', '#3fc0b0', '#2ba394'];
  const PURPLE = ['#b06cf0', '#9250d8', '#763bb8'], DARK = ['#4a4f63', '#3c4052', '#2f3242'], CREAM = ['#f7e6c4', '#e3cda3', '#cbb286'], POTATO = ['#d9a75a', '#c08e44', '#a67734'];
  const SLIME = { green: ['#8fe36a', '#6cc94a', '#52a836'], blue: ['#7cc4ff', '#54a4ec', '#3c86cc'], pink: ['#ff9fd2', '#f078b8', '#d05a9a'] };
  const LANDS = {
    home: { x: 0, y: 0, r: 5, top: [['#63c04a', '#4b9a38', '#3d842e'], ['#5ab642', '#4b9a38', '#3d842e']], name: 'Your island' },
    hub: { x: 4, y: -14, r: 2, top: [['#c3ccd6', '#a3aeba', '#8a95a2'], ['#b6c0cb', '#a3aeba', '#8a95a2']], name: 'Hub' },
    slimes: { x: 19, y: -13, r: 4, top: [['#7fce52', '#5fa83c', '#4c8f2f'], ['#75c449', '#5fa83c', '#4c8f2f']], name: 'Slime island' } };
  const HUB = LANDS.hub, ISLE = LANDS.slimes, SPAWN = [0, 1], OUT = [4, 3], IN = [HUB.x - 1.3, HUB.y + 1.5], ON = [HUB.x + 1.6, HUB.y - 1.2], ISLE_IN = [ISLE.x - 2.6, ISLE.y + 3];
  const TREE = [ISLE.x - .6, ISLE.y - 1.8], BRANCH = [ISLE.x - .6, ISLE.y - .2], HIGH = 2.3, FIELD = [ISLE.x + .6, ISLE.y + 1.2], BAKER = [HUB.x - .6, HUB.y - 1.2];
  // where each job is done, and the clay on the way there from the spawn
  const PLACES = {
    ores: { land: 'home', via: [[-1, 0], [-2, -1]], at: [-3, -2.4] },
    trees: { land: 'home', via: [[1, 0], [2, -1]], at: [3, -2.4] },
    chests: { land: 'home', via: [[-1, 2]], at: [-2, 2.7] },
    baker: { land: 'hub', via: [], at: [HUB.x - .5, HUB.y + .3] },
    safe: { land: 'slimes', via: [[ISLE.x - 1.6, ISLE.y + 1.4]], at: BRANCH, z: HIGH },
    greedy: { land: 'slimes', via: [], at: FIELD } };
  const NAMES = { ores: 'Mine ores', trees: 'Chop trees', chests: 'Empty the chests', baker: 'Check the baker', safe: 'Slimes, safe', greedy: 'Slimes, greedy', mine: 'Your walk' };
  const LONG = { ores: 11, trees: 9, safe: 13, greedy: 13 };

  // ---- everything in the world
  const rock = (x, y) => ({ kind: 'ore', x, y, hp: 1, grow: 1, back: 0, rare: Math.random() < .14 });
  const ores = [[-4.6, -3.2], [-3.2, -4.4], [-1.5, -3.6], [-4.7, -1.2], [-3, -.6]].map(p => rock(...p));
  const trees = [[2, -4.4], [4.3, -4.2], [4.5, -1.7], [1.6, -2.7]].map(([x, y]) => ({ kind: 'tree', x, y, hp: 1, grow: 1, back: 0 }));
  const chests = [-4, -3, -2, -1, 0].map((x, i) => ({ kind: 'chest', x, y: 3.9, n: i + 1, has: [8, 5, 0, 0, 0][i], open: 0 }));
  const slimes = [], bits = [], words = [], belt = [];
  let fake = null, me = { x: SPAWN[0], y: SPAWN[1], z: 0, land: 'home', place: null, hp: 100, walked: 0, eat: 0 };
  let U = 20, wide = true, ground = null, camera = 0, clock = 0, hand = null, aim = null, held = false, run = null, dark = 0, night = false, sees = true, bolt = 0;
  const bag = { iron: 0, crystal: 0, wood: 0, potato: 0, green: 0, blue: 0, pink: 0, coins: 0 };
  let its = 0, yours = 0, rounds = 0, price = 0, board = 0, owed = false, question = null, tape = null, beltClock = 0, job = null;
  const steps = ['chests', 'ores', 'trees', 'baker', 'safe', 'greedy'].map(what => ({ what, on: true }));

  // ---- the stickers: what it can do, stamped once you've seen it happen here
  const book = new Map([...document.querySelectorAll('[data-sticker]')].map(li => [li.dataset.sticker, li]));
  const got = new Set();
  function seen(id) {
    if (got.has(id) || !book.has(id)) return;
    got.add(id); book.get(id).classList.add('got');
    $('gotCount').textContent = got.size === book.size ? `All ${book.size} stickers. You've seen everything it does!` : `You've seen ${got.size} of ${book.size} happen so far.`;
    const t = $('toast'); t.textContent = got.size === book.size ? `All ${book.size} stickers!` : `Sticker ${got.size}/${book.size}: ${book.get(id).querySelector('b').textContent}`;
    t.classList.add('on'); clearTimeout(seen.t); seen.t = setTimeout(() => t.classList.remove('on'), 3200);
    if (got.size === book.size) for (let i = 0; i < 90; i++) puff(rand(-4, 20), rand(-12, 3), 3, 1, [pick(['#ec5a43', '#fab41c', '#8fe36a', '#7cc4ff', '#ff9fd2'])], 2.4);
  }

  // ---- drawing
  const at = (x, y, z = 0) => [(x - y) * U, (x + y) * U / 2 - z * U * 1.1];
  function face(c, colour, pts) { c.fillStyle = colour; c.beginPath(); pts.forEach(p => c.lineTo(p[0], p[1])); c.closePath(); c.fill(); c.strokeStyle = colour; c.lineWidth = 1; c.stroke(); }
  function cube(c, x, y, z, w, h, [top, left, right], d = w) {        // x, y = the middle; z = the bottom
    const a = w / 2, b = d / 2, p = (i, j, k) => at(x + i * a, y + j * b, z + k * h);
    face(c, left, [p(-1, 1, 0), p(1, 1, 0), p(1, 1, 1), p(-1, 1, 1)]);
    face(c, right, [p(1, -1, 0), p(1, 1, 0), p(1, 1, 1), p(1, -1, 1)]);
    face(c, top, [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)]);
  }
  const land = (l, x, y) => { const L = LANDS[l], a = x - L.x, b = y - L.y; return Math.abs(a) <= L.r + .45 && Math.abs(b) <= L.r + .45 && !(Math.abs(Math.round(a)) === L.r && Math.abs(Math.round(b)) === L.r && L.r > 2); };
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    farm.width = farm.clientWidth * d; farm.height = farm.clientHeight * d;
    U = farm.height / TALL; wide = farm.width >= WIDE * U * .98; if (wide) U = Math.min(U, farm.width / WIDE);
    ground = document.createElement('canvas'); ground.width = WIDE * U; ground.height = TALL * U;
    const c = ground.getContext('2d'); c.translate(LEFT * U, TOP * U);
    for (const L of [LANDS.hub, LANDS.slimes, LANDS.home]) {
      [[-5, L.r - 3, STONE], [-4, L.r - 2, STONE], [-3, L.r - .8, DIRT], [-2, L.r + .2, DIRT], [-1, 99, null]].forEach(([z, reach, kind]) => {
        for (let n = -2 * L.r; n <= 2 * L.r; n++) for (let i = -L.r; i <= L.r; i++) {
          const j = n - i; if (Math.abs(j) > L.r) continue;
          const x = L.x + i, y = L.y + j;
          if (kind ? Math.hypot(i, j) > reach + odd(x, y + z) * .8 : !land(L === LANDS.home ? 'home' : L === HUB ? 'hub' : 'slimes', x, y)) continue;
          if (kind) cube(c, x, y, z, 1, 1, kind);
          else { cube(c, x, y, z, 1, .72, L === HUB ? STONE : DIRT); cube(c, x, y, z + .72, 1, .28, L.top[odd(x, y) < .75 ? 0 : 1]); }
        }
      });
    }
    const flat = (x, y, c3, w = .8) => cube(c, x, y, 0, w, .05, c3);
    [[-1, 0], [-2, -1], [1, 0], [2, -1], [-1, 2], [1, 2], [2.5, 2.5]].forEach(p => flat(...p, CLAY));
    [PLACES.ores.at, PLACES.trees.at, PLACES.chests.at].forEach(p => flat(...p, AQUA));
    flat(...SPAWN, ['#e9edf2', '#c3ccd6', '#a3aeba'], .9);
    cube(c, -2, 4.9, 0, 5.4, .14, DARK, .55);                          // the conveyor
    if (!hand) hand = at(...SPAWN, 1.5);
    draw();
  }
  function pack(s) {                                                   // ores shrink when they are half gone, like in the game
    const w = (s.hp > .5 ? .92 : .68) * s.grow; if (w <= 0) return;
    cube(f, s.x, s.y, 0, w, w, STONE);
    const k = w * .24, dots = s.rare ? RARE : IRON, h = w / 2 + .004;
    [[-.22, h, .62], [.2, h, .3], [h, -.18, .66], [h, .22, .26]].forEach(([i, j, z]) => {
      const a = Math.abs(i) === h ? 0 : k / 2, b = Math.abs(j) === h ? 0 : k / 2, u = Math.abs(i) === h ? i : i * w, v = Math.abs(j) === h ? j : j * w;
      face(f, dots[a ? 1 : 2], [at(s.x + u - a, s.y + v - b, z * w), at(s.x + u + a, s.y + v + b, z * w), at(s.x + u + a, s.y + v + b, z * w + k), at(s.x + u - a, s.y + v - b, z * w + k)]);
    });
    face(f, dots[0], [at(s.x - .2 * w, s.y - .1 * w, w), at(s.x + .1 * w, s.y - .1 * w, w), at(s.x + .1 * w, s.y + .2 * w, w), at(s.x - .2 * w, s.y + .2 * w, w)]);
    if (s.kind === 'fake') { cube(f, s.x - .28, s.y + .1, w, .2, .26, STONE); cube(f, s.x + .28, s.y + .1, w, .2, .26, STONE); }
  }
  function tree(t) { const g = t.grow; if (g <= 0) return; cube(f, t.x, t.y, 0, .36 * g, 1.2 * g, TRUNK); cube(f, t.x, t.y, 1.1 * g, 1.3 * g, .85 * g, LEAF); cube(f, t.x, t.y, 1.95 * g, .8 * g, .55 * g, LEAF); }
  function portal(x, y, c3) {
    cube(f, x, y - .62, 0, .34, 2.1, DARK, .3);
    const glow = .75 + Math.sin(clock * 3 + x) * .2; f.globalAlpha = glow; face(f, c3[0], [at(x, y - .5, .1), at(x, y + .5, .1), at(x, y + .5, 1.8), at(x, y - .5, 1.8)]); f.globalAlpha = 1;
    cube(f, x, y + .62, 0, .34, 2.1, DARK, .3); cube(f, x, y, 1.8, .36, .32, DARK, 1.55);
  }
  function person() {
    const { x, y } = me, z = me.z + (me.moving ? Math.abs(Math.sin(me.walked * 5)) * .1 : 0) + (me.jump > 0 ? Math.sin(Math.min(1, me.jump / .5) * Math.PI) * .7 : 0);
    cube(f, x, y, z, .5, .5, ['#2b3f66', '#22345a', '#1a2947'], .3); cube(f, x, y, z + .5, .56, .6, ['#ffd24a', '#efbd2c', '#d3a11b'], .34); cube(f, x, y, z + 1.1, .42, .42, ['#ffe0bd', '#f3cda3', '#dfb68b']);
    if (me.eat > 0) cube(f, x + .3, y + .3, z + 1.05, .24, .24, POTATO);
    else if (held && aim) {
      const d = Math.hypot(aim.x - x, aim.y - y) || 1, r = .5 + Math.max(0, Math.sin(clock * 16)) * .14, a = at(x + (aim.x - x) / d * .3, y + (aim.y - y) / d * .3, z + .8), b = at(x + (aim.x - x) / d * r * 1.7, y + (aim.y - y) / d * r * 1.7, z + 1.05);
      f.strokeStyle = '#5b3a1e'; f.lineWidth = U * .1; f.lineCap = 'round'; f.beginPath(); f.moveTo(...a); f.lineTo(...b); f.stroke(); f.fillStyle = '#dfe7ee'; f.fillRect(b[0] - U * .2, b[1] - U * .1, U * .4, U * .2);
    }
  }
  function slime(s) { const h = s.air > 0 ? Math.sin(s.air / .45 * Math.PI) * .45 : 0, q = s.air > 0 ? 1.06 : .94 + Math.sin(clock * 5 + s.x) * .05, w = .72 * s.grow / Math.sqrt(q); f.globalAlpha = .92; cube(f, s.x, s.y, h, w, .62 * s.grow * q, SLIME[s.colour]); f.globalAlpha = 1; const e = at(s.x + w / 2, s.y + w / 2, h + .38 * s.grow); f.fillStyle = '#10202e'; f.fillRect(e[0] - U * .28, e[1] - U * .06, U * .12, U * .17); f.fillRect(e[0] + U * .16, e[1] - U * .06, U * .12, U * .17); }
  function chest(c) { cube(f, c.x, c.y, 0, .76, .46, WOOD, .6); if (c.open > 0) cube(f, c.x, c.y - .34, .46, .8, .5, WOOD, .14); else cube(f, c.x, c.y, .46, .8, .2, WOOD, .64); if (c.has) cube(f, c.x, c.y, .46, .3, c.open > 0 ? .14 : 0, POTATO); }
  function baker() { const [x, y] = BAKER; cube(f, x, y - .35, 0, .5, 1.1, ['#fff', '#e8e8ee', '#d0d0da'], .4); cube(f, x, y - .35, 1.1, .42, .42, ['#ffe0bd', '#f3cda3', '#dfb68b']); cube(f, x, y - .35, 1.52, .5, .34, ['#fff', '#e8e8ee', '#d0d0da']); cube(f, x, y + .4, 0, 1.7, .62, WOOD, .5); [-.5, 0, .5].forEach(i => cube(f, x + i, y + .4, .62, .3, .18, POTATO)); }
  function outline(o, thick) {
    const [w, h, z] = { ore: [.54, 1, 0], fake: [.54, 1.2, 0], tree: [.3, 1.15, 0], chest: [.44, .72, 0], slime: [.42, .7, o.air > 0 ? Math.sin(o.air / .45 * Math.PI) * .45 : 0] }[o.kind], p = (i, j, k) => at(o.x + i * w, o.y + j * w, z + k * h);
    f.strokeStyle = o === fake && o.known ? '#ff5a4a' : '#7dff7a'; f.globalAlpha = thick ? 1 : .6; f.lineWidth = Math.max(1.5, U * (thick ? .13 : .06)); f.lineJoin = 'round'; f.beginPath();
    [p(-1, 1, 0), p(1, 1, 0), p(1, -1, 0), p(1, -1, 1), p(-1, -1, 1), p(-1, 1, 1)].forEach(q => f.lineTo(...q)); f.closePath(); f.stroke(); f.globalAlpha = 1;
  }
  function bar(x, y, z, k, colour, w = 1.2) { const p = at(x, y, z); f.fillStyle = '#10202e'; f.fillRect(p[0] - U * w / 2 - 1, p[1] - 1, U * w + 2, U * .2 + 2); f.fillStyle = colour; f.fillRect(p[0] - U * w / 2, p[1], U * w * Math.max(0, k), U * .2); }
  const ready = o => o.hp > 0 && o.grow >= 1;
  const targets = () => ({ ores: [...ores, ...(fake ? [fake] : [])], trees, chests, safe: slimes, greedy: slimes })[job] || [];
  function draw() {
    if (!ground) return;
    f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, farm.width, farm.height);
    const bob = still ? 0 : Math.sin(clock * .9) * U * .15;
    f.translate(wide ? (farm.width - WIDE * U) / 2 + LEFT * U : -camera, (farm.height - TALL * U) / 2 + TOP * U + bob);
    f.drawImage(ground, -LEFT * U, -TOP * U);
    const things = [...ores.map(o => [o, pack]), ...trees.map(o => [o, tree]), ...chests.map(o => [o, chest]), ...slimes.map(o => [o, slime])].map(([o, fn]) => [o.x + o.y, () => fn(o)]);
    if (fake) things.push([fake.x + fake.y, () => pack(fake)]);
    belt.forEach(b => things.push([b.x + 5, () => cube(f, b.x, 4.9, .14, .26, .22, POTATO)]));
    things.push([OUT[0] + OUT[1], () => portal(...OUT, PURPLE)], [IN[0] + IN[1] + .1, () => portal(IN[0] - .3, IN[1], PURPLE)], [ON[0] + ON[1], () => portal(...ON, SLIME.green)], [ISLE_IN[0] + ISLE_IN[1], () => portal(ISLE_IN[0] - .6, ISLE_IN[1], SLIME.green)], [BAKER[0] + BAKER[1], baker]);
    things.push([TREE[0] + TREE[1], () => { cube(f, ...TREE, 0, .8, 3.6, TRUNK); }], [BRANCH[0] + BRANCH[1] - .45, () => cube(f, BRANCH[0], BRANCH[1] - .2, HIGH - .34, .5, .34, TRUNK, 1.6)], [TREE[0] + TREE[1] + .1, () => { if (me.z < 1) crown(); }]);
    things.push([me.x + me.y + (me.z > 1 ? 1.2 : .02), person]);
    if (me.z >= 1) things.push([TREE[0] + TREE[1] + .1, crown]);
    things.sort((a, b) => a[0] - b[0]).forEach(t => t[1]());
    if (dark > 0) {                                                    // night falls on what is drawn, not on the sky behind it
      f.globalCompositeOperation = 'source-atop'; f.fillStyle = `rgba(12, 20, 66, ${.5 * dark})`; f.fillRect(-farm.width * 3, -farm.height * 2, farm.width * 7, farm.height * 5);
      f.globalCompositeOperation = 'lighter';
      for (const [p, c] of [[OUT, '176,108,240'], [IN, '176,108,240'], [ON, '143,227,106'], [ISLE_IN, '143,227,106'], [BAKER, '255,190,90'], [SPAWN, '255,230,170']]) { const q = at(...p, .8), g = f.createRadialGradient(...q, 0, ...q, U * 3); g.addColorStop(0, `rgba(${c}, ${.34 * dark})`); g.addColorStop(1, `rgba(${c}, 0)`); f.fillStyle = g; f.fillRect(q[0] - U * 3, q[1] - U * 3, U * 6, U * 6); }
      f.globalCompositeOperation = 'source-over';
    }
    if (bolt > 0) { const p = at(me.x, me.y); f.strokeStyle = '#fff6b0'; f.lineWidth = U * .22; f.beginPath(); f.moveTo(p[0] + U, p[1] - U * 12); f.lineTo(p[0] - U * .5, p[1] - U * 6); f.lineTo(p[0] + U * .6, p[1] - U * 5.4); f.lineTo(...p); f.stroke(); }
    const type = (k, w = 700) => `${w} ${Math.max(U * k, 10 * Math.min(devicePixelRatio || 1, 2))}px ${getComputedStyle(document.body).fontFamily}`;
    f.textAlign = 'center'; f.font = type(.56); f.fillStyle = '#fff';
    for (const c of chests) { const p = at(c.x, c.y + .32, .16); f.fillText(c.n, p[0], p[1]); }
    if (sees && run) for (const o of targets()) if (o.kind === 'chest' || ready(o)) outline(o, o === aim);
    if (fake && fake.known) { const p = at(fake.x, fake.y, 1.7); f.font = type(.7); f.lineWidth = U * .22; f.lineJoin = 'round'; f.strokeStyle = '#fff'; f.strokeText('not an ore', p[0], p[1]); f.fillStyle = '#b8241a'; f.fillText('not an ore', p[0], p[1]); }
    for (const s of [...ores, ...trees, ...slimes]) if (s.hp < 1 && s.hp > 0) bar(s.x, s.y, s.kind === 'tree' ? 3 : 1.4, s.hp, '#44e727');
    if (me.hp < 100) bar(me.x, me.y, me.z + 2.2, me.hp / 100, me.hp < 40 ? '#ff5a4a' : '#44e727', 1.6);
    if (board > 0) { const p = at(BAKER[0], BAKER[1], 3.1), w = U * 7; f.fillStyle = '#fff'; f.beginPath(); f.roundRect(p[0] - w / 2, p[1] - U * .9, w, U * 1.5, U * .3); f.fill(); f.fillStyle = '#10202e'; f.font = type(.68); f.fillText(`Potatoes: ${price} each`, p[0], p[1] + U * .1); }
    if (tape) { f.strokeStyle = '#7dff7a'; f.lineWidth = Math.max(2, U * .1); f.setLineDash([U * .3, U * .3]); f.beginPath(); f.moveTo(...at(...SPAWN)); tape.forEach(p => f.lineTo(...at(...p))); f.stroke(); f.setLineDash([]); tape.forEach(p => { const q = at(...p); f.fillStyle = '#7dff7a'; f.fillRect(q[0] - U * .15, q[1] - U * .1, U * .3, U * .2); }); }
    for (const b of bits) { f.globalAlpha = Math.min(1, b.t * 2); f.fillStyle = b.c; f.fillRect(b.x, b.y, b.s, b.s); }
    f.font = type(.66); f.lineWidth = Math.max(3, U * .2); f.lineJoin = 'round';
    for (const w of words) { f.globalAlpha = Math.min(1, w.t * 1.5); f.strokeStyle = 'rgba(255,255,255,.9)'; f.strokeText(w.text, w.x, w.y); f.fillStyle = '#0a2a44'; f.fillText(w.text, w.x, w.y); }
    f.globalAlpha = 1; f.font = type(.72); f.fillStyle = ink;
    if (wide) for (const L of Object.values(LANDS)) { const p = at(L.x + L.r + .5, L.y + L.r + .5); f.fillText(L.name, p[0] + (L === LANDS.home ? -U * 7.4 : U * (L.r > 3 ? 6.6 : 3.6)), p[1] + U * .6); }
    if (run && !tape) { const u = U * (held ? .9 : 1); f.save(); f.translate(hand[0], hand[1]); f.beginPath(); [[0, 0], [0, 1], [.24, .78], [.4, 1.14], [.56, 1.07], [.41, .72], [.72, .7]].forEach(q => f.lineTo(q[0] * u, q[1] * u)); f.closePath(); f.fillStyle = held ? '#ffe37a' : '#fff'; f.fill(); f.strokeStyle = '#0a2a44'; f.lineWidth = Math.max(1.5, U * .07); f.stroke(); f.restore(); }
  }
  function crown() { cube(f, TREE[0], TREE[1], 3.4, 3, 1, LEAF); cube(f, TREE[0], TREE[1], 4.4, 1.9, .8, LEAF); }
  let ink = '#0a2a44';

  function puff(x, y, z, n, colours, t = .9) { if (still) return; const p = at(x, y, z); for (let i = 0; i < n; i++) bits.push({ x: p[0], y: p[1], vx: rand(-4.5, 4.5) * U, vy: -rand(0, 9) * U, s: U * rand(.12, .28), t, c: colours[i % colours.length] }); }
  function word(x, y, z, text) { const p = at(x, y, z); words.push({ x: p[0], y: p[1], text, t: 1.5 }); if (words.length > 8) words.shift(); }

  // ---- what you read: the status, what's in the bag, the phone
  function set(id, text) { if ($(id).textContent !== text) $(id).textContent = text; }
  const say = text => set('status', text);
  function counts() { for (const k in bag) set('b-' + k, bag[k].toLocaleString('en')); set('itsScore', its); set('yourScore', yours); }
  function mine(k, n, you, score = 1) { bag[k] += n; if (you) yours += score; else its += score; counts(); }   // the race counts things done, not what they gave
  function dm(text, buttons) {
    const li = document.createElement('li'), p = document.createElement('p'); p.textContent = text; li.append(p);
    if (buttons) { const row = document.createElement('div'); buttons.forEach(([name, does, main]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; if (main) b.className = 'main'; b.onclick = () => { row.remove(); does(); }; row.append(b); }); li.append(row); }
    const list = $('dms'); list.append(li); while (list.children.length > 12) list.firstElementChild.remove(); list.scrollTop = list.scrollHeight; seen('discord');
    const ping = $('ping'), copy = document.createElement('p'); copy.textContent = text; ping.replaceChildren(copy);      // the same message as it pops up over the game
    if (buttons) { const row = document.createElement('div'); [...li.querySelectorAll('button')].forEach(b => { const c = b.cloneNode(true); c.onclick = () => b.click(); row.append(c); }); ping.append(row); }
    ping.classList.add('on'); clearTimeout(dm.t); dm.t = setTimeout(() => ping.classList.remove('on'), buttons ? 9000 : 4200); return li;
  }
  const loot = () => `${bag.iron} iron, ${bag.wood} wood, ${bag.potato} potatoes, ${bag.green + bag.blue + bag.pink} gears, ${bag.coins.toLocaleString('en')} coins`;

  // ---- hits, by it or by you
  function hit(o, much, you) {
    if (!ready(o)) return;
    if (o.kind === 'fake') { if (you) { word(o.x, o.y, 1.6, 'clonk'); puff(o.x, o.y, .6, 3, STONE); } return; }
    o.hp -= much; const colours = o.kind === 'ore' ? [...(o.rare ? RARE : IRON), ...STONE] : o.kind === 'tree' ? [...LEAF, ...TRUNK] : SLIME[o.colour];
    if (you) puff(o.x, o.y, .6, 4, colours);
    if (o.hp > .01) return;
    o.hp = 0; o.back = o.kind === 'tree' ? 1.2 : 2.8; puff(o.x, o.y, .6, 14, colours); if (aim === o) aim = null;
    if (o.kind === 'ore') {
      mine('iron', 1, you); seen('ores');
      if (o.rare) { bag.crystal++; counts(); word(o.x, o.y, 1.4, 'crystallized iron!'); seen('crystal'); dm('@you Crystallized iron! That makes ' + bag.crystal + '.'); } else word(o.x, o.y, 1.4, '+1');
    } else if (o.kind === 'tree') { mine('wood', 3, you); word(o.x, o.y, 1.8, '+3 wood'); seen('trees'); }
    else {
      slimes.splice(slimes.indexOf(o), 1);
      if (you) yours++; else its++;
      if (Math.random() < .45) { bag[o.colour]++; word(o.x, o.y, 1.2, `${o.colour} gear`); puff(o.x, o.y, .8, 6, ['#fab41c', '#ffe37a']); seen('gears'); }
      counts();
    }
    if (you) $('cheer').textContent = o.rare ? 'Crystallized iron! That one can ping you on Discord.' : yours <= 3 ? 'Nice one. Now the next.' : yours > its ? "You're ahead. It never gets tired, though." : yours === its ? 'Even!' : `${its - yours} behind. It doesn't stop for snacks.`;
  }

  // ---- how it gets about
  function* wait(s) { while (s > 0) s -= yield; }
  function* walk(points, then) {
    for (const p of points) {
      for (;;) { const dx = p[0] - me.x, dy = p[1] - me.y, d = Math.hypot(dx, dy); if (d < .05) break; const dt = yield, k = Math.min(d, dt * 5.4); me.x += dx / d * k; me.y += dy / d * k; me.walked += k; me.moving = true; }
      me.moving = false; if (then) yield* wait(then);
    }
  }
  function spawn() { puff(me.x, me.y, me.z + .8, 12, ['#fff', '#dfe7ee']); Object.assign(me, { x: SPAWN[0], y: SPAWN[1], z: 0, land: 'home', place: null, moving: false, eat: 0, jump: 0 }); aim = null; held = false; slimes.length = 0; puff(me.x, me.y, .8, 12, ['#fff', '#dfe7ee']); }
  function* through(to, name) { puff(me.x, me.y, 1, 16, PURPLE); [me.x, me.y] = to; me.land = name; puff(me.x, me.y, 1, 16, PURPLE); yield* wait(.45); }
  function* go(what) {
    const p = PLACES[what]; job = null; aim = null; held = false;
    if (me.place === what) return;
    const old = PLACES[me.place];
    if (me.land !== 'home' && p.land !== me.land || me.land === p.land && p.land !== 'home' || me.land === 'home' && !old && Math.hypot(me.x - SPAWN[0], me.y - SPAWN[1]) > .3) { say('Back to the spawn'); yield* wait(.3); spawn(); yield* wait(.4); }
    else if (old) yield* walk([...old.via].reverse().concat([SPAWN]));
    me.place = null;
    say(p.land === 'home' ? 'Following the red clay' : 'To the hub portal');
    if (p.land === 'home') yield* walk(p.via, .08);
    else {
      yield* walk([[1, 2], [2.5, 2.5]], .08); seen('path'); yield* walk([OUT]); yield* through(IN, 'hub');
      if (p.land === 'slimes') { say('Through the hub'); yield* walk([[HUB.x, HUB.y + .9], ON]); yield* through(ISLE_IN, 'slimes'); say(what === 'safe' ? 'Looking for the tree with the branch' : 'To the field'); }
      yield* walk(p.via);
    }
    if (p.z) { const from = [me.x, me.y]; say('Jumping onto the branch'); for (let t = 0; t < .7;) { t += yield; const k = Math.min(1, t / .7); me.x = from[0] + (p.at[0] - from[0]) * k; me.y = from[1] + (p.at[1] - from[1]) * k; me.z = p.z * k + Math.sin(k * Math.PI) * 1.3; } me.z = p.z; seen('safe'); }
    else yield* walk([p.at]);
    if (p.land === 'home' && what !== 'mine') seen('path');
    me.place = what;
  }
  function* point(p, dt) { const k = 1 - Math.exp(-dt * 13); hand[0] += (p[0] - hand[0]) * k; hand[1] += (p[1] - hand[1]) * k; }
  function* toHand(p) { while (Math.hypot(p[0] - hand[0], p[1] - hand[1]) > U * .3) yield* point(p, yield); }
  const wanted = s => s.on && steps.includes(s);

  // ---- the jobs
  function* farming(s) {
    const what = s.what, spot = PLACES[what], fight = what === 'safe' || what === 'greedy'; job = what;
    let t = LONG[what], tried = 0;
    while (t > 0 && wanted(s)) {
      const dt = yield; t -= dt; say(`${NAMES[what]} (${Math.ceil(Math.max(0, t))} s)`);
      if (Math.hypot(me.x - spot.at[0], me.y - spot.at[1]) > .3) { say('Pushed off its spot. Going back.'); held = false; me.z = 0; yield* walk([spot.at]); me.z = spot.z || 0; seen('back'); continue; }
      if (me.eat > 0) { held = false; if ((me.eat -= dt) <= 0) { me.hp = Math.min(100, me.hp + 50); word(me.x, me.y, me.z + 2.2, 'ate, healthy again'); seen('eat'); } continue; }
      if (fight && me.hp < (what === 'greedy' ? 62 : 40)) { me.eat = 1.1; say('Hurt. Eating.'); continue; }
      const list = targets().filter(o => ready(o) && !o.known), far = o => { const p = at(o.x, o.y, .5); return Math.hypot(p[0] - hand[0], p[1] - hand[1]); };
      if (!aim || !list.includes(aim)) { aim = list.sort((a, b) => far(a) - far(b))[0] || null; tried = 0; }
      if (!aim) { held = false; continue; }
      yield* point(at(aim.x, aim.y, aim.kind === 'slime' ? .35 : .5), dt); held = far(aim) < U * .55;
      if (!held) continue;
      if (aim.kind === 'fake') { if ((tried += dt) > 2) { aim.known = true; aim = null; seen('skip'); } continue; }
      hit(aim, dt / (aim.kind === 'slime' ? .75 : aim.kind === 'tree' ? 1.5 : 1.15), false);
    }
    held = false; aim = null;
  }
  function* emptying(s) {
    job = 'chests'; let none = 0;
    for (const c of chests) {
      if (!wanted(s)) break;
      say(`Chest ${c.n}`); aim = c; yield* toHand(at(c.x, c.y, .5)); c.open = 1;
      yield* wait(.35);
      if (!c.has) { word(c.x, c.y, 1.4, 'empty'); yield* wait(.35); if (++none === 2) { say('Two empty in a row: that was the last one'); yield* wait(.9); break; } continue; }
      none = 0;
      while (c.has > 0) { held = true; c.has--; mine('potato', 4, false, c.has ? 0 : 1); puff(c.x, c.y, .7, 2, POTATO); yield* wait(.1); }
      held = false; word(c.x, c.y, 1.4, 'emptied'); c.open = .25; seen('chests');
    }
    aim = null;
  }
  function sell() { const n = bag.potato, sum = n * price; if (!n) return dm('Nothing left to sell.'); bag.potato = 0; bag.coins += sum; counts(); word(BAKER[0], BAKER[1], 2.2, `+${sum} coins`); puff(BAKER[0], BAKER[1], 1.4, 18, ['#fab41c', '#ffe37a']); dm(`Sold ${n} potatoes for ${sum.toLocaleString('en')} coins.`); seen('sell'); }
  function* baking(s) {
    say('Reading the prices'); yield* toHand(at(BAKER[0], BAKER[1], .8));
    if (owed) { owed = false; board = 2; yield* wait(.8); sell(); return yield* wait(.8); }
    price = Math.round(rand(24, 92)); board = 3; yield* wait(1.2); seen('baker');
    const least = +$('least').value;
    if (price < least) { word(BAKER[0], BAKER[1], 2.2, `under ${least}, not now`); return yield* wait(1); }
    if (!bag.potato) return yield* wait(.6);
    if (question) question.remove();
    let answer = null; const n = bag.potato, mine = run;
    question = dm(`The baker pays ${price} for a potato. You have ${n}. Sell them all?`, [['Sell', () => { question = null; answer = 'yes'; if (!asking || run !== mine) { owed = true; dm(run ? "OK. I'll go back after this step." : "OK, once I'm running."); } }, true], ['Keep', () => { question = null; answer = 'no'; dm('OK, keeping them.'); }]]);
    let asking = true;
    try { for (let t = 0; t < 7 && !answer; t += yield) { say('Asked you on Discord. Look at the phone.'); board = 1; } } finally { asking = false; }
    if (answer === 'yes') { sell(); yield* wait(.8); }
  }
  function* yourWalk() { say('Your spot. A jump now and then.'); for (let i = 0; i < 3; i++) { me.jump = .5; yield* wait(1); } seen('walk'); }
  const JOBS = { ores: farming, trees: farming, safe: farming, greedy: farming, chests: emptying, baker: baking, mine: yourWalk };
  let current = null;
  function* main(from) {
    let i = from ? Math.max(0, steps.indexOf(from)) : 0;
    for (;;) {
      if (!steps.some(s => s.on)) { stop('Every step is off'); return; }
      const s = steps[i];
      if (s && s.on) {
        current = s; list(); yield* go(s.what); yield* JOBS[s.what](s);
        if (owed) { yield* go('baker'); yield* baking(s); }
        yield* wait(.25);
        const at = steps.indexOf(s); if (at >= 0) i = at; else i--;
      }
      if (++i >= steps.length) { i = 0; rounds++; seen('sequence'); dm(`Round ${rounds} done. So far: ${loot()}.`); yield; }
    }
  }
  function* cutOff() {
    const s = current; say('Disconnected'); $('lost').hidden = false; held = false; aim = null; yield* wait(1.5); $('again').classList.add('down'); yield* wait(.5); $('again').classList.remove('down'); $('lost').hidden = true;
    spawn(); say('Joined again by itself'); seen('reconnect'); dm('Roblox lost the connection. I joined again.'); yield* wait(1); run = main(s);
  }
  function* dead() { const s = current; say('It died, and noticed'); held = false; yield* wait(1); me.hp = 100; spawn(); seen('died'); dm('You died. Going back to where I was.'); yield* wait(.8); run = main(s); }

  // ---- start, stop and the steps
  function start(from) { if (tape) save(); if (me.hp <= 0) me.hp = 100; run = main(from || current); button(); }
  function stop(text) { run = null; held = false; aim = null; job = null; me.moving = false; me.eat = 0; me.z = me.place === 'safe' ? HIGH : 0; $('lost').hidden = true; say(text || 'Stopped. Your turn: tap the rocks, trees and slimes.'); if (me.place !== 'safe' && me.land === 'slimes' && !text) me.place = null; button(); list(); }
  function button() { const b = $('f1'); b.lastElementChild.textContent = run ? 'Stop' : 'Start'; b.setAttribute('aria-pressed', !!run); }
  function toggle() { if (run) { stop(); seen('stop'); } else start(); }
  $('f1').onclick = toggle;
  addEventListener('keydown', e => { if (e.key === 'F1' && onScreen && !document.querySelector('dialog[open]')) { e.preventDefault(); toggle(); } });
  const icon = n => `<span class="material-symbols-rounded" aria-hidden="true">${n}</span>`;
  let listed = '';
  function list() {
    const key = steps.map(s => s.what + s.on).join() + '|' + (run ? steps.indexOf(current) : ''); if (key === listed) return; listed = key;
    const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
    $('todo').innerHTML = steps.map((s, i) => `<li class="${s.on ? '' : 'off'}${run && s === current ? ' now' : ''}"><button type="button" class="name" data-k="go${i}" title="Do this one now">${NAMES[s.what]}</button>` +
      `<button type="button" data-k="up${i}" ${i ? '' : 'disabled'} aria-label="${NAMES[s.what]}: earlier">${icon('arrow_upward')}</button><button type="button" data-k="on${i}" aria-pressed="${s.on}" aria-label="${NAMES[s.what]}: on">${icon(s.on ? 'check_box' : 'check_box_outline_blank')}</button><button type="button" data-k="no${i}" aria-label="Remove ${NAMES[s.what]}">${icon('close')}</button></li>`).join('');
    if (focus) { const b = $('todo').querySelector(`[data-k="${focus}"]`); if (b) b.focus(); }
    $('add').disabled = steps.length >= 8;
  }
  $('todo').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const what = b.dataset.k.slice(0, 2), i = +b.dataset.k.slice(2), s = steps[i];
    if (what === 'go') { s.on = true; current = s; start(s); } else if (what === 'up') steps.splice(i - 1, 2, s, steps[i - 1]); else if (what === 'on') s.on = !s.on; else steps.splice(i, 1);
    list();
  };
  $('add').onchange = e => { if (e.target.value) steps.push({ what: e.target.value, on: true }); e.target.value = ''; list(); };
  $('least').oninput = e => set('leastSays', `${e.target.value} coins`);

  // ---- try to trip it up
  $('sees').onclick = e => { sees = !sees; e.currentTarget.setAttribute('aria-pressed', sees); draw(); };
  $('night').onclick = e => { night = !night; e.currentTarget.setAttribute('aria-pressed', night); document.documentElement.classList.toggle('night', night); document.querySelector('meta[name=theme-color]').content = night ? '#0f1c42' : '#62b8f5'; if (still) { dark = night ? 1 : 0; } setTimeout(() => { ink = token('--md-sys-color-on-surface'); draw(); }, 30); if (run) seen('night'); };
  $('fake').onclick = e => { fake = fake ? null : { kind: 'fake', x: -1.3, y: -1.9, hp: 1, grow: 1 }; if (aim && aim.kind === 'fake') aim = null; e.currentTarget.setAttribute('aria-pressed', !!fake); if (fake) { puff(fake.x, fake.y, .5, 10, STONE); if (run && job !== 'ores') { const s = steps.find(s => s.what === 'ores' && s.on); if (s) { current = s; run = main(s); } } } draw(); };
  $('shove').onclick = () => { if (!run) return say('Press Start first.'); if (me.z > 1 || me.eat > 0) me.z = 0; const L = LANDS[me.land]; me.x = Math.max(L.x - L.r + .3, Math.min(L.x + L.r - .3, me.x + pick([-1, 1]) * rand(1.4, 2.2))); me.y = Math.max(L.y - L.r + .3, Math.min(L.y + L.r - .3, me.y + pick([-1, 1]) * rand(.6, 1.6))); word(me.x, me.y, 2, 'hey!'); puff(me.x, me.y, .3, 8, ['#fff']); if (!job) seen('back'); };
  $('cut').onclick = () => { if (!run) return say('Press Start first.'); run = cutOff(); };
  $('zap').onclick = () => { if (!run) return say('Press Start first.'); bolt = .35; me.hp = 0; };
  $('sayStatus').onclick = () => dm(`${run ? $('status').textContent : 'Stopped'}. ${loot()}.`);
  $('sayStart').onclick = () => { if (!run) start(); dm('Started.'); };
  $('sayStop').onclick = () => { if (run) stop(); dm('Stopped.'); };

  // ---- record a walk: you tap, it walks and remembers
  function save() {
    const points = tape; tape = null; $('tape').lastElementChild.textContent = 'Record a walk'; $('tape').setAttribute('aria-pressed', false); run = null;
    if (!points || !points.length) return say('Nothing recorded.');
    PLACES.mine = { land: 'home', via: points.slice(0, -1), at: points[points.length - 1] };
    let s = steps.find(s => s.what === 'mine'); if (!s) { s = { what: 'mine', on: true }; if (steps.length >= 8) steps.pop(); steps.push(s); }
    s.on = true; spawn(); current = s; run = main(s); button(); list();
  }
  function* follow() { let i = 0; for (;;) { if (tape && i < tape.length) yield* walk([tape[i++]]); else yield; } }
  $('tape').onclick = () => {
    if (tape) return save();
    spawn(); tape = []; job = null; current = null; run = follow(); button(); list(); $('tape').lastElementChild.textContent = 'Save the walk'; $('tape').setAttribute('aria-pressed', true); say('Recording. Tap the grass on your island, then save.');
  };

  // ---- your own hands
  const spotOf = e => { const r = farm.getBoundingClientRect(), k = farm.width / r.width; return [(e.clientX - r.left) * k - (wide ? (farm.width - WIDE * U) / 2 + LEFT * U : -camera), (e.clientY - r.top) * k - (farm.height - TALL * U) / 2 - TOP * U]; };
  farm.addEventListener('pointerdown', e => {
    const [x, y] = spotOf(e);
    if (tape) { const a = x / U, b = y / U * 2, p = [(a + b) / 2, (b - a) / 2]; if (land('home', ...p) && tape.length < 12) tape.push(p); return; }
    const far = o => { const p = at(o.x, o.y, o.kind === 'tree' ? 1.2 : .45); return Math.hypot(p[0] - x, p[1] - y); };
    const o = [...ores, ...trees, ...slimes, ...(fake ? [fake] : [])].filter(ready).concat(chests).sort((a, b) => far(a) - far(b))[0];
    if (o && far(o) < U * 1.5) { if (o.kind === 'chest') { o.open = .6; if (o.has) { mine('potato', o.has * 4, true); o.has = 0; puff(o.x, o.y, .7, 8, POTATO); } else word(o.x, o.y, 1.4, 'empty'); } else hit(o, .34, true); }
    else { const p = at(BAKER[0], BAKER[1], 1); if (Math.hypot(p[0] - x, p[1] - y) < U * 2) { price = price || 50; board = 2; word(BAKER[0], BAKER[1], 2.4, 'Fresh bread!'); } }
    if (still && !run) { [...ores, ...trees].forEach(o => { if (o.hp <= 0) Object.assign(o, { hp: 1, grow: 1 }); }); draw(); }
  });
  farm.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); const o = ores.filter(s => ready(s) && s !== aim).sort((a, b) => a.hp - b.hp)[0]; if (o) hit(o, .34, true); if (still && !run) draw(); });

  // ---- time goes by
  function world(dt) {
    clock += dt; bolt -= dt; board -= dt; me.jump = Math.max(0, (me.jump || 0) - dt); dark += ((night ? 1 : 0) - dark) * Math.min(1, dt * 4); if (dark < .01 && !night) dark = 0;
    for (const o of [...ores, ...trees]) { if (o.hp <= 0) { if ((o.back -= dt) <= 0) { o.hp = 1; o.grow = .15; if (o.kind === 'ore') o.rare = Math.random() < .14; } } else if (o.grow < 1) o.grow = Math.min(1, o.grow + dt * (o.kind === 'tree' ? .22 : 2)); }
    chests.forEach(c => { c.open = Math.max(0, c.open - (aim === c ? 0 : dt * 1.6)); });
    if ((beltClock += dt) > 1.7) { beltClock = 0; if (belt.length < 6) belt.push({ x: .7 }); }
    for (const b of belt) { b.x -= dt * 1.1; }
    for (let i = belt.length; i--;) { const c = [...chests].find(c => c.has < 8); if (c && belt[i].x <= c.x) { c.has++; belt.splice(i, 1); } else if (belt[i].x < -4.6) belt.splice(i, 1); }
    if (me.land === 'slimes') {
      const most = me.place === 'greedy' ? 5 : 4; world.t = (world.t || 0) - dt;
      if (slimes.length < most && world.t <= 0) { world.t = me.place === 'greedy' ? .7 : 1.1; const a = rand(0, 6.28); slimes.push({ kind: 'slime', x: ISLE.x + Math.cos(a) * 3.4, y: ISLE.y + Math.sin(a) * 3.4, hp: 1, grow: .1, colour: pick(['green', 'green', 'blue', 'pink']), air: 0, rest: rand(.1, .6), bite: .4 }); }
      const goal = me.place === 'safe' ? [BRANCH[0] + .2, BRANCH[1] + .9] : [me.x, me.y];
      slimes.forEach((s, i) => {
        s.grow = Math.min(1, s.grow + dt * 3);
        const dx = goal[0] + Math.cos(i * 2.4) * .8 - s.x, dy = goal[1] + Math.sin(i * 2.4) * .8 - s.y, d = Math.hypot(dx, dy);
        if (s.air > 0) { s.air -= dt; if (d > .1) { s.x += dx / d * dt * 2.6; s.y += dy / d * dt * 2.6; } } else if ((s.rest -= dt) <= 0) { s.air = .45; s.rest = rand(.15, .5); }
        if (me.z < 1 && d < 1.2 && (s.bite -= dt) <= 0 && me.place === 'greedy' && !(me.eat > 0)) { s.bite = 1.6; me.hp -= 9; word(me.x, me.y, 2.2, '-9'); }
      });
    } else if (slimes.length) slimes.length = 0;
    if (me.hp < 100 && me.land !== 'slimes' && me.hp > 0) me.hp = Math.min(100, me.hp + dt * 12);
    if (me.hp <= 0 && run && !me.gone) { me.gone = true; puff(me.x, me.y, .8, 20, ['#ff5a4a', '#ffd24a', '#2b3f66']); me.y += .001; run = dead(); } else if (me.hp > 0) me.gone = false;
    if (run) { const r = run, end = r.next(dt); if (end.done && run === r) run = null; }
    for (const b of bits) { b.t -= dt; b.vy += U * 26 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    for (const w of words) { w.t -= dt; w.y -= U * dt; }
    for (const l of [bits, words]) for (let i = l.length; i--;) if (l[i].t <= 0) l.splice(i, 1);
    if (!wide) { const goal = Math.max(-LEFT * U, Math.min((WIDE - LEFT) * U - farm.width, at(me.x, me.y)[0] * (me.land === 'home' ? .3 : 1) - farm.width / 2)); camera += (goal - camera) * Math.min(1, dt * 3.5); }
  }
  let onScreen = false, last = 0;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(farm);
  new ResizeObserver(() => { const old = U; size(); if (old !== U) { hand = at(me.x, me.y, 1.5); if (!wide) camera = at(me.x, me.y)[0] * .3 - farm.width / 2; draw(); } }).observe(farm);
  counts(); list(); button();
  if (!still) { current = steps[0]; run = main(steps[0]); button(); } else say('Press Start, or tap a rock.');
  requestAnimationFrame(function tick(t) {
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    if (onScreen && (!still || run || bits.length || words.length)) { world(dt); draw(); }
    requestAnimationFrame(tick);
  });
})();
