/* oneDraw — what epic AI (one's assistant panel) reads from the board and how it draws on it. */
(() => {
'use strict';

const COLORS = {   // name -> [line, fill, sticky]
  blue:['#1971c2', '#a5d8ff', '#81d4fa'], green:['#2f9e44', '#b2f2bb', '#c5e1a5'], yellow:['#f59f00', '#ffec99', '#fff59d'],
  orange:['#f76707', '#ffd8a8', '#ffcc80'], red:['#e03131', '#ffc9c9', '#f8bbd0'], purple:['#6741d9', '#d0bfff', '#ce93d8'], grey:['#868e96', '#dee2e6', '#dee2e6'],
};
const CELL_W = 300, CELL_H = 190;

const SYSTEM = 'You are epic AI inside oneDraw, a whiteboard in the one office suite. The board\'s open page is given to you as JSON. Answer questions about it in plain words. ' +
  'To draw on it, write one block: <<board>>{"replace":false,"nodes":[{"id":"a","type":"box","text":"short label","col":0,"row":0,"color":"blue"}],"links":[{"from":"a","to":"b","label":""}]}<</board>>. ' +
  'type is box, ellipse (start and end of a flowchart), diamond (a decision), sticky (a note) or title (a heading with no frame). col and row place each thing on a grid (col to the right, row downwards), one thing per cell; ' +
  'a flowchart goes downwards in one column with branches in the columns beside it, a brainstorm is stickies in a grid of 3 or 4 columns, a plan is one column per stage with a title on top. Keep labels short (a few words). ' +
  'links draw an arrow between two ids. color is blue, green, yellow, orange, red, purple or grey. New drawings are added below what is already there. ' +
  'Set "replace" to true only when asked to redo or tidy the board, and then include everything worth keeping (pen strokes and pictures are always kept). Do not put anything but the JSON inside the block. After it add one short sentence.';

const parse = t => {
  t = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = t.indexOf('{'), z = t.lastIndexOf('}'); if (a < 0 || z < a) throw new Error('The drawing was not valid JSON.');
  return JSON.parse(t.slice(a, z + 1));
};
const textOf = e => (e.text || '').toString().slice(0, 200);

function context() {
  const els = D.page().els, items = [];
  let strokes = 0, pictures = 0;
  els.forEach(e => {
    if (e.t === 'pen') strokes++;
    else if (e.t === 'img') pictures++;
    else if (e.t === 'line') return;
    else if (items.length < 120) items.push({ type:e.t === 'rect' ? 'box' : e.t, text:textOf(e), x:Math.round(e.x), y:Math.round(e.y) });
  });
  return { kind:'board', text:JSON.stringify({ title:D.doc.title, items, arrows:els.filter(e => e.t === 'line').length, penStrokes:strokes, pictures }) };
}

// where the line from the middle of `a` towards (tx,ty) leaves its box
const edge = (a, tx, ty) => {
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const k = Math.min(Math.abs(dx) > 0 ? (a.w / 2) / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? (a.h / 2) / Math.abs(dy) : Infinity);
  return [cx + dx * k, cy + dy * k];
};

window.OXAI = {
  app:'draw', kinds:['board'], lastError:'',
  context, system:() => SYSTEM,
  apply(blk) {
    const X = window.OXAI; X.lastError = '';
    try {
      const j = parse(blk.text), nodes = (Array.isArray(j.nodes) ? j.nodes : []).slice(0, 80);
      if (!nodes.length) throw new Error('There was nothing to draw.');
      const page = D.page(), before = D.snapshot(page);
      const kept = j.replace ? page.els.filter(e => e.t === 'pen' || e.t === 'img') : page.els.slice();
      // below everything that stays, lined up with its left side
      let left = 0, top = 0;
      const area = kept.length ? B.union(kept) : null;   // counts pen strokes and arrows too
      if (area) { left = area.x; top = area.y + area.h + 90; }
      const minCol = Math.min(...nodes.map(n => +n.col || 0)), minRow = Math.min(...nodes.map(n => +n.row || 0));
      const taken = new Set(), made = new Map(), els = [];
      nodes.forEach((n, i) => {
        let col = Math.round((+n.col || 0) - minCol), row = Math.round((+n.row || 0) - minRow);
        while (taken.has(col + ',' + row)) col++;
        taken.add(col + ',' + row);
        const x = left + col * CELL_W, y = top + row * CELL_H, c = COLORS[String(n.color || 'blue').toLowerCase()] || COLORS.blue;
        const text = String(n.text || '').slice(0, 300), type = String(n.type || 'box').toLowerCase();
        let el, frame;
        if (type === 'sticky') { el = D.sticky(x + 20, y, text, c[2], 220, 150); frame = el; }
        else if (type === 'title' || type === 'text') { el = D.label(x + 20, y + 50, text, 34, c[0], 'sans'); frame = { x:x + 20, y:y + 40, w:220, h:60 }; }
        else {
          const h = type === 'diamond' ? 140 : type === 'ellipse' ? 90 : 100;
          el = D.box(type === 'ellipse' || type === 'diamond' ? type : 'rect', x + 10, y + (140 - h) / 2, 240, h, { c:c[0], f:c[1], sw:2, text, size:22, font:'sans' });
          frame = el;
        }
        els.push(el); made.set(String(n.id != null ? n.id : i), frame);
      });
      (Array.isArray(j.links) ? j.links : []).slice(0, 120).forEach(l => {
        const a = made.get(String(l.from)), b = made.get(String(l.to)); if (!a || !b || a === b) return;
        const [x1, y1] = edge(a, b.x + b.w / 2, b.y + b.h / 2), [x2, y2] = edge(b, a.x + a.w / 2, a.y + a.h / 2);
        els.push(D.arrow(x1, y1, x2, y2));
        if (l.label) els.push(D.label((x1 + x2) / 2 + 8, (y1 + y2) / 2 - 22, String(l.label).slice(0, 40), 20, 'auto', 'sans'));
      });
      D.pushUndo(before, page);
      page.els = kept.concat(els);
      B.sel = []; B.fit(); B.draw(); D.dirty();
      const undo = () => { if (D.page() !== page) return; D.undo(); B.sel = []; B.draw(); D.dirty(); };
      undo.note = 'Drew it on the board.';
      return undo;
    } catch (err) { X.lastError = (err && err.message) || 'That could not be drawn.'; return null; }
  },
};
})();
