# one suite app (Windows, macOS, Linux, Android)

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
npx tauri build --bundles nsis          # Windows -> src-tauri/target/release/bundle/nsis/oeper one_1.0.0_x64-setup.exe
npx tauri build --debug --no-bundle     # quick debug exe: src-tauri/target/debug/one-suite.exe
```

`npm run web` copies `one.html` to `web/index.html` (git-ignored; every build script runs it). Icons come from `one/icons/icon-512.png` (`npm run icons`).
CI (`build-one-app.yml`, Run workflow) builds Windows nsis, macOS universal dmg (ad-hoc signed, not notarized: "Open Anyway"), Linux deb + AppImage and an Android
debug-signed APK as workflow artifacts only. Nothing is published.

## Tested (Windows, debug build, 2026-12-07, WebView2 over CDP: `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9335`)

- Page loads from `http://tauri.localhost`, bridge installed, `window.claude` present, no errors.
- oneWord opens a new doc; `ONE.download('x.txt', ...)` from inside the editor iframe opens the real Save dialog and writes the bytes.
- A `.md` file given on the command line (cold start) and to a second launch (single instance) opens as a oneWord document.
