// What epic AI can do on the computer, for the Claude-style side panes and the model's tools:
//   folders: only the ones the person picked with the system folder picker (remembered in roots.json) plus the plugins folder;
//            list / read / write / search / find inside them, never outside.
//   terminal: real shells on a pseudo-terminal (portable-pty), output pushed to the page as base64.
//   run_command: one command for the model, output captured, killed after a timeout (the page asks the person first).
//   mcp: stdio MCP servers from plugins (JSON-RPC lines both ways; the protocol itself is handled in the page).
// Results reach the page through window.__epicNative.* via eval, like the quick-entry hand-off.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, UNIX_EPOCH};

use base64::Engine;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

#[derive(Default)]
pub struct Native {
    roots: Mutex<Option<Vec<PathBuf>>>,
    terms: Mutex<HashMap<u32, Term>>,
    mcps: Mutex<HashMap<String, Mcp>>,
    next: Mutex<u32>,
}

struct Term {
    writer: Box<dyn Write + Send>,
    master: Box<dyn portable_pty::MasterPty + Send>,
    killer: Box<dyn portable_pty::ChildKiller + Send + Sync>,
}

struct Mcp {
    stdin: ChildStdin,
    child: Child,
}

#[cfg(windows)]
const NO_WINDOW: u32 = 0x0800_0000;

fn quiet(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(NO_WINDOW);
    }
    cmd
}

/// the main window's page (where the panes live)
fn to_page(app: &AppHandle, js: String) {
    if let Some(w) = crate::main_view(app) { let _ = w.eval(js); }
}

/// `\\?\C:\x` (what canonicalize gives on Windows) back to `C:\x` for people and the page
pub fn shown(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").map(|x| x.to_string()).unwrap_or(s)
}

fn config_file(app: &AppHandle) -> Option<PathBuf> { app.path().app_config_dir().ok().map(|d| d.join("roots.json")) }

pub fn plugins_dir(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir()).join("plugins");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn roots(app: &AppHandle) -> Vec<PathBuf> {
    let st = app.state::<Native>();
    let mut r = st.roots.lock().unwrap();
    if r.is_none() {
        let list: Vec<String> = config_file(app).and_then(|f| std::fs::read_to_string(f).ok()).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        *r = Some(list.into_iter().map(PathBuf::from).filter(|p| p.is_dir()).collect());
    }
    r.clone().unwrap_or_default()
}

fn save_roots(app: &AppHandle, list: &[PathBuf]) {
    if let Some(f) = config_file(app) {
        if let Some(d) = f.parent() { let _ = std::fs::create_dir_all(d); }
        let v: Vec<String> = list.iter().map(|p| shown(p)).collect();
        let _ = std::fs::write(f, serde_json::to_string(&v).unwrap_or_default());
    }
    *app.state::<Native>().roots.lock().unwrap() = Some(list.to_vec());
}

/// the real, absolute form of a path, also for one that doesn't exist yet (its nearest existing folder is resolved)
fn resolve(p: &Path) -> Result<PathBuf, String> {
    if !p.is_absolute() { return Err("the path must be absolute".into()); }
    if p.components().any(|c| matches!(c, Component::ParentDir)) { return Err("paths with .. are not allowed".into()); }
    if let Ok(c) = p.canonicalize() { return Ok(c); }
    let mut tail = Vec::new();
    let mut cur = p.to_path_buf();
    loop {
        if let Ok(c) = cur.canonicalize() {
            let mut out = c;
            for t in tail.iter().rev() { out.push(t); }
            return Ok(out);
        }
        match (cur.file_name().map(|f| f.to_os_string()), cur.parent()) {
            (Some(f), Some(parent)) => { tail.push(f); cur = parent.to_path_buf(); }
            _ => return Err("no such folder".into()),
        }
    }
}

/// a path inside one of the picked folders (or the plugins folder), else an error
fn allowed(app: &AppHandle, p: &str) -> Result<PathBuf, String> {
    let r = resolve(Path::new(p))?;
    let mut ok_roots = roots(app);
    ok_roots.push(plugins_dir(app));
    for root in ok_roots {
        if let Ok(c) = root.canonicalize() { if r.starts_with(&c) { return Ok(r); } }
    }
    Err(format!("{} is outside the folders you gave epic AI. Add its folder to a project first.", p))
}

