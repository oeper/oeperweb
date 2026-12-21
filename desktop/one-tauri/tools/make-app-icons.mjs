// Draws icons-src/<app>.png (1024 px, rounded square in the app's colour with a white letter or glyph) for every single-editor app.
// Run once (the PNGs are committed):  node tools/make-app-icons.mjs      (needs @resvg/resvg-js and the Segoe UI Bold font on this PC)
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS } from './apps.mjs';
const here = dirname(fileURLToPath(import.meta.url)), out = resolve(here, '../icons-src');
mkdirSync(out, { recursive: true });
const FONT = 'C:/Windows/Fonts/segoeuib.ttf';
const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
for (const [id, a] of Object.entries(APPS)) {
  if (!a.color) continue;
  let mark;
  if (a.letter) mark = `<text x="512" y="700" font-family="Segoe UI" font-weight="700" font-size="560" fill="#fff" text-anchor="middle">${a.letter}</text>`;
  else {
    const d = readFileSync(resolve(out, a.glyph + '.svg'), 'utf8').match(/<path d="([^"]+)"/)[1];
    mark = `<g transform="translate(262 762) scale(0.5208)"><path d="${d}" fill="#fff" transform="translate(0 0) scale(1)"/></g>`;   // 960-unit glyph box -> 500 px, centred
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(a.color, 1.12)}"/><stop offset="1" stop-color="${shade(a.color, 0.86)}"/></linearGradient></defs>`
    + `<rect x="100" y="100" width="824" height="824" rx="185" fill="url(#g)"/>${mark}</svg>`;
  const png = new Resvg(svg, { font: { fontFiles: [FONT], loadSystemFonts: false, defaultFontFamily: 'Segoe UI' } }).render().asPng();
  writeFileSync(resolve(out, id + '.png'), png);
  console.log('icons-src/' + id + '.png');
}
