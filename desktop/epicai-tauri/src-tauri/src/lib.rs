// epic AI for Windows and macOS on Tauri (Rust + the system's own web view: WebView2 / WKWebView) instead of Electron: a few MB
// instead of a bundled Chromium.
//
// The UI is desktop/epicai/app and always runs as https://oeper.dev/__epic/*, so it has oeper.dev's origin (the AI worker, the upload
// server and Firebase already accept that origin). Windows: WebView2 lets us answer those addresses from the files compiled into this
// program, while every other request goes out to the network untouched. macOS: WKWebView can't answer https:// addresses, so the Mac
// app loads the real pages, which oeper.dev serves from the same folder (cf-auth-proxy's /__epic/ route) — it needs the internet to
// start, but it can't chat offline anyway.
//
// Native pieces: sign-in through the system browser (Google refuses embedded browsers) handed back on an epicai:// link, screen capture
// ("look at my screen"), a quick-entry box on Ctrl+Shift+Space, microphone + notification permission for the app's own pages, a tray
// icon, start at login, remembered window size, and the title bar following the app's colours.

use std::sync::{mpsc, Mutex};
use std::time::Duration;

use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_global_shortcut::ShortcutState;
use tauri_plugin_opener::OpenerExt;

mod browser;
mod native;

const SITE: &str = "https://oeper.dev";
const PREFIX: &str = "https://oeper.dev/__epic/";
const HOME: &str = "https://oeper.dev/__epic/index.html";
const QUICK: &str = "https://oeper.dev/__epic/quick.html";
const SHORTCUT: &str = "CommandOrControl+Shift+Space";
#[cfg(target_os = "macos")]
const SHORTCUT_LABEL: &str = "⌘⇧Space";
#[cfg(not(target_os = "macos"))]
const SHORTCUT_LABEL: &str = "Ctrl+Shift+Space";

#[derive(Default)]
struct State {
    /// (state string, where to send the Google ID token) while a browser sign-in is open
    sign_in: Mutex<Option<(String, mpsc::Sender<Result<String, String>>)>>,
    /// the main window's UI has started and listens for quick-entry prompts
    ui_ready: Mutex<bool>,
    queued_quick: Mutex<Option<Value>>,
}

fn is_our_page(u: &Url) -> bool { u.as_str().starts_with(PREFIX) }
fn is_web(u: &Url) -> bool { matches!(u.scheme(), "http" | "https") }

fn open_external(app: &AppHandle, url: &str) {
    if let Ok(u) = Url::parse(url) { if is_web(&u) { let _ = app.opener().open_url(u.as_str(), None::<&str>); } }
}

// ── serving the bundled UI as https://oeper.dev/__epic/* (WebView2 only) ──
#[cfg(windows)]
fn install_webview_hooks(win: &WebviewWindow) {
    let app = win.app_handle().clone();
    let _ = win.with_webview(move |wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::*;
        use webview2_com::{take_pwstr, PermissionRequestedEventHandler, WebResourceRequestedEventHandler};
        use windows::core::{HSTRING, PWSTR};
        use windows::Win32::UI::Shell::SHCreateMemStream;

        let Ok(core) = wv.controller().CoreWebView2() else { return };
        let env = wv.environment();
        let _ = core.AddWebResourceRequestedFilter(&HSTRING::from(format!("{PREFIX}*")), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
        let mut token: i64 = 0;
        let resolver = app.asset_resolver();
        let _ = core.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let req = args.Request()?;
                let mut uri = PWSTR::null();
                req.Uri(&mut uri)?;
                let uri = take_pwstr(uri);
                let Some(rest) = uri.strip_prefix(PREFIX) else { return Ok(()) };
                let path = rest.split(['?', '#']).next().unwrap_or("").to_string();
                let asset = if path.contains("..") { None } else { resolver.get(if path.is_empty() { "index.html".into() } else { path }) };
                let resp = match asset {
                    Some(a) => {
                        let stream = SHCreateMemStream(Some(&a.bytes));
                        let headers = format!("Content-Type: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff", a.mime_type);
                        env.CreateWebResourceResponse(stream.as_ref(), 200, &HSTRING::from("OK"), &HSTRING::from(headers))?
                    }
                    None => env.CreateWebResourceResponse(None, 404, &HSTRING::from("Not Found"), &HSTRING::from("Content-Type: text/plain"))?,
                };
                args.SetResponse(&resp)?;
                Ok(())
            })),
            &mut token,
        );
        // microphone (voice input), notifications and clipboard for the app's own pages; nothing else (camera, location, ...)
        let _ = core.add_PermissionRequested(
            &PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut uri = PWSTR::null();
                args.Uri(&mut uri)?;
                let uri = take_pwstr(uri);
                let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                args.PermissionKind(&mut kind)?;
                let ok = uri.starts_with(PREFIX)
                    && (kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE
                        || kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS
                        || kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ);
                args.SetState(if ok { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
                Ok(())
            })),
            &mut token,
        );
    });
}
#[cfg(not(windows))]
fn install_webview_hooks(_win: &WebviewWindow) {}

