//! User settings: a flat JSON key/value store persisted in the app config dir.
//!
//! The backend doesn't know the schema — defaults and meaning live in the
//! frontend (each module declares its own settings). Every change is broadcast
//! as `settings://changed` so all windows stay in sync.

use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::{Map, Value};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const CHANGED_EVENT: &str = "settings://changed";
pub const SETTINGS_LABEL: &str = "settings";

/// Schema version key for one-time Rosé Pine / OyeNotch personalisation migrations.
const MIGRATION_VERSION_KEY: &str = "rosepine.migrationVersion";
const CURRENT_MIGRATION_VERSION: u64 = 3;
const LEGACY_APP_IDENTIFIER: &str = "com.heyyczer.dynamicisland";

/// One-time read-only migration from the pre-rebrand `%APPDATA%\com.heyyczer.dynamicisland`
/// folder into OyeNotch's app-config/data directory so saved `settings.json`,
/// `shelf.json`, and cached quota/weather files carry over seamlessly.
pub fn migrate_legacy_app_data(app: &AppHandle) {
    let Ok(config_dir) = app.path().app_config_dir() else {
        return;
    };
    let Some(parent) = config_dir.parent() else {
        return;
    };
    let legacy_config = parent.join(LEGACY_APP_IDENTIFIER);
    if legacy_config != config_dir {
        copy_legacy_dir_if_needed(&legacy_config, &config_dir);
    }
    if let Ok(data_dir) = app.path().app_data_dir()
        && data_dir != config_dir
        && let Some(data_parent) = data_dir.parent()
    {
        let legacy_data = data_parent.join(LEGACY_APP_IDENTIFIER);
        if legacy_data != data_dir {
            copy_legacy_dir_if_needed(&legacy_data, &data_dir);
        }
    }
}

fn copy_legacy_dir_if_needed(legacy_dir: &std::path::Path, target_dir: &std::path::Path) {
    if !legacy_dir.is_dir() || target_dir.join("settings.json").exists() {
        return;
    }
    let Ok(entries) = std::fs::read_dir(legacy_dir) else {
        return;
    };
    let _ = std::fs::create_dir_all(target_dir);
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        // Skip Windows sparse-package & WebView2 runtime directories; copy user data files only.
        if !path.is_file() {
            continue;
        }
        let dest = target_dir.join(name);
        if !dest.exists()
            && let Err(e) = std::fs::copy(&path, &dest)
        {
            log::warn!("settings: failed to migrate {}: {e}", path.display());
        }
    }
}

pub struct Settings {
    path: PathBuf,
    data: Mutex<Map<String, Value>>,
}

impl Settings {
    pub fn load(app: &AppHandle) -> Self {
        let path = app
            .path()
            .app_config_dir()
            .unwrap_or_else(|_| std::env::temp_dir())
            .join("settings.json");
        Self::load_from_path(path)
    }

    fn load_from_path(path: PathBuf) -> Self {
        let existed = path.exists();
        let mut data = std::fs::read_to_string(&path)
            .ok()
            .and_then(|t| serde_json::from_str::<Map<String, Value>>(&t).ok())
            .unwrap_or_default();

        if existed {
            if migrate_existing(&path, &mut data) {
                write_settings(&path, &data);
            }
        } else {
            // Fresh install: stamp the current schema version so defaults apply
            // without ever retroactively migrating a new user's later choices.
            data.insert(
                MIGRATION_VERSION_KEY.to_string(),
                Value::from(CURRENT_MIGRATION_VERSION),
            );
        }

        Self {
            path,
            data: Mutex::new(data),
        }
    }

    /// Current raw value of a setting (`None` = never set, use the default).
    pub fn get(&self, key: &str) -> Option<Value> {
        self.data.lock().unwrap().get(key).cloned()
    }

    pub fn snapshot(&self) -> Map<String, Value> {
        self.data.lock().unwrap().clone()
    }

    fn save(&self, data: &Map<String, Value>) {
        write_settings(&self.path, data);
    }
}

fn write_settings(path: &std::path::Path, data: &Map<String, Value>) {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string_pretty(data) {
        let _ = std::fs::write(path, text);
    }
}