// ── folders ──
#[tauri::command]
pub async fn pick_folder(app: AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog().file().set_title("Choose a folder for epic AI").pick_folder(move |p| { let _ = tx.send(p); });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten()).await.ok().flatten()?;
    let path = picked.into_path().ok()?.canonicalize().ok()?;
    let mut list = roots(&app);
    if !list.iter().any(|r| r == &path) { list.push(path.clone()); save_roots(&app, &list); }
    Some(shown(&path))
}

#[tauri::command]
pub fn folders(app: AppHandle) -> Value { json!({ "roots": roots(&app).iter().map(|p| shown(p)).collect::<Vec<_>>(), "plugins": shown(&plugins_dir(&app)), "home": dirs_home() }) }

#[tauri::command]
pub fn forget_folder(app: AppHandle, path: String) {
    let list: Vec<PathBuf> = roots(&app).into_iter().filter(|r| shown(r) != path).collect();
    save_roots(&app, &list);
}

fn dirs_home() -> String {
    std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default()
}

fn mtime(m: &std::fs::Metadata) -> u64 { m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64) }

#[tauri::command]
pub fn fs_list(app: AppHandle, path: String) -> Result<Value, String> {
    let dir = allowed(&app, &path)?;
    let mut items = Vec::new();
    for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten().take(5000) {
        let m = match e.metadata() { Ok(m) => m, Err(_) => continue };
        items.push(json!({ "name": e.file_name().to_string_lossy(), "dir": m.is_dir(), "size": m.len(), "mtime": mtime(&m) }));
    }
    items.sort_by(|a, b| {
        let (ad, bd) = (a["dir"].as_bool().unwrap_or(false), b["dir"].as_bool().unwrap_or(false));
        bd.cmp(&ad).then_with(|| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()))
    });
    Ok(json!({ "path": shown(&dir), "items": items }))
}

#[tauri::command]
pub fn fs_read(app: AppHandle, path: String, max: Option<usize>) -> Result<Value, String> {
    let f = allowed(&app, &path)?;
    let m = std::fs::metadata(&f).map_err(|e| e.to_string())?;
    if m.is_dir() { return Err("that is a folder".into()); }
    let max = max.unwrap_or(400_000).min(4_000_000);
    let mut buf = Vec::new();
    std::fs::File::open(&f).map_err(|e| e.to_string())?.take(max as u64).read_to_end(&mut buf).map_err(|e| e.to_string())?;
    let binary = buf.iter().take(8000).any(|b| *b == 0);
    Ok(json!({
        "path": shown(&f), "size": m.len(), "mtime": mtime(&m), "binary": binary, "truncated": (m.len() as usize) > buf.len(),
        "text": if binary { String::new() } else { String::from_utf8_lossy(&buf).to_string() },
    }))
}

