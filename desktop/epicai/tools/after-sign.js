// macOS: electron-builder's ad-hoc signing ("identity": "-") left a signature that `codesign --verify --strict` rejects
// ("code has no resources but signature indicates they must be present"), which is what makes macOS call a downloaded app "damaged".
// Signing is switched off in package.json ("identity": null) and the whole bundle is signed ad hoc here instead, before the dmg/zip are made.
// Apple silicon refuses to run unsigned code, so this step is required there.
const { execFileSync } = require('child_process');
const path = require('path');
module.exports = async function (context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, context.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
};