/// One-time, versioned migration for existing `settings.json` files.
/// Backs up the pre-migration file to `settings.json.bak` (without overwriting
/// an existing backup) and updates only the explicitly targeted keys.
fn migrate_existing(path: &std::path::Path, data: &mut Map<String, Value>) -> bool {
    let version = data
        .get(MIGRATION_VERSION_KEY)
        .and_then(Value::as_u64)
        .unwrap_or(0);
    if version >= CURRENT_MIGRATION_VERSION {
        return false;
    }

    let backup = path.with_file_name("settings.json.bak");
    if !backup.exists()
        && let Err(e) = std::fs::copy(path, &backup)
    {
        log::warn!("settings: failed to back up {}: {e}", path.display());
    }

    if version < 1 {
        data.insert("appearance.style".into(), Value::String("dynamic".into()));
        data.insert("appearance.border".into(), Value::String("rosepine".into()));
        data.insert("appearance.borderThickness".into(), Value::from(1));
        data.insert("appearance.animateBorder".into(), Value::Bool(true));
        data.insert("appearance.glass".into(), Value::String("moderate".into()));
    }

    if version < 2 {
        data.insert(
            "island.order".into(),
            serde_json::json!([
                "ai-agents",
                "clipboard",
                "clock",
                "music",
                "monitor",
                "notifications",
                "find",
                "shelf",
                "github",
                "activities",
                "ask",
                "hydration"
            ]),
        );
        data.insert(
            "island.pinned".into(),
            serde_json::json!(["ai-agents", "clipboard", "clock", "music", "monitor"]),
        );
        data.insert("island.pinnedAlways".into(), serde_json::json!(["clipboard"]));
        data.insert("module.ask.enabled".into(), Value::Bool(false));
        data.insert("module.hydration.enabled".into(), Value::Bool(false));
        data.insert("activities.volume".into(), Value::Bool(false));
        data.insert("activities.battery".into(), Value::Bool(false));
        data.insert("activities.bluetooth".into(), Value::Bool(false));
    }

    if version < 3 {
        let skin = data.get("pet.skin").and_then(Value::as_str);
        if skin.is_none() || skin == Some("rosepine") {
            data.insert("pet.skin".into(), Value::String("oyen".into()));
        }
    }

    data.insert(
        MIGRATION_VERSION_KEY.into(),
        Value::from(CURRENT_MIGRATION_VERSION),
    );
    true
}

#[tauri::command]
pub fn get_settings(settings: State<Settings>) -> Map<String, Value> {
    settings.data.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_setting(app: AppHandle, key: String, value: Value) {
    set(&app, &key, value);
}

/// Store and broadcast a setting (backend side of `setSetting`).
pub fn set(app: &AppHandle, key: &str, value: Value) {
    let settings = app.state::<Settings>();
    let snapshot = {
        let mut data = settings.data.lock().unwrap();
        data.insert(key.to_string(), value);
        settings.save(&data);
        data.clone()
    };
    let _ = app.emit(CHANGED_EVENT, snapshot);
    if key == crate::tray::HIDDEN_KEY {
        crate::tray::sync_hidden(app);
        crate::memory::sync_island(app);
    }
    if key == crate::providers::agy_hooks::ACTIVE_PROVIDER_KEY
        || key == crate::providers::agy_hooks::SURFACE_KEY
    {
        crate::providers::agy_hooks::notify_agent_config_changed();
    }
}

/// Remove every persisted setting whose key starts with `prefix` and broadcast
/// the updated snapshot if anything changed (e.g., on plugin uninstall).
pub fn remove_prefix(app: &AppHandle, prefix: &str) {
    let settings = app.state::<Settings>();
    let snapshot = {
        let mut data = settings.data.lock().unwrap();
        let before = data.len();
        data.retain(|k, _| !k.starts_with(prefix));
        if data.len() == before {
            return;
        }
        settings.save(&data);
        data.clone()
    };
    let _ = app.emit(CHANGED_EVENT, snapshot);
}

#[tauri::command]
pub fn open_settings(app: AppHandle) -> Result<(), String> {
    open(&app).map_err(|e| e.to_string())
}

const SIZE: (f64, f64) = (860.0, 620.0);

pub fn open(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window(SETTINGS_LABEL) {
        bring_to_front(&win);
        return Ok(());
    }
    // Callers are sync commands / tray / single-instance handlers on the main
    // thread, where building a webview deadlocks on Windows (WebView2 needs the
    // event loop). Build from another thread instead.
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(e) = create(&app) {
            eprintln!("settings window: {e}");
        }
    });
    Ok(())
}

