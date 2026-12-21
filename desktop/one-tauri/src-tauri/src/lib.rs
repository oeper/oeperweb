//! the one suite as an app. The whole suite is one self-contained page (one-src/dist/one.html, embedded as web/index.html);
//! this shell adds a window, real file saving, opening files with the app, and links that open in the browser.
use std::collections::HashSet;
use std::path::Path;
#[cfg(target_os = "macos")]
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

#[derive(Default)]
struct Opened {
    pending: Mutex<Vec<String>>,
    granted: Mutex<HashSet<String>>,
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn clean_name(n: &str) -> String {
    let n: String = n.chars().map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() { '_' } else { c }).collect();
    let n = n.trim().trim_start_matches('.').to_string();
    if n.is_empty() { "download".into() } else { n }
}

/// The page hands over the file's bytes (raw body) and its name (header x-name, percent-encoded). Desktop: "Save as" dialog.
/// Mobile: the Downloads folder (or the app's own folder when that is not available). Returns the saved path, "" if cancelled.
#[tauri::command]
async fn save_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let name = clean_name(&request.headers().get("x-name").and_then(|v| v.to_str().ok()).map(pct_decode).unwrap_or_default());
    let bytes = match request.body() {
        InvokeBody::Raw(b) => b.clone(),
        _ => return Err("expected the file bytes".into()),
    };
    #[cfg(desktop)]
    {
        use tauri_plugin_dialog::DialogExt;
        let picked = app.dialog().file().set_file_name(&name).blocking_save_file();
        match picked {
            Some(p) => {
                let path = p.into_path().map_err(|e| e.to_string())?;
                std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
                Ok(path.to_string_lossy().into_owned())
            }
            None => Ok(String::new()),
        }
    }
    #[cfg(mobile)]
    {
        let dir = app.path().download_dir().or_else(|_| app.path().app_data_dir()).map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(&name);
        std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
        Ok(path.to_string_lossy().into_owned())
    }
}

/// Files waiting to be opened (started with, or handed by a second launch). The page takes them once.
#[tauri::command]
fn take_opened(state: State<'_, Opened>) -> Vec<String> {
    let mut p = state.pending.lock().unwrap();
    let list: Vec<String> = p.drain(..).collect();
    let mut g = state.granted.lock().unwrap();
    for s in &list {
        g.insert(s.clone());
    }
    list
}

/// Only paths the app itself was asked to open can be read here (never an arbitrary path from the page).
#[tauri::command]
fn read_opened(path: String, state: State<'_, Opened>) -> Result<Response, String> {
    if !state.granted.lock().unwrap().contains(&path) {
        return Err("not an opened file".into());
    }
    std::fs::read(&path).map(Response::new).map_err(|e| e.to_string())
}

fn push_paths(app: &AppHandle, paths: Vec<String>) {
    let paths: Vec<String> = paths.into_iter().filter(|p| Path::new(p).is_file()).collect();
    if paths.is_empty() {
        return;
    }
    app.state::<Opened>().pending.lock().unwrap().extend(paths);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval("window.__oneOpened && window.__oneOpened()");
        #[cfg(desktop)]
        {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut b = tauri::Builder::default().manage(Opened::default());
    #[cfg(desktop)]
    {
        b = b
            .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
                let files: Vec<String> = argv.into_iter().skip(1).collect();
                if files.is_empty() {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.unminimize();
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                } else {
                    push_paths(app, files);
                }
            }))
            .plugin(tauri_plugin_window_state::Builder::default().build());
    }
    let app = b
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![save_file, take_opened, read_opened])
        .setup(|app| {
            let start: Vec<String> = std::env::args().skip(1).filter(|a| Path::new(a).is_file()).collect();
            app.state::<Opened>().pending.lock().unwrap().extend(start);
            #[allow(unused_mut)]
            // the window is named after the app: "oneWord", "oneSheet" ... or "oeper one" for the whole suite
            let title = app.config().product_name.clone().unwrap_or_else(|| "oeper one".into());
            let mut w = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title(title)
                .initialization_script(include_str!("bridge.js"));
            #[cfg(desktop)]
            {
                // the suite has its own drag-and-drop import: let the page see file drops
                w = w.inner_size(1280.0, 820.0).min_inner_size(420.0, 520.0).disable_drag_drop_handler();
            }
            w.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building the app");
    app.run(|_app, _event| {
        // macOS: a file opened with the app (double click, Dock drop) arrives as an event, not as an argument
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            let files: Vec<String> = urls.iter().filter_map(|u| u.to_file_path().ok()).map(|p: PathBuf| p.to_string_lossy().into_owned()).collect();
            push_paths(_app, files);
        }
    });
}