/// Windows 11: paint the title bar in the app's own colours (the Electron build drew its own title area instead).
#[cfg(windows)]
fn set_caption_colors(win: &tauri::Window, bg: &str, fg: &str) {
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR};
    fn colorref(hex: &str) -> Option<u32> {
        let h = hex.trim().trim_start_matches('#');
        if h.len() != 6 { return None; }
        let v = u32::from_str_radix(h, 16).ok()?;
        let (r, g, b) = ((v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff);
        Some(r | (g << 8) | (b << 16))
    }
    if let (Ok(hwnd), Some(c), Some(t)) = (win.hwnd(), colorref(bg), colorref(fg)) {
        unsafe {
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, &c as *const u32 as _, 4);
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_TEXT_COLOR, &t as *const u32 as _, 4);
        }
    }
}
#[cfg(not(windows))]
fn set_caption_colors(_win: &tauri::Window, _bg: &str, _fg: &str) {}

// Once the Browser pane adds a second view to the main window, Tauri stops treating "main" as a webview-window and
// get_webview_window("main") returns None. So: the plain window for show/hide/focus, the webview for eval.
fn main_window(app: &AppHandle) -> Option<tauri::Window> { app.get_window("main") }
pub fn main_view(app: &AppHandle) -> Option<tauri::Webview> { app.get_webview("main") }

fn show_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn nav_guard(app: AppHandle) -> impl Fn(&Url) -> bool + Send + 'static {
    move |u: &Url| {
        if is_our_page(u) || u.scheme() == "about" || u.host_str().map_or(false, |h| h.ends_with("localhost")) { return true; }
        if is_web(u) { open_external(&app, u.as_str()); }
        false
    }
}

const BRIDGE: &str = include_str!("bridge.js");

fn create_main(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let guard = nav_guard(app.clone());
    let app2 = app.clone();
    let b = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(Url::parse("about:blank").unwrap()))
        .title("epic AI")
        .inner_size(1100.0, 780.0)
        .min_inner_size(420.0, 520.0)
        .visible(false)
        .initialization_script(BRIDGE)
        .on_navigation(guard)
        .on_new_window(move |url, _| { open_external(&app2, url.as_str()); tauri::webview::NewWindowResponse::Deny });
    // macOS: the page runs up under the title bar with the traffic lights over the sidebar, like the Electron build's hiddenInset
    // (the UI leaves room for them with body.mac, and bridge.js makes the top strips drag the window)
    #[cfg(target_os = "macos")]
    let b = b
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::Position::Logical(tauri::LogicalPosition::new(16.0, 18.0)));
    let win = b.build()?;
    install_webview_hooks(&win);
    let w2 = win.clone();
    win.on_window_event(move |e| {
        // closing hides the window (the tray icon and the shortcut bring it back); Quit really quits
        if let WindowEvent::CloseRequested { api, .. } = e { api.prevent_close(); let _ = w2.hide(); }
    });
    let _ = win.navigate(Url::parse(HOME).unwrap());
    if !std::env::args().any(|a| a == "--hidden") { let _ = win.show(); }
    Ok(win)
}

