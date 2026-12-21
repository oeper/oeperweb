// Prepares ONE app for a build:  node tools/prepare-app.mjs <suite|word|sheet|slide|idea|site|draw|pdf|lang>
//  - web/index.html <- one-src/dist/<file>.html (build those first: cd ../../one-src && python bundle.py)
//  - src-tauri/tauri.app.conf.json (git-ignored) = the per-app overrides (name, binary, identifier, file types); pass it to tauri with --config
//  - src-tauri/icons/* regenerated from the app's icon with `tauri icon` (git-ignored)
import { existsSync, mkdirSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { APPS, ids } from './apps.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..');
const id = process.argv[2] || process.env.ONE_APP || 'suite';
const a = APPS[id];
if (!a) { console.error('Unknown app "' + id + '". Use one of: ' + ids.join(', ')); process.exit(1); }

// A desktop app has to look right with no internet: the icon font and the page fonts the editor loads from Google Fonts are downloaded here (at build time)
// and written into the page as data: URLs (Latin only for the text fonts). The whole suite page keeps loading them from the net (its editors live in srcdoc frames).
async function inlineGoogleFonts(page) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
  const links = [...page.matchAll(/<link\b[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2[^"]*)"[^>]*>/g)];
  for (const m of links) {
    try {
      const css = await (await fetch(m[1].replace(/&amp;/g, '&'), { headers: { 'user-agent': UA } })).text();
      if (!css.includes('@font-face')) throw new Error('no font-face in the answer');
      const blocks = [...css.matchAll(/(?:\/\*\s*([\w-]+)\s*\*\/\s*)?(@font-face\s*\{[^}]*\})/g)]
        .filter(b => !b[1] || b[1] === 'latin' || b[1] === 'latin-ext' || b[1].startsWith('['));   // no label (the icon font) or a Latin subset
      const parts = [];
      for (const b of blocks) {
        let face = b[2];
        for (const u of new Set([...face.matchAll(/url\((https:[^)]+)\)/g)].map(x => x[1]))) {
          const bytes = Buffer.from(await (await fetch(u)).arrayBuffer());
          face = face.split(u).join('data:font/woff2;base64,' + bytes.toString('base64'));
        }
        parts.push(face);
      }
      page = page.replace(m[0], () => '<style>' + parts.join('\n') + '</style>');
    } catch (e) { console.warn('  fonts: kept the online link (' + (e && e.message) + ')'); }
  }
  return page;
}

const src = resolve(root, '../../one-src/dist/' + a.file + '.html');
if (!existsSync(src)) { console.error('Missing ' + src + '\nRun "python bundle.py" in one-src first.'); process.exit(1); }
mkdirSync(resolve(root, 'web'), { recursive: true });
let html = readFileSync(src, 'utf8');
if (id !== 'suite') html = await inlineGoogleFonts(html);
writeFileSync(resolve(root, 'web/index.html'), html);
console.log(id + ': web/index.html <- ' + a.file + '.html (' + Math.round(statSync(resolve(root, 'web/index.html')).size / 1024) + ' KB)');

const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', csv: 'text/csv', md: 'text/markdown', pdf: 'application/pdf',
};
const conf = {
  productName: a.name,
  mainBinaryName: a.bin,
  identifier: a.id,
  app: { windows: [], security: { csp: null } },
  bundle: {
    shortDescription: a.about,
    fileAssociations: a.exts.map(([ext, name]) => ({ ext: [ext], name, description: name, role: 'Editor', mimeType: MIME[ext] || 'application/x-' + ext })),
  },
};
writeFileSync(resolve(root, 'src-tauri/tauri.app.conf.json'), JSON.stringify(conf, null, 2));
console.log('src-tauri/tauri.app.conf.json written for ' + a.name + ' (' + a.id + ')');

const icon = id === 'suite' ? resolve(root, '../../one/icons/icon-512.png') : resolve(root, 'icons-src/' + id + '.png');
const r = spawnSync('npx', ['tauri', 'icon', icon], { cwd: root, stdio: 'inherit', shell: true });
if (r.status !== 0) process.exit(r.status || 1);