/// a picture file as a data: URL (for the Files pane's viewer), up to 12 MB
#[tauri::command]
pub fn fs_read_data(app: AppHandle, path: String) -> Result<String, String> {
    let f = allowed(&app, &path)?;
    if std::fs::metadata(&f).map_err(|e| e.to_string())?.len() > 12_000_000 { return Err("too big to show".into()); }
    let bytes = std::fs::read(&f).map_err(|e| e.to_string())?;
    let ext = f.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mime = match ext.as_str() { "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif", "webp" => "image/webp", "svg" => "image/svg+xml", "bmp" => "image/bmp", "ico" => "image/x-icon", "pdf" => "application/pdf", _ => "application/octet-stream" };
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
pub fn fs_write(app: AppHandle, path: String, text: String) -> Result<Value, String> {
    let f = allowed(&app, &path)?;
    if f.is_dir() { return Err("that is a folder".into()); }
    let existed = f.exists();
    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    std::fs::write(&f, text.as_bytes()).map_err(|e| e.to_string())?;
    Ok(json!({ "path": shown(&f), "created": !existed, "size": text.len() }))
}

#[tauri::command]
pub fn fs_mkdir(app: AppHandle, path: String) -> Result<(), String> {
    let f = allowed(&app, &path)?;
    std::fs::create_dir_all(f).map_err(|e| e.to_string())
}

/// files only (folders are never deleted from here); used to undo a file epic AI created and by the Files pane
#[tauri::command]
pub fn fs_remove(app: AppHandle, path: String) -> Result<(), String> {
    let f = allowed(&app, &path)?;
    if f.is_dir() { return Err("folders are not deleted from epic AI".into()); }
    std::fs::remove_file(f).map_err(|e| e.to_string())
}

/// uninstalling a plugin: its whole folder inside the plugins folder (a plain name, nothing else)
#[tauri::command]
pub fn plugin_remove(app: AppHandle, name: String) -> Result<(), String> {
    if name.is_empty() || name.starts_with('.') || !name.chars().all(|c| c.is_ascii_alphanumeric() || "-_.@".contains(c)) { return Err("bad plugin name".into()); }
    let d = plugins_dir(&app).join(&name);
    if !d.exists() { return Ok(()); }
    std::fs::remove_dir_all(d).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn fs_rename(app: AppHandle, from: String, to: String) -> Result<(), String> {
    let (a, b) = (allowed(&app, &from)?, allowed(&app, &to)?);
    if b.exists() { return Err("something with that name is already there".into()); }
    std::fs::rename(a, b).map_err(|e| e.to_string())
}

const SKIP_DIRS: &[&str] = &[".git", "node_modules", "target", "dist", "build", ".next", "__pycache__", ".venv", "venv", ".gradle", ".idea", "out", ".cache"];

fn walk(dir: &Path, depth: usize, files: &mut Vec<PathBuf>, cap: usize) {
    if depth > 14 || files.len() >= cap { return; }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        if files.len() >= cap { return; }
        let name = e.file_name().to_string_lossy().to_string();
        let Ok(t) = e.file_type() else { continue };
        if t.is_dir() { if !SKIP_DIRS.contains(&name.as_str()) { walk(&e.path(), depth + 1, files, cap); } }
        else if t.is_file() { files.push(e.path()); }
    }
}

/// lines containing `query` (case-insensitive) in the text files under `path`
#[tauri::command]
pub async fn fs_search(app: AppHandle, path: String, query: String, max: Option<usize>) -> Result<Value, String> {
    let root = allowed(&app, &path)?;
    let max = max.unwrap_or(120).min(500);
    tauri::async_runtime::spawn_blocking(move || {
        let q = query.to_lowercase();
        if q.is_empty() { return Err("empty search".to_string()); }
        let mut files = Vec::new();
        walk(&root, 0, &mut files, 30_000);
        let mut hits = Vec::new();
        'files: for f in files {
            let Ok(m) = std::fs::metadata(&f) else { continue };
            if m.len() > 1_500_000 { continue; }
            let Ok(bytes) = std::fs::read(&f) else { continue };
            if bytes.iter().take(8000).any(|b| *b == 0) { continue; }
            let text = String::from_utf8_lossy(&bytes);
            for (i, line) in text.lines().enumerate() {
                if line.to_lowercase().contains(&q) {
                    let l: String = line.trim().chars().take(240).collect();
                    hits.push(json!({ "path": shown(&f), "line": i + 1, "text": l }));
                    if hits.len() >= max { break 'files; }
                }
            }
        }
        Ok(json!({ "hits": hits, "more": hits.len() >= max }))
    }).await.map_err(|e| e.to_string())?
}

/// files whose path contains `pattern` (case-insensitive; `*` matches anything)
#[tauri::command]
pub async fn fs_find(app: AppHandle, path: String, pattern: String, max: Option<usize>) -> Result<Value, String> {
    let root = allowed(&app, &path)?;
    let max = max.unwrap_or(200).min(1000);
    tauri::async_runtime::spawn_blocking(move || {
        let parts: Vec<String> = pattern.to_lowercase().split('*').filter(|s| !s.is_empty()).map(|s| s.replace('\\', "/")).collect();
        let mut files = Vec::new();
        walk(&root, 0, &mut files, 60_000);
        let base = shown(&root);
        let mut out = Vec::new();
        for f in files {
            let s = shown(&f);
            let rel = s.strip_prefix(&base).unwrap_or(&s).trim_start_matches(['/', '\\']).replace('\\', "/");
            let low = rel.to_lowercase();
            let mut at = 0usize;
            if parts.iter().all(|p| match low[at..].find(p.as_str()) { Some(i) => { at += i + p.len(); true } None => false }) {
                out.push(rel);
                if out.len() >= max { break; }
            }
        }
        Ok(json!({ "files": out, "more": out.len() >= max }))
    }).await.map_err(|e| e.to_string())?
}

// ── one command for the model (the page asked the person first) ──
fn shell(command: &str) -> Command {
    #[cfg(windows)]
    {
        let mut c = Command::new("powershell.exe");
        c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command]);
        c
    }
    #[cfg(not(windows))]
    {
        let sh = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let mut c = Command::new(sh);
        c.args(["-lc", command]);
        c
    }
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_else(|_| ".".into()))
}