// ── quick entry: a small prompt box on a global shortcut ──
fn toggle_quick(app: &AppHandle) {
    // the shortcut and tray handlers run on the event loop; building a WebView2 window there waits on that same loop and hangs
    let app = app.clone();
    std::thread::spawn(move || toggle_quick_now(&app));
}

fn toggle_quick_now(app: &AppHandle) {
    if let Some(q) = app.get_webview_window("quick") { let _ = q.close(); return; }
    let (w, h) = (640.0, 132.0);
    let mut b = WebviewWindowBuilder::new(app, "quick", WebviewUrl::External(Url::parse("about:blank").unwrap()))
        .title("epic AI quick entry")
        .inner_size(w, h)
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .shadow(false)
        .visible(false)
        .initialization_script(BRIDGE)
        .on_navigation(|u| is_our_page(u) || u.scheme() == "about" || u.host_str().map_or(false, |h| h.ends_with("localhost")));
    // macOS: over full-screen apps and on every Space, like Spotlight
    #[cfg(target_os = "macos")]
    { b = b.visible_on_all_workspaces(true); }
    // centred on the screen the mouse is on, a fifth of the way down
    if let Ok(p) = app.cursor_position() {
        if let Ok(mons) = app.available_monitors() {
            if let Some(m) = mons.iter().find(|m| {
                let (pos, size) = (m.position(), m.size());
                p.x >= pos.x as f64 && p.x < (pos.x + size.width as i32) as f64 && p.y >= pos.y as f64 && p.y < (pos.y + size.height as i32) as f64
            }) {
                let s = m.scale_factor();
                let (mx, my) = (m.position().x as f64 / s, m.position().y as f64 / s);
                let (mw, mh) = (m.size().width as f64 / s, m.size().height as f64 / s);
                b = b.position(mx + (mw - w) / 2.0, my + mh * 0.2);
            }
        }
    }
    let q = match b.build() { Ok(q) => q, Err(e) => { eprintln!("quick entry window: {e}"); return; } };
    install_webview_hooks(&q);
    let _ = q.navigate(Url::parse(QUICK).unwrap());
    let q2 = q.clone();
    // closes when it really loses focus. WebView2 moving focus into its own child window reports a blur and then a focus again,
    // and a window being created reports "not focused" too, so look again a moment later before closing.
    q.on_window_event(move |e| {
        if let WindowEvent::Focused(false) = e {
            let q3 = q2.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(200));
                if q3.is_visible().unwrap_or(false) && !q3.is_focused().unwrap_or(true) { let _ = q3.close(); }
            });
        }
    });
    let q4 = q.clone();
    std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(250)); let _ = q4.show(); let _ = q4.set_focus(); });
}

/// hands a prompt from the quick-entry box to the main window's UI (bridge.js `__epicNative.quick`)
fn send_quick(app: &AppHandle, payload: &Value) {
    if let Some(w) = main_view(app) { let _ = w.eval(format!("window.__epicNative && window.__epicNative.quick({payload})")); }
}

fn to_main(app: &AppHandle, payload: Value) {
    show_main(app);
    let st = app.state::<State>();
    if *st.ui_ready.lock().unwrap() { send_quick(app, &payload); } else { *st.queued_quick.lock().unwrap() = Some(payload); }
}

// ── "look at my screen": a screenshot of the display the cursor is on ──
#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

/// macOS needs the Screen Recording permission (without it a capture is just the wallpaper). The first ask shows the system prompt;
/// after that the UI sends people to System Settings ("permission" error -> openScreenSettings).
fn screen_allowed() -> bool {
    #[cfg(target_os = "macos")]
    unsafe {
        if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess(); return false; }
    }
    true
}

/// the cursor as xcap wants it: physical pixels on Windows, points (logical) on macOS
fn cursor_point(app: &AppHandle) -> Result<(i32, i32), String> {
    let p = app.cursor_position().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    {
        if let Ok(mons) = app.available_monitors() {
            for m in mons {
                let (pos, size, s) = (m.position(), m.size(), m.scale_factor());
                if p.x >= pos.x as f64 && p.x < (pos.x + size.width as i32) as f64 && p.y >= pos.y as f64 && p.y < (pos.y + size.height as i32) as f64 {
                    return Ok(((p.x / s) as i32, (p.y / s) as i32));
                }
            }
        }
        let s = app.primary_monitor().ok().flatten().map_or(1.0, |m| m.scale_factor());
        return Ok(((p.x / s) as i32, (p.y / s) as i32));
    }
    #[allow(unreachable_code)]
    Ok((p.x as i32, p.y as i32))
}

