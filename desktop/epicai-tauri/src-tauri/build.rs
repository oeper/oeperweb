fn main() {
    // the app's own commands get permissions (allow-*) so the capability can grant them to the oeper.dev/__epic pages
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "sign_in", "capture", "info", "focus_main", "ui_ready", "get_login", "set_login", "set_theme", "chrome_colors", "open_link", "notify",
        "quick_submit", "quick_close", "screen_settings", "drag_window", "toggle_zoom",
        // the Claude-style panes and the model's tools (native.rs, browser.rs)
        "pick_folder", "folders", "forget_folder", "fs_list", "fs_read", "fs_read_data", "fs_write", "fs_mkdir", "fs_remove", "fs_rename", "plugin_remove", "fs_search", "fs_find", "run_command", "pc_check", "term_open", "term_write", "term_resize", "term_close", "mcp_start", "mcp_send", "mcp_stop", "browser_open", "browser_bounds", "browser_go", "browser_close", "browser_act", "browser_url",
    ])))
    .expect("tauri build");
}
