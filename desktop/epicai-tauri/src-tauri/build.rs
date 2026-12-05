fn main() {
    // the app's own commands get permissions (allow-*) so the capability can grant them to the oeper.dev/__epic pages
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "sign_in", "capture", "info", "focus_main", "ui_ready", "get_login", "set_login", "set_theme", "chrome_colors", "open_link", "notify",
        "quick_submit", "quick_close", "screen_settings", "drag_window", "toggle_zoom",
    ])))
    .expect("tauri build");
}