/// cwd "" = the home folder: a chat without a project (fixing something on the PC). The page asks the person before every command.
#[tauri::command]
pub async fn run_command(app: AppHandle, cwd: String, command: String, timeout_ms: Option<u64>) -> Result<Value, String> {
    let dir = if cwd.trim().is_empty() { home() } else { allowed(&app, &cwd)? };
    if !dir.is_dir() { return Err("that folder doesn't exist".into()); }
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(120_000).clamp(1_000, 600_000));
    let cmd = shell(&command);
    tauri::async_runtime::spawn_blocking(move || capture(cmd, &dir, timeout)).await.map_err(|e| e.to_string())?
}

/// Read-only health check of this computer: a fixed script built into the app (the model only picks the topic), so it needs no approval.
#[tauri::command]
pub async fn pc_check(topic: String) -> Result<Value, String> {
    const TOPICS: [&str; 9] = ["overview", "memory", "cpu", "disk", "startup", "events", "network", "system", "all"];
    let t = topic.trim().to_lowercase();
    let t = if TOPICS.contains(&t.as_str()) { t } else { "overview".into() };
    #[cfg(windows)]
    let cmd = {
        let script = PC_CHECK_WIN.replace("__TOPIC__", &t);
        let utf16: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        let mut c = Command::new("powershell.exe");
        c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &base64::engine::general_purpose::STANDARD.encode(utf16)]);
        c
    };
    #[cfg(not(windows))]
    let cmd = { let mut c = Command::new("/bin/zsh"); c.args(["-c", &PC_CHECK_MAC.replace("__TOPIC__", &t)]); c };
    let dir = std::env::temp_dir();
    tauri::async_runtime::spawn_blocking(move || capture(cmd, &dir, Duration::from_secs(90))).await.map_err(|e| e.to_string())?
}

