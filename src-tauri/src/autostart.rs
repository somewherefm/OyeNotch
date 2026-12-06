//! "Start with Windows". The GitHub build writes the registry Run key
//! (`tauri-plugin-autostart`); inside the Store's MSIX that key is virtualized
//! and Windows never sees it, so the Store edition toggles the package's
//! `StartupTask` instead (declared in `msix/AppxManifest.xml`).

use std::path::Path;

use tauri::AppHandle;

pub fn is_enabled(app: &AppHandle) -> bool {
    imp::is_enabled(app)
}

/// Turn it on or off; returns the resulting state.
pub fn set(app: &AppHandle, enabled: bool) -> Result<bool, String> {
    imp::set(app, enabled)?;
    Ok(is_enabled(app))
}

/// If autostart is already registered in `HKCU\...\Run` but points to a stale
/// or moved executable path (e.g. after switching from a portable/dev build to
/// the installer, or moving a portable folder), re-register it to the current
/// executable. Returns `true` if the entry was repaired.
pub fn repair_stale_path(app: &AppHandle, is_portable: bool) -> bool {
    imp::repair_stale_path(app, is_portable)
}

/// Extract the executable path from a Windows `Run` registry command string.
/// Handles quoted paths (`"C:\...\oyenotch.exe" --flag`) and unquoted paths
/// with optional trailing spaces or arguments (`C:\...\oyenotch.exe `).
fn extract_exe_path(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix('"') {
        if let Some(end) = rest.find('"') {
            return &rest[..end];
        }
        return rest.trim();
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(idx) = lower.find(".exe") {
        return trimmed[..idx + 4].trim();
    }
    trimmed
}

/// Normalize a Windows filesystem path for case-insensitive equality checks.
fn normalize_windows_path(path: &str) -> String {
    let stripped = path.trim().strip_prefix(r"\\?\").unwrap_or(path.trim());
    stripped.replace('/', "\\").to_ascii_lowercase()
}

/// Decide whether an existing `Run` entry should be rewritten to `current_exe`.
///
/// - Same normalized path → no rewrite needed.
/// - Installed build (`!is_portable`) running from a different path than the
///   registered one → always repair to the installed executable.
/// - Portable build (`is_portable`) → repair only if the previously registered
///   executable no longer exists on disk (e.g. the portable folder was moved),
///   avoiding hijacking a working installed copy when testing portable builds.
fn needs_path_repair(
    raw_run_value: &str,
    current_exe: &Path,
    is_portable: bool,
    registered_exists: bool,
) -> bool {
    let registered = extract_exe_path(raw_run_value);
    if registered.is_empty() {
        return true;
    }
    let current = current_exe.to_string_lossy();
    if normalize_windows_path(registered) == normalize_windows_path(&current) {
        return false;
    }
    !is_portable || !registered_exists
}

#[cfg(not(feature = "store"))]
mod imp {
    use std::path::Path;

    use tauri::AppHandle;
    use tauri_plugin_autostart::ManagerExt;

    use super::{extract_exe_path, needs_path_repair};

    fn run_value_name(app: &AppHandle) -> String {
        app.config()
            .product_name
            .clone()
            .unwrap_or_else(|| app.package_info().name.clone())
    }

    #[cfg(windows)]
    fn read_run_entry(app_name: &str) -> Option<String> {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows::Win32::System::Registry::{
            HKEY_CURRENT_USER, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ, RegGetValueW,
        };
        use windows::core::{PCWSTR, w};

        let value_name: Vec<u16> = OsStr::new(app_name)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let subkey = w!(r"Software\Microsoft\Windows\CurrentVersion\Run");
        let flags = RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ;

        let mut bytes: u32 = 0;
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                subkey,
                PCWSTR(value_name.as_ptr()),
                flags,
                None,
                None,
                Some(&mut bytes),
            )
        };
        if status.is_err() || bytes < 2 {
            return None;
        }

        let mut buf = vec![0u16; (bytes as usize).div_ceil(2)];
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                subkey,
                PCWSTR(value_name.as_ptr()),
                flags,
                None,
                Some(buf.as_mut_ptr().cast()),
                Some(&mut bytes),
            )
        };
        if status.is_err() {
            return None;
        }

        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..len]))
    }

    #[cfg(not(windows))]
    fn read_run_entry(_app_name: &str) -> Option<String> {
        None
    }

    pub fn is_enabled(app: &AppHandle) -> bool {
        if !app.autolaunch().is_enabled().unwrap_or(false) {
            return false;
        }
        // On Windows, `auto-launch` only checks that the Run key exists; verify
        // its target executable actually exists on disk so a dead path never
        // falsely displays "Start with Windows" as ON.
        let name = run_value_name(app);
        if let Some(raw) = read_run_entry(&name) {
            let exe = extract_exe_path(&raw);
            return !exe.is_empty() && Path::new(exe).is_file();
        }
        true
    }

    pub fn set(app: &AppHandle, enabled: bool) -> Result<(), String> {
        let launcher = app.autolaunch();
        let result = if enabled {
            launcher.enable()
        } else {
            launcher.disable()
        };
        result.map_err(|e| e.to_string())
    }

    pub fn repair_stale_path(app: &AppHandle, is_portable: bool) -> bool {
        let name = run_value_name(app);
        let Some(raw) = read_run_entry(&name) else {
            return false;
        };
        let Ok(current_exe) = std::env::current_exe() else {
            return false;
        };
        let registered = extract_exe_path(&raw);
        let registered_exists = !registered.is_empty() && Path::new(registered).is_file();
        if !needs_path_repair(&raw, &current_exe, is_portable, registered_exists) {
            return false;
        }
        match set(app, true) {
            Ok(()) => {
                log::info!(
                    "repaired stale autostart entry: '{}' -> '{}'",
                    registered,
                    current_exe.display()
                );
                true
            }
            Err(e) => {
                log::warn!("failed to repair stale autostart entry: {e}");
                false
            }
        }
    }
}