fn create(app: &AppHandle) -> tauri::Result<()> {
    let mut builder = WebviewWindowBuilder::new(app, SETTINGS_LABEL, WebviewUrl::App("index.html".into()))
        .title(crate::i18n::t(app, "window.settings"))
        .inner_size(SIZE.0, SIZE.1)
        .resizable(false)
        .center()
        // Custom titlebar lives in the webview (see `SettingsApp.tsx`).
        .decorations(false)
        .background_color(tauri::webview::Color(25, 23, 36, 255))
        .additional_browser_args(crate::memory::BROWSER_ARGS);
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone())?;
    }
    let win = builder.build()?;
    crate::memory::trim_when_minimized(&win);
    // Built off the main thread; activate it from there (the window's thread).
    let target = win.clone();
    win.run_on_main_thread(move || bring_to_front(&target))
}

/// Restore, show and activate the window, even when the app isn't the
/// foreground app (the island never takes the focus, so Windows' foreground
/// lock would otherwise leave settings behind other windows or minimized).
fn bring_to_front(win: &WebviewWindow) {
    let _ = win.unminimize();
    let _ = win.show();
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        force_foreground(windows::Win32::Foundation::HWND(hwnd.0));
    }
    let _ = win.set_focus();
}

/// `SetForegroundWindow` is refused to a process that isn't in the foreground.
/// Sharing the input state with the current foreground thread lifts that.
#[cfg(windows)]
fn force_foreground(hwnd: windows::Win32::Foundation::HWND) {
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, SW_RESTORE,
        SetForegroundWindow, ShowWindow,
    };
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        let current = GetCurrentThreadId();
        let fg = GetForegroundWindow();
        let fg_thread = if fg.is_invalid() {
            0
        } else {
            GetWindowThreadProcessId(fg, None)
        };
        let attach = fg_thread != 0 && fg_thread != current;
        if attach {
            let _ = AttachThreadInput(current, fg_thread, true);
        }
        let _ = BringWindowToTop(hwnd);
        let _ = SetForegroundWindow(hwnd);
        if attach {
            let _ = AttachThreadInput(current, fg_thread, false);
        }
    }
}

const REPO_URL: &str = "https://github.com/somewherefm/OyeNotch";

/// Open the GitHub repo in the default browser (About page).
#[tauri::command]
pub fn open_repo() {
    open_url(REPO_URL);
}

/// Open a web page in the default browser (island links, e.g. usage pages).
#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("only https links".into());
    }
    open_url(&url);
    Ok(())
}

/// Open a URL in the default browser.
pub fn open_url(url: &str) {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        use windows::core::{HSTRING, PCWSTR, w};
        ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(url),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
    }
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> bool {
    crate::autostart::is_enabled(&app)
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    crate::autostart::set(&app, enabled)
}

/// Restart the running OyeNotch process cleanly (About page button).
#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.restart();
}