#[cfg(windows)]
const PC_CHECK_WIN: &str = r#"
$ErrorActionPreference = 'SilentlyContinue'; $ProgressPreference = 'SilentlyContinue'
$topic = '__TOPIC__'; $all = $topic -eq 'all'
function Write-Section($t) { "`n== $t ==" }
function GB($b) { [math]::Round($b / 1GB, 1) }
function MB($b) { [math]::Round($b / 1MB) }
function On($names) { $all -or ($names -contains $topic) }
if (On @('overview','system')) {
  Write-Section 'System'
  $os = Get-CimInstance Win32_OperatingSystem; $cs = Get-CimInstance Win32_ComputerSystem
  "{0} {1}, build {2}" -f $os.Caption, $os.OSArchitecture, $os.BuildNumber
  "Computer: {0} {1}" -f $cs.Manufacturer, $cs.Model
  "CPU: {0} ({1} threads)" -f (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim(), [Environment]::ProcessorCount
  "Running for {0:N1} days since the last restart" -f ((Get-Date) - $os.LastBootUpTime).TotalDays
  Get-CimInstance Win32_VideoController | ForEach-Object { "GPU: {0} (driver {1}, {2})" -f $_.Name, $_.DriverVersion, $_.Status }
  $b = Get-CimInstance Win32_Battery | Select-Object -First 1
  if ($b) { "Battery: {0}% (status {1})" -f $b.EstimatedChargeRemaining, $b.BatteryStatus }
}
if (On @('overview','memory')) {
  Write-Section 'Memory'
  $os = Get-CimInstance Win32_OperatingSystem
  $m = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
  $inst = (Get-CimInstance Win32_PhysicalMemory | Measure-Object Capacity -Sum).Sum
  $vis = [double]$os.TotalVisibleMemorySize * 1KB
  $avail = [double]$m.AvailableBytes
  $standby = [double]$m.StandbyCacheCoreBytes + [double]$m.StandbyCacheNormalPriorityBytes + [double]$m.StandbyCacheReserveBytes
  "Installed: {0} GB. Windows can use: {1} GB. Hardware reserved (never usable): {2} GB" -f (GB $inst), (GB $vis), (GB ($inst - $vis))
  "In use: {0} GB of {1} GB ({2}%) - this is Task Manager's memory percentage" -f (GB ($vis - $avail)), (GB $vis), [math]::Round(100 * ($vis - $avail) / $vis)
  "Available: {0} GB, of which {1} GB is standby cache (old file data kept in case it's needed again; handed out instantly, so it isn't 'used')" -f (GB $avail), (GB $standby)
  "Committed (promised to programs, RAM + page file): {0} GB of a {1} GB limit" -f (GB $m.CommittedBytes), (GB $m.CommitLimit)
  "Windows kernel pools: {0} GB non-paged + {1} GB paged (drivers; over ~2 GB together can mean a driver leak)" -f (GB $m.PoolNonpagedBytes), (GB $m.PoolPagedResidentBytes)
  "Modified, waiting to be written: {0} GB" -f (GB $m.ModifiedPageListBytes)
  $mc = Get-Process -Name 'Memory Compression'
  if ($mc) { "Memory Compression: {0} MB" -f (MB $mc.WorkingSet64) }
  Get-CimInstance Win32_PageFileUsage | ForEach-Object { "Page file {0}: {1} GB, peak use {2} GB" -f $_.Name, [math]::Round($_.AllocatedBaseSize / 1024, 1), [math]::Round($_.PeakUsage / 1024, 1) }
  "RAM sticks:"
  Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
    $rated = if ($_.PartNumber -match '(?<!\d)(1[6-9]\d\d|[2-8]\d\d\d)(?!\d)') { [int]$matches[1] } else { 0 }
    $cfg = if ($_.ConfiguredClockSpeed) { $_.ConfiguredClockSpeed } else { $_.Speed }
    $note = if ($rated -gt 0 -and $cfg -gt 0 -and $cfg -lt ($rated - 100)) { " <- runs at ${cfg} but its part number says ${rated} - XMP/EXPO/DOCP is probably off in the BIOS" } else { '' }
    "  {0} {1}: {2} GB {3} {4}, running at {5} MT/s{6}" -f $_.BankLabel, $_.DeviceLocator, (GB $_.Capacity), $_.Manufacturer, $_.PartNumber.Trim(), $cfg, $note
  }
  $igpu = Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'Radeon\(TM\) Graphics|Radeon Graphics|Vega|Intel.*(UHD|Iris|HD) Graphics' }
  if ($igpu -and ($inst - $vis) -gt 1GB) { "Note: the integrated GPU ({0}) is on and {1} GB is reserved: that's most likely its BIOS frame buffer (UMA). If a separate graphics card drives the screens, setting UMA Frame Buffer Size to Auto/512M (or turning the iGPU off) in the BIOS gives that RAM back." -f $igpu[0].Name, (GB ($inst - $vis)) }
  $ps = Get-Process
  "Programs: {0} processes, private memory together {1} GB (Task Manager's Processes tab hides most background ones)" -f $ps.Count, (GB (($ps | Measure-Object PrivateMemorySize64 -Sum).Sum))
  "Biggest programs (all their processes added up, private memory):"
  $n = if ($topic -eq 'overview') { 12 } else { 25 }
  $ps | Group-Object Name | ForEach-Object { [pscustomobject]@{ N = $_.Name; C = $_.Count; P = ($_.Group | Measure-Object PrivateMemorySize64 -Sum).Sum } } | Sort-Object P -Descending | Select-Object -First $n | ForEach-Object { "  {0,-32} {1,6} MB  ({2} processes)" -f $_.N, (MB $_.P), $_.C }
}
if (On @('overview','cpu')) {
  Write-Section 'CPU'
  $a = @{}; Get-Process | ForEach-Object { $a[$_.Id] = $_.CPU }
  Start-Sleep -Milliseconds 1500
  $cores = [Environment]::ProcessorCount; $use = @{}
  Get-Process | ForEach-Object { if ($a.ContainsKey($_.Id) -and $_.CPU -ne $null) { $d = ($_.CPU - $a[$_.Id]) / 1.5 / $cores * 100; if ($d -gt 0) { $use[$_.Name] = $use[$_.Name] + $d } } }
  "Total CPU load now: {0}%" -f (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
  "Busiest programs over 1.5 s (% of the whole CPU):"
  $use.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 10 | ForEach-Object { "  {0,-32} {1,5:N1}%" -f $_.Key, $_.Value }
  $t = Get-CimInstance -Namespace root/wmi MSAcpi_ThermalZoneTemperature | Select-Object -First 1
  if ($t) { "ACPI temperature: {0:N0} C (rough; not every PC reports it)" -f ($t.CurrentTemperature / 10 - 273.15) }
}
if (On @('overview','disk')) {
  Write-Section 'Disks'
  Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { "{0}{1} {2} GB free of {3} GB ({4}% free)" -f $_.DeviceID, $(if ($_.VolumeName) { " ($($_.VolumeName))" } else { '' }), (GB $_.FreeSpace), (GB $_.Size), [math]::Round(100 * $_.FreeSpace / $_.Size) }
  Get-PhysicalDisk | ForEach-Object { "Drive: {0} ({1}, {2}), health {3}" -f $_.FriendlyName, $_.MediaType, $_.BusType, $_.HealthStatus }
}
if (On @('startup')) {
  Write-Section 'Programs that start with Windows'
  Get-CimInstance Win32_StartupCommand | Sort-Object Name | ForEach-Object { "  {0}  [{1}]" -f $_.Name, ($_.Location -replace 'HKU\\S-1-5-21[-\d]+', 'HKCU' -replace '\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\', ' ') }
  Write-Section 'Running services not made by Microsoft'
  Get-CimInstance Win32_Service -Filter "State='Running'" | Where-Object { $_.PathName -and $_.PathName -notmatch '\\Windows\\' } | Sort-Object DisplayName | ForEach-Object { "  {0}" -f $_.DisplayName }
}
if (On @('events')) {
  Write-Section 'Errors in the Windows logs, last 3 days'
  foreach ($log in 'System', 'Application') {
    $ev = Get-WinEvent -FilterHashtable @{ LogName = $log; Level = 1, 2; StartTime = (Get-Date).AddDays(-3) } -MaxEvents 400
    "{0} log: {1} errors" -f $log, @($ev).Count
    $ev | Group-Object ProviderName | Sort-Object Count -Descending | Select-Object -First 8 | ForEach-Object {
      $msg = ($_.Group[0].Message -split "`n")[0].Trim(); if ($msg.Length -gt 160) { $msg = $msg.Substring(0, 160) + '...' }
      "  {0} x{1}, latest {2:g}: {3}" -f $_.Name, $_.Count, $_.Group[0].TimeCreated, $msg
    }
  }
  $crash = Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41, 1001, 6008; StartTime = (Get-Date).AddDays(-14) } -MaxEvents 20
  if ($crash) { "Unexpected shutdowns / blue screens in the last 14 days: {0} (latest {1:g})" -f @($crash).Count, $crash[0].TimeCreated }
}
if (On @('network')) {
  Write-Section 'Network'
  Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { "Adapter: {0} ({1}), {2}" -f $_.Name, $_.InterfaceDescription, $_.LinkSpeed }
  Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | ForEach-Object { "IP {0}, gateway {1}, DNS {2}" -f $_.IPv4Address.IPAddress, $_.IPv4DefaultGateway.NextHop, ($_.DNSServer.ServerAddresses -join ', ') }
  $p = Test-Connection 1.1.1.1 -Count 3
  if ($p) { "Ping to the internet (1.1.1.1): {0:N0} ms average" -f ($p | Measure-Object ResponseTime -Average).Average } else { 'Ping to the internet (1.1.1.1): no answer' }
  if (Resolve-DnsName example.com -QuickTimeout) { 'DNS: working' } else { 'DNS: names are not resolving' }
}
"#;

#[cfg(not(windows))]
const PC_CHECK_MAC: &str = r#"
topic='__TOPIC__'
on() { [ "$topic" = all ] && return 0; for n in "$@"; do [ "$topic" = "$n" ] && return 0; done; return 1; }
if on overview system; then echo "== System =="; sw_vers; sysctl -n machdep.cpu.brand_string; uptime; system_profiler SPDisplaysDataType 2>/dev/null | grep -E 'Chipset|Metal' ; pmset -g batt 2>/dev/null | tail -1; fi
if on overview memory; then echo; echo "== Memory =="; echo "Installed: $(( $(sysctl -n hw.memsize) / 1073741824 )) GB"; memory_pressure 2>/dev/null | tail -1; vm_stat | head -12; sysctl vm.swapusage; echo "Biggest programs (MB):"; ps -axo rss=,comm= | awk '{n=$2; for(i=3;i<=NF;i++) n=n" "$i; sub(".*/","",n); m[n]+=$1} END {for(k in m) printf "%8.0f  %s\n", m[k]/1024, k}' | sort -rn | head -20; fi
if on overview cpu; then echo; echo "== CPU =="; top -l 2 -n 10 -o cpu -stats command,cpu | tail -12; fi
if on overview disk; then echo; echo "== Disks =="; df -h / /System/Volumes/Data 2>/dev/null; fi
if on startup; then echo; echo "== Login items and agents =="; osascript -e 'tell application "System Events" to get the name of every login item' 2>/dev/null; ls ~/Library/LaunchAgents /Library/LaunchAgents /Library/LaunchDaemons 2>/dev/null; fi
if on events; then echo; echo "== Recent crashes =="; ls -t ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports 2>/dev/null | head -20; fi
if on network; then echo; echo "== Network =="; ifconfig | grep -E '^[a-z]|inet ' | grep -B1 'inet ' ; scutil --dns | grep nameserver | sort -u | head -4; ping -c 3 1.1.1.1 | tail -1; fi
"#;

fn capture(mut cmd: Command, dir: &Path, timeout: Duration) -> Result<Value, String> {
    {
        cmd.current_dir(dir).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut child = quiet(&mut cmd).spawn().map_err(|e| e.to_string())?;
        let out = Arc::new(Mutex::new(Vec::<u8>::new()));
        let mut readers = Vec::new();
        for stream in [child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>), child.stderr.take().map(|s| Box::new(s) as Box<dyn Read + Send>)].into_iter().flatten() {
            let o = out.clone();
            readers.push(std::thread::spawn(move || {
                let mut r = stream; let mut buf = [0u8; 8192];
                while let Ok(n) = r.read(&mut buf) { if n == 0 { break; } let mut v = o.lock().unwrap(); if v.len() < 2_000_000 { v.extend_from_slice(&buf[..n]); } }
            }));
        }
        let start = Instant::now();
        let mut timed_out = false;
        let code = loop {
            match child.try_wait() {
                Ok(Some(s)) => break s.code(),
                Ok(None) if start.elapsed() > timeout => { timed_out = true; let _ = child.kill(); let _ = child.wait(); break None; }
                Ok(None) => std::thread::sleep(Duration::from_millis(50)),
                Err(e) => return Err(e.to_string()),
            }
        };
        for r in readers { let _ = r.join(); }
        let bytes = out.lock().unwrap().clone();
        let text = String::from_utf8_lossy(&bytes).to_string();
        // the end of a long output matters most (errors, the summary line)
        let chars: Vec<char> = text.chars().collect();
        let (output, cut) = if chars.len() > 20_000 { (chars[chars.len() - 20_000..].iter().collect::<String>(), chars.len() - 20_000) } else { (text, 0) };
        Ok(json!({ "code": code, "output": output, "cutChars": cut, "timedOut": timed_out, "ms": start.elapsed().as_millis() as u64 }))
    }
}

// ── terminal pane ──
#[tauri::command]
pub fn term_open(app: AppHandle, cwd: Option<String>, cols: u16, rows: u16) -> Result<u32, String> {
    use portable_pty::{native_pty_system, CommandBuilder, PtySize};
    let pair = native_pty_system().openpty(PtySize { rows: rows.max(4), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let mut cmd = { let mut c = CommandBuilder::new("powershell.exe"); c.arg("-NoLogo"); c };
    #[cfg(not(windows))]
    let mut cmd = { let mut c = CommandBuilder::new(std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into())); c.arg("-l"); c };
    let dir = cwd.filter(|d| Path::new(d).is_dir()).unwrap_or_else(dirs_home);
    if !dir.is_empty() { cmd.cwd(dir); }
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let killer = child.clone_killer();
    let st = app.state::<Native>();
    let id = { let mut n = st.next.lock().unwrap(); *n += 1; *n };
    st.terms.lock().unwrap().insert(id, Term { writer, master: pair.master, killer });
    let a = app.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 16384];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => to_page(&a, format!("window.__epicNative&&__epicNative.term({id},\"{}\")", base64::engine::general_purpose::STANDARD.encode(&buf[..n]))),
            }
        }
    });
    let a = app.clone();
    std::thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code() as i64).unwrap_or(-1);
        a.state::<Native>().terms.lock().unwrap().remove(&id);
        to_page(&a, format!("window.__epicNative&&__epicNative.termExit({id},{code})"));
    });
    Ok(id)
}