#[cfg(feature = "store")]
mod imp {
    use tauri::AppHandle;
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    use windows::core::HSTRING;

    fn task() -> windows::core::Result<StartupTask> {
        StartupTask::GetAsync(&HSTRING::from(crate::store::STARTUP_TASK_ID))?.join()
    }

    pub fn is_enabled(_app: &AppHandle) -> bool {
        task()
            .and_then(|t| t.State())
            .is_ok_and(|s| s == StartupTaskState::Enabled || s == StartupTaskState::EnabledByPolicy)
    }

    /// Packaged desktop apps get no consent prompt. A task the user turned off
    /// in Task Manager stays off: Windows only lets them turn it back on there.
    pub fn set(_app: &AppHandle, enabled: bool) -> Result<(), String> {
        let task = task().map_err(|e| e.message())?;
        if enabled {
            let state = task
                .RequestEnableAsync()
                .and_then(|op| op.join())
                .map_err(|e| e.message())?;
            if state == StartupTaskState::DisabledByUser {
                return Err("disabledByUser".into());
            }
        } else {
            task.Disable().map_err(|e| e.message())?;
        }
        Ok(())
    }

    pub fn repair_stale_path(_app: &AppHandle, _is_portable: bool) -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_quoted_and_unquoted_run_paths() {
        assert_eq!(
            extract_exe_path(r#""C:\Users\Jane Doe\AppData\Local\OyeNotch\oyenotch.exe" --bg"#),
            r"C:\Users\Jane Doe\AppData\Local\OyeNotch\oyenotch.exe"
        );
        // `auto-launch` writes unquoted paths with a trailing space when there are no args.
        assert_eq!(
            extract_exe_path(r"C:\Users\demo\AppData\Local\OyeNotch\oyenotch.exe "),
            r"C:\Users\demo\AppData\Local\OyeNotch\oyenotch.exe"
        );
        assert_eq!(
            extract_exe_path(r"D:\Portable Apps\OyeNotch\OyeNotch.EXE --minimized"),
            r"D:\Portable Apps\OyeNotch\OyeNotch.EXE"
        );
    }

    #[test]
    fn installed_build_repairs_stale_deleted_or_moved_path() {
        let current = Path::new(r"C:\Users\demo\AppData\Local\OyeNotch\oyenotch.exe");
        let stale = r"C:\Users\demo\projects\old\target\release\oyenotch.exe ";
        assert!(needs_path_repair(stale, current, false, false));
        assert!(needs_path_repair(stale, current, false, true));
    }

    #[test]
    fn matching_path_does_not_trigger_repair() {
        let current = Path::new(r"\\?\C:\Users\demo\AppData\Local\OyeNotch\oyenotch.exe");
        let matching = r#""c:\users\demo\appdata\local\oyenotch\oyenotch.exe""#;
        assert!(!needs_path_repair(matching, current, false, true));
        assert!(!needs_path_repair(matching, current, true, true));
    }

    #[test]
    fn portable_build_repairs_missing_target_but_does_not_hijack_existing_install() {
        let portable = Path::new(r"D:\Tools\OyeNotch\oyenotch.exe");
        let installed = r"C:\Users\demo\AppData\Local\OyeNotch\oyenotch.exe ";
        assert!(!needs_path_repair(installed, portable, true, true));
        assert!(needs_path_repair(installed, portable, true, false));
    }
}