fn capture_screen(app: &AppHandle, hide_window: bool) -> Value {
    if !screen_allowed() { return json!({ "error": "permission" }); }
    let main = main_window(app);
    let was_shown = main.as_ref().map_or(false, |w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    let hide_ms = if cfg!(target_os = "macos") { 450 } else { 280 };
    if hide_window && was_shown { if let Some(w) = &main { let _ = w.hide(); } std::thread::sleep(Duration::from_millis(hide_ms)); }
    let result = (|| -> Result<String, String> {
        let (x, y) = cursor_point(app)?;
        let mon = xcap::Monitor::from_point(x, y)
            .or_else(|_| xcap::Monitor::all().map_err(|e| e.to_string())?.into_iter().next().ok_or("no screen".to_string()))
            .map_err(|e| e.to_string())?;
        let img = mon.capture_image().map_err(|e| e.to_string())?;
        let (w, h) = (img.width(), img.height());
        let k = (1600.0 / w.max(h) as f64).min(1.0);
        let img = image::DynamicImage::ImageRgba8(img);
        let img = if k < 1.0 { img.resize((w as f64 * k) as u32, (h as f64 * k) as u32, image::imageops::FilterType::Triangle) } else { img };
        let mut out = std::io::Cursor::new(Vec::new());
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82).encode_image(&img.to_rgb8()).map_err(|e| e.to_string())?;
        Ok(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(out.into_inner())))
    })();
    if hide_window && was_shown { show_main(app); }
    match result { Ok(d) => json!({ "dataUrl": d }), Err(e) => json!({ "error": if e.is_empty() { "empty".into() } else { e } }) }
}

// ── sign-in through the system browser ──
fn random_hex(n: usize) -> String {
    let mut b = vec![0u8; n];
    let _ = getrandom::fill(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn handle_deep_link(app: &AppHandle, raw: &str) {
    let Ok(u) = Url::parse(raw) else { return };
    if u.scheme() != "epicai" || u.host_str() != Some("desktop-auth") { return; }
    let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
    let (state, token) = (q.get("state").cloned().unwrap_or_default(), q.get("it").cloned().unwrap_or_default());
    let st = app.state::<State>();
    let mut pending = st.sign_in.lock().unwrap();
    if let Some((want, tx)) = pending.as_ref() {
        if !state.is_empty() && &state == want {
            let _ = tx.send(if token.is_empty() { Err("no sign-in came back".into()) } else { Ok(token) });
            *pending = None;
            drop(pending);
            show_main(app);
        }
    }
}

#[tauri::command]
async fn sign_in(app: AppHandle) -> Result<String, String> {
    let state = random_hex(16);
    let (tx, rx) = mpsc::channel();
    {
        let st = app.state::<State>();
        let mut p = st.sign_in.lock().unwrap();
        if let Some((_, old)) = p.take() { let _ = old.send(Err("another sign-in was started".into())); }
        *p = Some((state.clone(), tx));
    }
    open_external(&app, &format!("{SITE}/app-auth.html?mode=desktop&state={state}"));
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(300)).unwrap_or(Err("sign-in timed out".into())))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
struct CaptureOpts { #[serde(default, rename = "hideWindow")] hide_window: bool }

#[tauri::command]
async fn capture(app: AppHandle, opts: Option<CaptureOpts>) -> Value {
    let hide = opts.map_or(false, |o| o.hide_window);
    tauri::async_runtime::spawn_blocking(move || capture_screen(&app, hide)).await.unwrap_or_else(|e| json!({ "error": e.to_string() }))
}

#[tauri::command]
fn info(app: AppHandle) -> Value { json!({ "version": app.package_info().version.to_string(), "platform": if cfg!(windows) { "win32" } else if cfg!(target_os = "macos") { "darwin" } else { std::env::consts::OS }, "shortcut": SHORTCUT_LABEL, "shell": "tauri" }) }

/// macOS: System Settings › Privacy & Security › Screen Recording
#[tauri::command]
fn screen_settings(app: AppHandle) {
    #[cfg(target_os = "macos")]
    { let _ = app.opener().open_url("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture", None::<&str>); }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/// macOS: the title bar is hidden behind the page, so bridge.js asks for a window drag / zoom from the top strips
#[tauri::command]
fn drag_window(window: tauri::Window) { let _ = window.start_dragging(); }

#[tauri::command]
fn toggle_zoom(window: tauri::Window) {
    if window.is_maximized().unwrap_or(false) { let _ = window.unmaximize(); } else { let _ = window.maximize(); }
}

#[tauri::command]
fn focus_main(app: AppHandle) { show_main(&app); }

#[tauri::command]
fn ui_ready(app: AppHandle) {
    let st = app.state::<State>();
    *st.ui_ready.lock().unwrap() = true;
    let queued = st.queued_quick.lock().unwrap().take();
    if let Some(p) = queued { send_quick(&app, &p); }
    if smoke() {
        // CI: the UI loaded; open the quick-entry box, check it exists, close it, leave
        toggle_quick(&app);
        let a = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(2500));
            let ok = a.get_webview_window("quick").is_some();
            println!("EPICAI_SMOKE {} {}", if ok { "OK" } else { "FAIL" }, if ok { "UI loaded, quick entry opened" } else { "quick entry did not open" });
            a.exit(if ok { 0 } else { 1 });
        });
    }
}