#[tauri::command]
pub fn term_write(app: AppHandle, id: u32, data: String) -> Result<(), String> {
    let st = app.state::<Native>();
    let mut t = st.terms.lock().unwrap();
    let term = t.get_mut(&id).ok_or("that terminal has closed")?;
    term.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    term.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn term_resize(app: AppHandle, id: u32, cols: u16, rows: u16) {
    if let Some(t) = app.state::<Native>().terms.lock().unwrap().get(&id) {
        let _ = t.master.resize(portable_pty::PtySize { rows: rows.max(4), cols: cols.max(10), pixel_width: 0, pixel_height: 0 });
    }
}

#[tauri::command]
pub fn term_close(app: AppHandle, id: u32) {
    if let Some(mut t) = app.state::<Native>().terms.lock().unwrap().remove(&id) { let _ = t.killer.kill(); }
}

// ── MCP servers from plugins (stdio) ──
/// Windows: `npx` is really `npx.cmd`, which Command only finds with its extension
fn program(cmd: &str) -> String {
    #[cfg(windows)]
    {
        let p = Path::new(cmd);
        if p.extension().is_none() && !p.is_absolute() {
            let exts = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into());
            for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
                for ext in exts.split(';').filter(|e| !e.is_empty()) {
                    let f = dir.join(format!("{cmd}{}", ext.to_lowercase()));
                    if f.is_file() { return f.to_string_lossy().to_string(); }
                }
            }
        }
    }
    cmd.to_string()
}

