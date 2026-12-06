# epic AI for Windows and macOS (Tauri)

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
Icons: see "Icons" below.

## macOS (since 1.2.2)

Same program, built universal (`npx tauri build --target universal-apple-darwin --bundles app,dmg`, CI only: it needs a Mac). WKWebView
cannot answer https:// requests, so on macOS the window loads the REAL `https://oeper.dev/__epic/*`, which `cf-auth-proxy` serves from
`desktop/epicai/app` on GitHub Pages (`no-cache`): the Mac app needs the internet to start, and a push to `desktop/epicai/app` reaches it
at once (Windows only gets UI changes with a new build). Mac-only bits in `lib.rs`: overlay title bar with the traffic lights over the
sidebar (bridge.js turns `.side-top`/`#top` into drag strips via `drag_window`/`toggle_zoom`), quick entry on every Space
(`macos-private-api` for the transparent box), template menu-bar icon (`icons/tray-template.png`), Dock click -> `RunEvent::Reopen`,
Screen Recording check (`CGPreflightScreenCaptureAccess`, "permission" error -> `screen_settings` opens System Settings), cursor in points
for xcap, `Info.plist` adds the microphone text. Ad-hoc signed (`signingIdentity "-"`), not notarized: people use Privacy & Security ›
Open Anyway once per version (the owner is fine with that). Never run on a real Mac yet: only the CI launch check.

## Claude-app style workspace (1.2.3)

Side panel with tabs like the Claude app (`app/layout.js`: toolbar Tasks / Terminal / Changes / Browser / Files + More; drag the left
edge to resize, double-click resets, maximize, close; state in localStorage `epic-panes`), sidebar Search (Ctrl+K) / Projects / Plugins /
Artifacts, pinned chats, chats grouped by project. Native parts (`src/native.rs`, `src/browser.rs`, exposed by `bridge.js` as
`epicDesktop.fs/run/term/mcp/browser`; native pushes go through `window.__epicNative.*`):
- **Projects** = a folder (native picker, remembered in `roots.json`; every fs call is checked against the granted folders) + instructions +
  permission mode (ask / edits / all). The model gets client tools (`app/agent.js`: list/read/write/edit/search/find files, run_command,
  browser_*, update_tasks, use_skill, MCP tools); the worker hands calls back (`clientCalls` SSE) and the app re-posts results. Edits and
  commands show approval cards (Allow / Always / Deny). Changes pane = per-chat diffs + undo (`app/desk.js` `changes`).
- **Terminal** = `portable-pty` shells + xterm.js 5.5 (jsDelivr, SRI). **Browser** = a child webview laid over the pane (Tauri `unstable`
  `add_child`, no IPC); `src/page.js` is injected to read/click/type for the model. It hides whenever a menu/dialog is open.
- **Plugins** = Claude's format (`app/plugins.js`): marketplaces (`.claude-plugin/marketplace.json`, default anthropics/claude-plugins-official),
  install from GitHub into app data `plugins/`, commands (`$ARGUMENTS`, ``!`cmd` ``), skills (`use_skill`), stdio MCP servers (`.mcp.json`).
  Not run: hooks, LSP, remote HTTP MCP servers.
- **PC troubleshooting** (after 1.2.3): `pc_check(topic)` (overview / memory / cpu / disk / startup / events / network / system / all)
  runs a FIXED read-only script built into `native.rs` (`PC_CHECK_WIN` via `-EncodedCommand`, `PC_CHECK_MAC`; the model only picks a
  whitelisted topic), so it needs no approval. Memory explains standby cache, hardware-reserved RAM (iGPU UMA note), RAM speed vs the part
  number's rating (XMP off), apps grouped by name. `run_command` with cwd "" runs in the home folder (still asks first), so chats without a
  project can apply fixes. PowerShell gotcha: a helper function named `H` is shadowed by the built-in alias (Get-History); `"$x:"` is a
  parse error (use `${x}`).
- **Gotcha:** once the browser view is added, Tauri no longer treats "main" as a webview-window: `get_webview_window("main")` is None.
  Use `main_window()` (plain `Window`) for show/hide/focus and `main_view()` (`Webview`) for eval. This silently broke terminal/MCP output.
- Without the native APIs (e.g. the Mac 1.2.2 shell, which loads this UI live) `desk.native` is false and all of it stays hidden.

Tested on Windows (isolated identifier `dev.oeper.epicai.uitest` over CDP, against a local worker): agent edited + ran a file with approvals,
undo, terminal, browser pane + browser tools, plugins commit-commands / frontend-design / playwright (MCP call through the model), search,
artifacts, project page. Not run on a Mac.

## Icons

`python tools/make-icons.py` (Pillow) draws them from `../epicai/assets/icon.png`: Windows = rounded square (radius 20%, 2% clear edge),
macOS = `icon.icns` on Apple's grid (824 px body on 1024, radius 185, soft shadow).

Built + published by `.github/workflows/build-epicai-desktop.yml` (launched on each runner with `EPICAI_SMOKE=1` before publishing). The installer removes an old Electron install first (`src-tauri/windows/hooks.nsh`). Not done: code signing, auto-update (the UI shows a "new version is out" banner from `/download/epic-ai-desktop.json`).
