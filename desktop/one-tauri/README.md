# one apps (Windows, macOS, Linux, Android)

Each editor as its own app, like Word / Excel / PowerPoint: **oneWord, oneSheet, oneSlide, oneIdea, oneSite, oneDraw, onePDF, oneLang** (and the whole suite as `suite`).
One codebase; `node tools/prepare-app.mjs <id>` picks which page is embedded and writes the per-app name, binary, identifier, file types and icon
(`tools/apps.mjs` is the table; add one entry for another editor, e.g. oneBand or oneQR). `src-tauri/tauri.app.conf.json` and `src-tauri/icons/` are generated (git-ignored);
pass the config to tauri with `--config src-tauri/tauri.app.conf.json`. For a single editor the build also bakes the Google Fonts it uses (icon font + Latin text fonts) into the page
as data: URLs, so it looks right offline. `icons-src/<id>.png` come from `npm run icons-src` (a rounded square in the app's colour with its letter/glyph).
Opening a file with a single-editor app hands it to that editor's own Open input (bridge.js), one at a time.

Below, "the suite" text describes the original whole-suite app; everything applies per app.

The whole one suite (oneWord, oneSheet, oneSlide, oneIdea, oneDraw, oneSite, oneLang, onePDF and the home page) as an installable app,
one codebase on [Tauri 2](https://tauri.app). The UI is NOT copied here: it is `one-src/dist/one.html`, the self-contained page that
`one-src/bundle.py` builds, embedded in the program, so the app starts instantly and the editors work offline.

## What it adds over the web page

- Real saves: the suite's `ONE.download` looks for `window.claude.use('downloads')`; `src/bridge.js` provides it and `save_file` (lib.rs)
  opens the system "Save as" dialog (desktop) or writes to the Downloads folder (Android).
- Opening files with the app: double click / "Open with" for `.oneword .onesheet .oneslide .oneidea .onesite .onedraw` (file associations in
  `tauri.conf.json`), a second launch hands its file to the running window (single instance), macOS Dock drops arrive as `RunEvent::Opened`.
  The page takes them through `take_opened` / `read_opened` (only paths the app was asked to open can be read) and the suite's own `ONE_SHELL_API.importFiles`,
  so Word/Excel/PowerPoint/Markdown/CSV/PDF files open too when started from "Open with".
- Links to other sites open in the default browser, never inside the app.
- Window size/position remembered (desktop). File drops reach the page (the suite has its own drag-and-drop import).

## Not in this version (be honest about it)

- No oeper.dev account / cloud saving: `one.html` is the standalone page. Documents live in the app's own storage on that device
  (like the site without signing in). Sign-in + cloud sync + epic AI inside the app is the next step (needs the browser hand-off like epic AI desktop).
- Some import/export libraries (jszip, SheetJS, pdf.js) and the Google fonts load from CDNs on first use, so docx/xlsx/pdf import and web fonts need internet
  until they are vendored into the page.
- Android: scaffolded and built only in CI (`.github/workflows/build-one-app.yml`), never run on a phone. Saves go to the app's Downloads folder; opening files
  from other apps (intent filters) is not wired.
- macOS and Linux have never been run; the Windows build was tested on this PC (below).

## Build

Needs Rust (stable) and Node. Build the suite page first, then the app:

```
cd ../../one-src && python bundle.py
cd ../desktop/one-tauri && npm i
node tools/prepare-app.mjs word         # or sheet slide idea site draw pdf lang suite
npx tauri build --bundles nsis --config src-tauri/tauri.app.conf.json      # Windows -> .../bundle/nsis/oneWord_1.0.0_x64-setup.exe
npx tauri build --debug --no-bundle --config src-tauri/tauri.app.conf.json # quick debug exe: src-tauri/target/debug/oneWord.exe
```

`npm run web` copies `one.html` to `web/index.html` (git-ignored; every build script runs it). Icons come from `one/icons/icon-512.png` (`npm run icons`).
CI (`build-one-app.yml`, Run workflow, input `apps` = `all` or e.g. `word sheet`) builds every app x (Windows nsis, macOS universal dmg (ad-hoc signed, not notarized: "Open Anyway"), Linux deb + AppImage, Android
debug-signed APK) as workflow artifacts. Ticking `publish` also uploads them under version-less names (`oneWord-Windows.exe` ...) to the release `one-apps-latest`; off by default.

## Tested (Windows, debug build, 2026-12-07, WebView2 over CDP: `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9335`)

- Page loads from `http://tauri.localhost`, bridge installed, `window.claude` present, no errors.
- oneWord opens a new doc; `ONE.download('x.txt', ...)` from inside the editor iframe opens the real Save dialog and writes the bytes.
- A `.md` file given on the command line (cold start) and to a second launch (single instance) opens as a oneWord document.

## Tested (single-editor, Windows, 2026-12-21)

- oneWord debug + NSIS build (2.4 MB installer): window titled "oneWord", `appId` word, bridge + `window.claude` present, icon font and Google Sans loaded from the embedded data: fonts,
  a `.md` file passed on the command line opened as a document through the new standalone fallback.
- NOT run: the other seven apps, any macOS/Linux/Android build (the workflow is untested on real runners), installers, file associations by double-click, cloud sign-in (none in the apps).