#[tauri::command]
pub fn mcp_start(app: AppHandle, id: String, command: String, args: Vec<String>, env: Option<HashMap<String, String>>, cwd: Option<String>) -> Result<(), String> {
    if id.is_empty() || id.len() > 120 { return Err("bad id".into()); }
    mcp_stop(app.clone(), id.clone());
    let mut cmd = Command::new(program(&command));
    cmd.args(&args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(e) = env { cmd.envs(e); }
    if let Some(d) = cwd.filter(|d| Path::new(d).is_dir()) { cmd.current_dir(d); }
    let mut child = quiet(&mut cmd).spawn().map_err(|e| format!("could not start {command}: {e}"))?;
    let stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let stderr = child.stderr.take();
    let js_id = serde_json::to_string(&id).unwrap();
    let a = app.clone(); let jid = js_id.clone(); let key = id.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if line.trim().is_empty() { continue; }
            to_page(&a, format!("window.__epicNative&&__epicNative.mcp({jid},{})", serde_json::to_string(&line).unwrap()));
        }
        let gone = a.state::<Native>().mcps.lock().unwrap().remove(&key);
        let code = gone.and_then(|mut m| m.child.wait().ok()).and_then(|s| s.code()).unwrap_or(-1);
        to_page(&a, format!("window.__epicNative&&__epicNative.mcpExit({jid},{code})"));
    });
    if let Some(err) = stderr {
        let a = app.clone(); let jid = js_id.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(err).lines().map_while(Result::ok).take(2000) {
                to_page(&a, format!("window.__epicNative&&__epicNative.mcpLog({jid},{})", serde_json::to_string(&line.chars().take(400).collect::<String>()).unwrap()));
            }
        });
    }
    app.state::<Native>().mcps.lock().unwrap().insert(id, Mcp { stdin, child });
    Ok(())
}

#[tauri::command]
pub fn mcp_send(app: AppHandle, id: String, line: String) -> Result<(), String> {
    let st = app.state::<Native>();
    let mut m = st.mcps.lock().unwrap();
    let s = m.get_mut(&id).ok_or("that server isn't running")?;
    s.stdin.write_all(line.replace('\n', " ").as_bytes()).and_then(|_| s.stdin.write_all(b"\n")).and_then(|_| s.stdin.flush()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn mcp_stop(app: AppHandle, id: String) {
    if let Some(mut m) = app.state::<Native>().mcps.lock().unwrap().remove(&id) { let _ = m.child.kill(); }
}

/// everything started from here ends with the app
pub fn shutdown(app: &AppHandle) {
    let st = app.state::<Native>();
    for (_, mut t) in st.terms.lock().unwrap().drain() { let _ = t.killer.kill(); }
    for (_, mut m) in st.mcps.lock().unwrap().drain() { let _ = m.child.kill(); }
}