/// Quit OyeNotch cleanly (About page button, same as tray Quit).
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp_settings_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "myisland-settings-test-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn migration_v1_backs_up_and_preserves_personal_keys() {
        let dir = temp_settings_dir("v1");
        let path = dir.join("settings.json");
        let original = json!({
            "appearance.style": "dynamic",
            "appearance.border": "mono",
            "appearance.borderThickness": 2,
            "appearance.animateBorder": false,
            "appearance.glass": "moderate",
            "appearance.tabsPosition": "top",
            "appearance.idleClock": false,
            "island.offset": 0,
            "island.returnDelay": 3,
            "module.ask.enabled": false,
            "shortcut.module.clipboard": "Ctrl+Alt+C"
        });
        let raw = serde_json::to_string_pretty(&original).unwrap();
        std::fs::write(&path, &raw).unwrap();

        let loaded = Settings::load_from_path(path.clone());
        let snap = loaded.snapshot();

        // Backup matches pre-migration file verbatim.
        let backup = dir.join("settings.json.bak");
        assert!(backup.exists());
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), raw);

        // Migrated appearance & module layout keys updated.
        assert_eq!(snap["appearance.style"], "dynamic");
        assert_eq!(snap["appearance.border"], "rosepine");
        assert_eq!(snap["appearance.borderThickness"], 1);
        assert_eq!(snap["appearance.animateBorder"], true);
        assert_eq!(snap["appearance.glass"], "moderate");
        assert_eq!(
            snap["island.pinned"],
            json!(["ai-agents", "clipboard", "clock", "music", "monitor"])
        );
        assert_eq!(snap["island.pinnedAlways"], json!(["clipboard"]));
        assert_eq!(snap["module.ask.enabled"], false);
        assert_eq!(snap["module.hydration.enabled"], false);
        assert_eq!(snap["activities.volume"], false);
        assert_eq!(snap["activities.battery"], false);
        assert_eq!(snap["activities.bluetooth"], false);
        assert_eq!(snap[MIGRATION_VERSION_KEY], CURRENT_MIGRATION_VERSION);

        // Personal keys strictly preserved.
        assert_eq!(snap["shortcut.module.clipboard"], "Ctrl+Alt+C");
        assert_eq!(snap["appearance.tabsPosition"], "top");
        assert_eq!(snap["appearance.idleClock"], false);
        assert_eq!(snap["island.returnDelay"], 3);

        // Subsequent load never re-runs migration or overwrites backup.
        let mut modified = snap.clone();
        modified.insert("appearance.border".into(), Value::String("ocean".into()));
        write_settings(&path, &modified);

        let reloaded = Settings::load_from_path(path.clone());
        assert_eq!(reloaded.snapshot()["appearance.border"], "ocean");
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), raw);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn migration_v1_to_v2_preserves_existing_backup_and_v1_user_edits() {
        let dir = temp_settings_dir("v1_to_v2");
        let path = dir.join("settings.json");
        let backup = dir.join("settings.json.bak");
        std::fs::write(&backup, "original-backup").unwrap();
        let v1 = json!({
            "rosepine.migrationVersion": 1,
            "appearance.border": "ocean",
            "shortcut.module.clipboard": "Ctrl+Alt+C",
            "appearance.tabsPosition": "top",
            "appearance.idleClock": false
        });
        std::fs::write(&path, serde_json::to_string_pretty(&v1).unwrap()).unwrap();

        let loaded = Settings::load_from_path(path.clone());
        let snap = loaded.snapshot();

        // v1 user customization is NOT overwritten; only v2 layout keys are applied.
        assert_eq!(snap["appearance.border"], "ocean");
        assert_eq!(snap["shortcut.module.clipboard"], "Ctrl+Alt+C");
        assert_eq!(snap["appearance.tabsPosition"], "top");
        assert_eq!(snap["appearance.idleClock"], false);
        assert_eq!(
            snap["island.pinned"],
            json!(["ai-agents", "clipboard", "clock", "music", "monitor"])
        );
        assert_eq!(snap["activities.volume"], false);
        assert_eq!(snap[MIGRATION_VERSION_KEY], CURRENT_MIGRATION_VERSION);
        // Existing pre-Phase-1 backup stays untouched.
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), "original-backup");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn fresh_install_stamps_version_without_backup() {
        let dir = temp_settings_dir("fresh");
        let path = dir.join("settings.json");

        let loaded = Settings::load_from_path(path.clone());
        assert!(!dir.join("settings.json.bak").exists());
        assert_eq!(
            loaded.snapshot()[MIGRATION_VERSION_KEY],
            CURRENT_MIGRATION_VERSION
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn migration_v2_to_v3_sets_oyen_default_and_preserves_custom_coat() {
        let dir = temp_settings_dir("v2_to_v3");
        let path = dir.join("settings.json");
        let v2_default = json!({
            "rosepine.migrationVersion": 2,
            "pet.skin": "rosepine"
        });
        std::fs::write(&path, serde_json::to_string_pretty(&v2_default).unwrap()).unwrap();
        let loaded = Settings::load_from_path(path.clone());
        assert_eq!(loaded.snapshot()["pet.skin"], "oyen");

        let v2_custom = json!({
            "rosepine.migrationVersion": 2,
            "pet.skin": "calico"
        });
        std::fs::write(&path, serde_json::to_string_pretty(&v2_custom).unwrap()).unwrap();
        let loaded_custom = Settings::load_from_path(path);
        assert_eq!(loaded_custom.snapshot()["pet.skin"], "calico");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn legacy_app_data_migration_copies_once_without_overwriting() {
        let root = temp_settings_dir("legacy_copy");
        let legacy = root.join("com.heyyczer.dynamicisland");
        let target = root.join("com.oyenotch.app");
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::write(legacy.join("settings.json"), r#"{"appearance.size":"large"}"#).unwrap();
        std::fs::write(legacy.join("shelf.json"), r#"[]"#).unwrap();

        copy_legacy_dir_if_needed(&legacy, &target);
        assert_eq!(
            std::fs::read_to_string(target.join("settings.json")).unwrap(),
            r#"{"appearance.size":"large"}"#
        );
        assert!(target.join("shelf.json").exists());

        // Subsequent edits in target are never overwritten by legacy files.
        std::fs::write(target.join("settings.json"), r#"{"appearance.size":"small"}"#).unwrap();
        copy_legacy_dir_if_needed(&legacy, &target);
        assert_eq!(
            std::fs::read_to_string(target.join("settings.json")).unwrap(),
            r#"{"appearance.size":"small"}"#
        );

        let _ = std::fs::remove_dir_all(&root);
    }
}
