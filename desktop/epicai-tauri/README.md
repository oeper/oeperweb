# epic AI for Windows (Tauri)

The epic AI desktop app rebuilt on [Tauri 2](https://tauri.app) (Rust + the WebView2 that ships with Windows) instead of Electron.
Same UI, same features, about **1.8 MB** to download (the Electron installer is ~80 MB) and a fraction of the memory.

The UI is NOT copied here: it is `../epicai/app`, shared with the Electron build. `src-tauri/src/bridge.js` gives that UI the same
`window.epicDesktop` / `window.epicQuick` API the Electron preloads exposed, so the files run unchanged in both.

## How it works

- `lib.rs` serves `../epicai/app` (compiled into the program) to the window as `https://oeper.dev/__epic/*` through WebView2's
  `WebResourceRequested` hook, so the UI runs with oeper.dev's origin (the worker, the upload server and Firebase accept it); every other
  request goes to the network untouched. Same trick as Electron's `protocol.handle('https')`.
- Native commands (`invoke_handler`): `sign_in` (opens `app-auth.html?mode=desktop` in the browser, waits for `epicai://desktop-auth`),
  `capture` (screenshot of the display under the cursor, xcap, 1600 px JPEG), `quick_submit`/`quick_close`, `get_login`/`set_login`
  (autostart, `--hidden`), `set_theme`, `chrome_colors` (Windows 11 title bar colour), `open_link`, `notify`, `info`, `focus_main`, `ui_ready`.
- `capabilities/default.json` lets only `https://oeper.dev/*` call them (IPC only sees the origin; the navigation guard keeps every other
  page out of the window and `bridge.js` only runs on `/__epic/` pages). Mic, notifications and clipboard are allowed for those pages only.
- Quick entry: Ctrl+Shift+Space (if another program owns it the app starts without it). The box is created off the event loop
  (building a WebView2 window inside the shortcut handler deadlocks) and closes on a real blur only (WebView2 reports a blur while it
  moves focus into its own child window).
- Closing the window hides it (tray icon and shortcut bring it back); Quit is in the tray menu. Window size/position is remembered.
- `epicai://` is registered by the installer (and by release builds at start); debug builds leave the installed app's link alone.

## Build

Needs Rust (stable, MSVC) and Node.

```
npm i
npx tauri build            # -> src-tauri/target/release/bundle/nsis/epic AI_<version>_x64-setup.exe
```

`cargo build` in `src-tauri` also works (the `custom-protocol` feature is on by default, so the UI is embedded). To inspect the
running app: set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334` and open `http://127.0.0.1:9334/json`.
Icons come from `../epicai/assets/icon.png` (`npm run icons`, then delete the android/ios/Square*/icns outputs).

Built + published by `.github/workflows/build-epicai-desktop.yml` (Windows job; launched on the runner with `EPICAI_SMOKE=1` before publishing). The installer removes an old Electron install first (`src-tauri/windows/hooks.nsh`). macOS stays on Electron: WKWebView cannot answer https:// requests, so the oeper.dev-origin trick only works on WebView2. Not done: code signing, auto-update (the UI shows a "new version is out" banner from `/download/epic-ai-desktop.json`).
