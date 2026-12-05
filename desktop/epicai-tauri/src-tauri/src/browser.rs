// The Browser pane: a real web view laid over the pane's area of the main window (Tauri's child webviews, the `unstable` feature).
// The page tells us where the pane is (logical pixels) whenever it moves or resizes and hides it when the tab isn't showing.
// It has no access to the app at all (the capability only names the "main" and "quick" webviews) and runs no bridge script.
// epic AI reads and drives it with page.js (a copy of the extension's page helper) through eval_with_callback.

use std::sync::mpsc;
use std::time::Duration;

use serde_json::json;
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl};

const LABEL: &str = "browser";
const PAGE_JS: &str = include_str!("page.js");

fn to_page(app: &AppHandle, v: serde_json::Value) {
    if let Some(w) = crate::main_view(app) { let _ = w.eval(format!("window.__epicNative&&__epicNative.browser({v})")); }
}

fn web_url(s: &str) -> Result<Url, String> {
    let s = s.trim();
    let u = if s.contains("://") { Url::parse(s) } else if s.contains('.') && !s.contains(' ') { Url::parse(&format!("https://{s}")) } else {
        Url::parse(&format!("https://duckduckgo.com/?q={}", urlencode(s)))
    }.map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https") { return Err("only web addresses (http/https) open here".into()); }
    Ok(u)
}

fn urlencode(s: &str) -> String {
    s.bytes().map(|b| match b { b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(), b' ' => "+".into(), _ => format!("%{b:02X}") }).collect()
}

fn rect(x: f64, y: f64, w: f64, h: f64) -> tauri::Rect {
    tauri::Rect { position: LogicalPosition::new(x, y).into(), size: LogicalSize::new(w.max(1.0), h.max(1.0)).into() }
}

#[tauri::command]
pub async fn browser_open(app: AppHandle, url: String, x: f64, y: f64, w: f64, h: f64) -> Result<String, String> {
    let u = web_url(&url)?;
    if let Some(wv) = app.get_webview(LABEL) {
        wv.navigate(u.clone()).map_err(|e| e.to_string())?;
        let _ = wv.set_bounds(rect(x, y, w, h));
        let _ = wv.show();
        return Ok(u.to_string());
    }
    let win = app.get_window("main").ok_or("no main window")?;
    let (a1, a2, a3) = (app.clone(), app.clone(), app.clone());
    let builder = WebviewBuilder::new(LABEL, WebviewUrl::External(u.clone()))
        .on_navigation(move |u| {
            let ok = matches!(u.scheme(), "http" | "https" | "about" | "data" | "blob");
            if ok { to_page(&a1, json!({ "url": u.as_str(), "loading": true })); }
            ok
        })
        .on_page_load(move |wv, p| {
            let _ = wv;
            if let PageLoadEvent::Finished = p.event() { to_page(&a2, json!({ "url": p.url().as_str(), "loading": false })); }
        })
        .on_document_title_changed(move |_wv, title| to_page(&a3, json!({ "title": title })))
        // links that open a new tab open in the same pane
        .on_new_window({ let a = app.clone(); move |u, _| { if let Some(wv) = a.get_webview(LABEL) { let _ = wv.navigate(u); } NewWindowResponse::Deny } });
    win.add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(w.max(1.0), h.max(1.0))).map_err(|e| e.to_string())?;
    Ok(u.to_string())
}

#[tauri::command]
pub fn browser_bounds(app: AppHandle, x: f64, y: f64, w: f64, h: f64, visible: bool) {
    if let Some(wv) = app.get_webview(LABEL) {
        if visible { let _ = wv.set_bounds(rect(x, y, w, h)); let _ = wv.show(); } else { let _ = wv.hide(); }
    }
}

#[tauri::command]
pub fn browser_go(app: AppHandle, action: String) {
    if let Some(wv) = app.get_webview(LABEL) {
        let js = match action.as_str() { "back" => "history.back()", "forward" => "history.forward()", "reload" => "location.reload()", "stop" => "window.stop()", _ => return };
        let _ = wv.eval(js);
    }
}

#[tauri::command]
pub fn browser_close(app: AppHandle) { if let Some(wv) = app.get_webview(LABEL) { let _ = wv.close(); } }

/// runs one page-helper function in the pane and returns its result as JSON text
/// (`call` is a name from window.__epic: snapshot, click, type, select, hover, scroll, press, readText, info; `args` a JSON array)
#[tauri::command]
pub async fn browser_act(app: AppHandle, call: String, args: String) -> Result<String, String> {
    const CALLS: &[&str] = &["snapshot", "click", "type", "select", "hover", "scroll", "press", "readText", "info", "pageText"];
    if !CALLS.contains(&call.as_str()) { return Err("unknown browser action".into()); }
    let parsed: serde_json::Value = serde_json::from_str(&args).map_err(|_| "args must be a JSON array".to_string())?;
    if !parsed.is_array() { return Err("args must be a JSON array".into()); }
    let wv = app.get_webview(LABEL).ok_or("The browser pane isn't open. Open a page first.")?;
    let js = format!(
        "(function(){{try{{{PAGE_JS}\n;var r=window.__epic.{call}.apply(null,{parsed});return JSON.stringify(r===undefined?null:r);}}catch(e){{return JSON.stringify({{ok:false,error:String(e&&e.message||e)}});}}}})()"
    );
    let (tx, rx) = mpsc::channel();
    wv.eval_with_callback(js, move |res| { let _ = tx.send(res); }).map_err(|e| e.to_string())?;
    let raw = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(15)))
        .await.map_err(|e| e.to_string())?.map_err(|_| "the page did not answer in time".to_string())?;
    // the callback gets the JSON of the returned value; our value is itself a JSON string
    Ok(serde_json::from_str::<String>(&raw).unwrap_or(raw))
}

#[tauri::command]
pub fn browser_url(app: AppHandle) -> Option<String> { app.get_webview(LABEL).and_then(|w| w.url().ok()).map(|u| u.to_string()) }