/// EPICAI_SMOKE=1: CI launches the built program on a real Windows runner and expects it to load its UI and open the quick-entry box
fn smoke() -> bool { std::env::var("EPICAI_SMOKE").map_or(false, |v| v == "1") }

#[tauri::command]
fn get_login(app: AppHandle) -> bool { app.autolaunch().is_enabled().unwrap_or(false) }

#[tauri::command]
fn set_login(app: AppHandle, on: bool) { let a = app.autolaunch(); let _ = if on { a.enable() } else { a.disable() }; }

#[tauri::command]
fn set_theme(app: AppHandle, mode: String) {
    let t = match mode.as_str() { "light" => Some(tauri::Theme::Light), "dark" => Some(tauri::Theme::Dark), _ => None };
    for (_, w) in app.windows() { let _ = w.set_theme(t); }
}

#[tauri::command]
fn chrome_colors(app: AppHandle, bg: String, fg: String) { if let Some(w) = main_window(&app) { set_caption_colors(&w, &bg, &fg); } }

#[tauri::command]
fn open_link(app: AppHandle, url: String) { open_external(&app, &url); }

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) {
    use tauri_plugin_notification::NotificationExt;
    let _ = app.notification().builder().title(title.chars().take(120).collect::<String>()).body(body.chars().take(300).collect::<String>()).show();
}

#[tauri::command]
async fn quick_submit(app: AppHandle, text: String, screen: bool) {
    let text: String = text.chars().take(8000).collect();
    if let Some(q) = app.get_webview_window("quick") { let _ = q.close(); }
    let payload = if screen {
        let a = app.clone();
        let shot = tauri::async_runtime::spawn_blocking(move || { std::thread::sleep(Duration::from_millis(150)); capture_screen(&a, false) }).await.unwrap_or(Value::Null);
        json!({ "text": text, "screen": shot.get("dataUrl").cloned().unwrap_or(Value::Null), "screenError": shot.get("error").cloned().unwrap_or(Value::Null) })
    } else {
        json!({ "text": text, "screen": Value::Null, "screenError": Value::Null })
    };
    to_main(&app, payload);
}

#[tauri::command]
fn quick_close(app: AppHandle) { if let Some(q) = app.get_webview_window("quick") { let _ = q.close(); } }

