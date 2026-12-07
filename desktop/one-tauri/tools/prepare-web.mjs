// Copies the built, self-contained suite (one-src/dist/one.html) to web/index.html, which is what the app embeds.
// Build the suite first:  cd ../../one-src && python bundle.py
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../../../one-src/dist/one.html');
const dst = resolve(here, '../web/index.html');
if (!existsSync(src)) { console.error('Missing ' + src + '\nRun "python bundle.py" in one-src first.'); process.exit(1); }
mkdirSync(dirname(dst), { recursive: true });
copyFileSync(src, dst);
console.log('web/index.html <- one.html (' + Math.round(statSync(dst).size / 1024) + ' KB)');