fn make_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open epic AI", true, None::<&str>)?;
    let quick = MenuItem::with_id(app, "quick", format!("Quick entry    {SHORTCUT_LABEL}"), true, None::<&str>)?;
    let login = CheckMenuItem::with_id(app, "login", "Start at login", true, app.autolaunch().is_enabled().unwrap_or(false), None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit epic AI", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quick, &login, &sep, &quit])?;
    let login2 = login.clone();
    // macOS: a black-and-clear template picture the menu bar recolours for light/dark, and a click opens the menu like other menu-bar items
    #[cfg(target_os = "macos")]
    let tray = TrayIconBuilder::with_id("tray")
        .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/tray-template.png"))?)
        .icon_as_template(true)
        .show_menu_on_left_click(true);
    #[cfg(not(target_os = "macos"))]
    let tray = TrayIconBuilder::with_id("tray").icon(app.default_window_icon().cloned().unwrap()).show_menu_on_left_click(false);
    tray
        .tooltip("epic AI")
        .menu(&menu)
        .on_menu_event(move |app, e| match e.id().as_ref() {
            "open" => show_main(app),
            "quick" => toggle_quick(app),
            "login" => { let on = login2.is_checked().unwrap_or(false); let a = app.autolaunch(); let _ = if on { a.enable() } else { a.disable() }; }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if cfg!(target_os = "macos") { return; }
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                let app = tray.app_handle();
                if let Some(w) = main_window(app) {
                    if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) { let _ = w.hide(); } else { show_main(app); }
                }
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(link) = argv.iter().find(|a| a.starts_with("epicai://")) { handle_deep_link(app, link); }
            show_main(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        // size/position/maximized are remembered; visibility is not (closing only hides the window, and --hidden starts in the tray)
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["quick"])
                .with_state_flags(tauri_plugin_window_state::StateFlags::all() - tauri_plugin_window_state::StateFlags::VISIBLE)
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _sc, ev| { if ev.state() == ShortcutState::Pressed { toggle_quick(app); } })
                .build(),
        )
        .manage(State::default())
        .manage(native::Native::default())
        .invoke_handler(tauri::generate_handler![
            sign_in, capture, info, focus_main, ui_ready, get_login, set_login, set_theme, chrome_colors, open_link, notify, quick_submit, quick_close,
            screen_settings, drag_window, toggle_zoom,
            native::pick_folder, native::folders, native::forget_folder, native::fs_list, native::fs_read, native::fs_read_data, native::fs_write,
            native::fs_mkdir, native::fs_remove, native::fs_rename, native::plugin_remove, native::fs_search, native::fs_find, native::run_command, native::pc_check,
            native::term_open, native::term_write, native::term_resize, native::term_close, native::mcp_start, native::mcp_send, native::mcp_stop,
            browser::browser_open, browser::browser_bounds, browser::browser_go, browser::browser_close, browser::browser_act, browser::browser_url
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            #[cfg(desktop)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                // the installer registers epicai:// too; a dev build must not take the link over from the installed app
                #[cfg(not(debug_assertions))]
                let _ = app.deep_link().register("epicai");
                let h = handle.clone();
                app.deep_link().on_open_url(move |e| { for u in e.urls() { handle_deep_link(&h, u.as_str()); } });
            }
            {
                // another program (an older epic AI still running, say) may already own the shortcut: run without it then
                use tauri_plugin_global_shortcut::GlobalShortcutExt;
                if let Err(e) = app.global_shortcut().register(SHORTCUT) { eprintln!("quick entry shortcut unavailable: {e}"); }
            }
            if smoke() {
                std::thread::spawn(|| { std::thread::sleep(Duration::from_secs(60)); println!("EPICAI_SMOKE FAIL timed out waiting for the UI"); std::process::exit(1); });
            }
            create_main(&handle)?;
            make_tray(&handle)?;
            if let Some(link) = std::env::args().find(|a| a.starts_with("epicai://")) { handle_deep_link(&handle, &link); }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while starting epic AI")
        .run(|_app, _event| {
            // terminals and plugin servers end with the app
            if let tauri::RunEvent::Exit = _event { native::shutdown(_app); }
            // macOS: clicking the Dock icon brings the (hidden) window back
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event { show_main(_app); }
        });
}
