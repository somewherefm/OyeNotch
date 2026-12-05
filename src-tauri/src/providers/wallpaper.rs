//! Per-monitor Windows wallpaper changer (`wallpaper` provider).
//!
//! Scans a user-selected local folder for supported image files, enumerates
//! active monitors via `IDesktopWallpaper` (`Win32_UI_Shell`), applies
//! wallpapers per-monitor or across all monitors (with `SystemParametersInfoW`
//! fallback), and serves cached thumbnails on demand so the Hub snapshot stays
//! lightweight. Never modifies Windows theme, accent color, or dark mode.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::UNIX_EPOCH;

use base64::Engine;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::Manager;

use super::Provider;
use super::wallpaper_transition::{self, WallpaperTransition};
use crate::hub::Hub;
use crate::settings::Settings;

pub const ID: &str = "wallpaper";
const FOLDER_KEY: &str = "wallpaper.folder";
const TRANSITION_KEY: &str = "wallpaper.transition";
const MAX_ITEMS: usize = 200;
const MAX_THUMB_CACHE: usize = 256;
const MAX_FALLBACK_RAW_BYTES: u64 = 8 * 1024 * 1024;
const THUMB_WIDTH: i32 = 320;
const THUMB_HEIGHT: i32 = 180;

const SUPPORTED_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp", "bmp"];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperMonitor {
    pub id: String,
    pub label: String,
    pub width: i32,
    pub height: i32,
    pub primary: bool,
    pub current_wallpaper: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperItem {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperState {
    pub folder: Option<String>,
    pub monitors: Vec<WallpaperMonitor>,
    pub items: Vec<WallpaperItem>,
    pub error: Option<String>,
}

type ThumbKey = (String, u64, u64);

struct WallpaperCtx {
    hub: Arc<Hub>,
    thumbs: Mutex<HashMap<ThumbKey, String>>,
}

impl WallpaperCtx {
    fn configured_folder(&self) -> Option<String> {
        let settings = self.hub.app().state::<Settings>();
        settings
            .get(FOLDER_KEY)
            .and_then(|v| v.as_str().map(str::trim).map(String::from))
            .filter(|s| !s.is_empty())
    }

    fn configured_transition(&self) -> WallpaperTransition {
        let settings = self.hub.app().state::<Settings>();
        let raw = settings.get(TRANSITION_KEY);
        WallpaperTransition::from_setting(raw.as_ref().and_then(Value::as_str))
    }

    fn refresh(&self) {
        self.refresh_with_override(None);
    }

    fn refresh_with_override(&self, applied: Option<(Option<&str>, &str)>) {
        let folder = self.configured_folder();
        let mut monitors = list_wallpaper_monitors();
        // `IDesktopWallpaper::SetWallpaper` commits asynchronously in Explorer, so an
        // immediate `GetWallpaper` read can still report the previous image. Stamp the
        // newly applied path onto matching monitor(s) right away so the active check
        // never lags one wallpaper behind.
        if let Some((target, path)) = applied {
            apply_monitor_override(&mut monitors, target, path);
        }
        let (items, error) = match folder.as_deref() {
            Some(dir) => match scan_folder(Path::new(dir)) {
                Ok(list) => (list, None),
                Err(err) => (Vec::new(), Some(err)),
            },
            None => (Vec::new(), None),
        };
        let state = WallpaperState {
            folder,
            monitors,
            items,
            error,
        };
        self.hub.publish(ID, &state);
    }

    fn thumbnail_for(&self, raw_path: &str) -> Result<String, String> {
        let folder = self
            .configured_folder()
            .ok_or_else(|| "No wallpaper folder selected".to_string())?;
        let canonical = validate_wallpaper_path(Path::new(&folder), Path::new(raw_path))?;
        let meta = fs::metadata(&canonical).map_err(|e| format!("Cannot read image: {e}"))?;
        let modified_ms = modified_millis(&meta);
        let size = meta.len();
        let key = (canonical.to_string_lossy().to_string(), modified_ms, size);

        if let Some(hit) = self.thumbs.lock().unwrap().get(&key).cloned() {
            return Ok(hit);
        }

        let data_url = generate_thumbnail_data_url(&canonical, size)?;
        let mut cache = self.thumbs.lock().unwrap();
        if cache.len() >= MAX_THUMB_CACHE {
            cache.clear();
        }
        cache.insert(key, data_url.clone());
        Ok(data_url)
    }

    fn apply_wallpaper(
        &self,
        raw_path: &str,
        monitor: Option<&str>,
        transition_override: Option<&str>,
    ) -> Result<(), String> {
        let folder = self
            .configured_folder()
            .ok_or_else(|| "No wallpaper folder selected".to_string())?;
        let canonical = validate_wallpaper_path(Path::new(&folder), Path::new(raw_path))?;
        // Strip Windows extended-length verbatim prefix `\\?\` because some Shell
        // wallpaper routines prefer normal Win32 paths.
        let clean_path = strip_verbatim_prefix(&canonical);
        let target = monitor
            .map(str::trim)
            .filter(|m| !m.is_empty() && !m.eq_ignore_ascii_case("all"));

        let mode = transition_override
            .map(|raw| WallpaperTransition::from_setting(Some(raw)))
            .unwrap_or_else(|| self.configured_transition());
        let generation = wallpaper_transition::next_generation();

        if mode == WallpaperTransition::None {
            set_desktop_wallpaper(&clean_path, target)?;
            self.refresh_with_override(Some((target, &clean_path)));
            return Ok(());
        }

        // Publish the active wallpaper selection immediately so the UI checkmark
        // and rim color extraction feel instant while the desktop reveal plays.
        self.refresh_with_override(Some((target, &clean_path)));
        let owned_target = target.map(String::from);
        std::thread::spawn(move || {
            wallpaper_transition::run_transition_and_apply(
                clean_path,
                owned_target,
                mode,
                generation,
                set_desktop_wallpaper,
            );
        });
        Ok(())
    }
}

#[derive(Default)]
pub struct WallpaperProvider {
    ctx: OnceLock<Arc<WallpaperCtx>>,
}

impl Provider for WallpaperProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let ctx = Arc::new(WallpaperCtx {
            hub,
            thumbs: Mutex::default(),
        });
        let _ = self.ctx.set(ctx.clone());
        // Initial scan off the startup critical path.
        std::thread::spawn(move || {
            ctx.refresh();
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self.ctx.get().ok_or("wallpaper provider not started")?;
        match action {
            "pick_folder" => {
                if let Some(folder) = crate::dialog::pick_folder() {
                    crate::settings::set(
                        ctx.hub.app(),
                        FOLDER_KEY,
                        Value::String(folder.clone()),
                    );
                    ctx.thumbs.lock().unwrap().clear();
                    ctx.refresh();
                    return Ok(Value::String(folder));
                }
                Ok(Value::Null)
            }
            "refresh" => {
                ctx.refresh();
                Ok(Value::Null)
            }
            "thumbnail" => {
                let raw = payload
                    .as_str()
                    .or_else(|| payload.get("path").and_then(Value::as_str))
                    .ok_or("missing path")?;
                let data_url = ctx.thumbnail_for(raw)?;
                Ok(json!({ "dataUrl": data_url }))
            }
            "apply" => {
                let path = payload
                    .get("path")
                    .and_then(Value::as_str)
                    .ok_or("missing path")?;
                let monitor = payload.get("monitor").and_then(Value::as_str);
                let transition = payload.get("transition").and_then(Value::as_str);
                ctx.apply_wallpaper(path, monitor, transition)?;
                Ok(Value::Null)
            }
            "open_folder" => {
                if let Some(folder) = ctx.configured_folder()
                    && Path::new(&folder).is_dir()
                {
                    crate::settings::open_url(&folder);
                }
                Ok(Value::Null)
            }
            _ => Err(format!("{ID}: unknown action '{action}'")),
        }
    }
}

/// Updates `current_wallpaper` on the targeted monitor (or all monitors when
/// `target` is `None`) right after a successful `SetWallpaper` call.
fn apply_monitor_override(monitors: &mut [WallpaperMonitor], target: Option<&str>, path: &str) {
    for mon in monitors.iter_mut() {
        if target.is_none_or(|id| mon.id.eq_ignore_ascii_case(id)) {
            mon.current_wallpaper = Some(path.to_string());
        }
    }
}

/// Returns `true` only for the safe wallpaper image extension allowlist.
pub fn is_supported_wallpaper_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| SUPPORTED_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn image_mime(path: &Path) -> Option<&'static str> {
    match path
        .extension()
        .and_then(|e| e.to_str())?
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => Some("image/jpeg"),
        "png" => Some("image/png"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        _ => None,
    }
}

/// Validates that `candidate` is a non-symlink regular image file residing
/// inside `folder` (prevents traversal or arbitrary filesystem access).
pub fn validate_wallpaper_path(folder: &Path, candidate: &Path) -> Result<PathBuf, String> {
    let meta = fs::symlink_metadata(candidate)
        .map_err(|_| "Wallpaper file no longer exists".to_string())?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err("Only regular image files are allowed".into());
    }
    if !is_supported_wallpaper_extension(candidate) {
        return Err("Unsupported wallpaper image format".into());
    }
    let canon_folder =
        fs::canonicalize(folder).map_err(|_| "Wallpaper folder not found".to_string())?;
    let canon_candidate =
        fs::canonicalize(candidate).map_err(|_| "Wallpaper file not found".to_string())?;
    if !canon_candidate.starts_with(&canon_folder) {
        return Err("Wallpaper file must be inside the selected folder".into());
    }
    Ok(canon_candidate)
}

/// Scans `folder` (non-recursively) for safe wallpaper images, sorted by name.
pub fn scan_folder(folder: &Path) -> Result<Vec<WallpaperItem>, String> {
    if !folder.is_dir() {
        return Err("Selected wallpaper folder does not exist".into());
    }
    let entries = fs::read_dir(folder).map_err(|e| format!("Could not read folder: {e}"))?;
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() || !meta.is_file() {
            continue;
        }
        if !is_supported_wallpaper_extension(&path) {
            continue;
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        items.push(WallpaperItem {
            path: path.to_string_lossy().to_string(),
            name,
            ext,
            size: meta.len(),
            modified_ms: modified_millis(&meta),
        });
    }
    items.sort_by(|a, b| {
        a.name
            .to_ascii_lowercase()
            .cmp(&b.name.to_ascii_lowercase())
            .then_with(|| a.name.cmp(&b.name))
    });
    items.truncate(MAX_ITEMS);
    Ok(items)
}

fn modified_millis(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn strip_verbatim_prefix(path: &Path) -> String {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{stripped}")
    } else if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        raw.into_owned()
    }
}

fn generate_thumbnail_data_url(path: &Path, size: u64) -> Result<String, String> {
    #[cfg(windows)]
    {
        let clean = strip_verbatim_prefix(path);
        if let Some(url) = shell_thumbnail_data_url(&clean) {
            return Ok(url);
        }
    }
    // Fallback for codecs the Shell thumbnailer does not decode (or non-Windows):
    // return raw image data URL up to a safe size cap so Chromium decodes natively.
    if size > MAX_FALLBACK_RAW_BYTES {
        return Err("Image is too large for fallback preview".into());
    }
    let mime = image_mime(path).ok_or_else(|| "Unsupported image format".to_string())?;
    let bytes = fs::read(path).map_err(|e| format!("Could not read image: {e}"))?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

#[cfg(windows)]
fn shell_thumbnail_data_url(path: &str) -> Option<String> {
    let owned = path.to_string();
    std::thread::spawn(move || unsafe { shell_thumbnail_on_sta(&owned) })
        .join()
        .ok()
        .flatten()
}

#[cfg(windows)]
unsafe fn shell_thumbnail_on_sta(path: &str) -> Option<String> {
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, DeleteObject, GetDC,
        GetDIBits, GetObjectW, ReleaseDC,
    };
    use windows::Win32::System::Com::{
        COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize,
    };
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_RESIZETOFIT,
    };
    use windows::core::HSTRING;

    unsafe {
        let co_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let result = (|| -> Option<String> {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()?;
            let hbmp = factory
                .GetImage(
                    SIZE {
                        cx: THUMB_WIDTH,
                        cy: THUMB_HEIGHT,
                    },
                    SIIGBF_RESIZETOFIT | SIIGBF_BIGGERSIZEOK,
                )
                .ok()?;

            let mut bmp = BITMAP::default();
            let got = GetObjectW(
                hbmp.into(),
                size_of::<BITMAP>() as i32,
                Some(&mut bmp as *mut _ as *mut _),
            );
            if got == 0 || bmp.bmWidth <= 0 || bmp.bmHeight <= 0 {
                let _ = DeleteObject(hbmp.into());
                return None;
            }
            let width = bmp.bmWidth as u32;
            let height = bmp.bmHeight as u32;
            let mut bgra = vec![0u8; (width * height * 4) as usize];
            let mut info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: bmp.bmWidth,
                    // Negative height requests a top-down DIB.
                    biHeight: -bmp.bmHeight,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };

            let hdc = GetDC(None);
            let lines = GetDIBits(
                hdc,
                hbmp,
                0,
                height,
                Some(bgra.as_mut_ptr() as *mut _),
                &mut info,
                DIB_RGB_COLORS,
            );
            let _ = ReleaseDC(None, hdc);
            let _ = DeleteObject(hbmp.into());

            if lines == 0 {
                return None;
            }

            // Convert BGRA -> opaque RGB for compact PNG thumbnails.
            let mut rgb = Vec::with_capacity((width * height * 3) as usize);
            for &[b, g, r, _] in bgra.as_chunks::<4>().0 {
                rgb.push(r);
                rgb.push(g);
                rgb.push(b);
            }

            let mut png_bytes = Vec::new();
            {
                let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
                encoder.set_color(png::ColorType::Rgb);
                encoder.set_depth(png::BitDepth::Eight);
                encoder.set_compression(png::Compression::Fast);
                let mut writer = encoder.write_header().ok()?;
                writer.write_image_data(&rgb).ok()?;
            }
            let encoded = base64::engine::general_purpose::STANDARD.encode(png_bytes);
            Some(format!("data:image/png;base64,{encoded}"))
        })();

        if co_hr.is_ok() {
            CoUninitialize();
        }
        result
    }
}

#[cfg(windows)]
fn list_wallpaper_monitors() -> Vec<WallpaperMonitor> {
    std::thread::spawn(move || unsafe { list_monitors_on_sta() })
        .join()
        .ok()
        .unwrap_or_default()
}

#[cfg(not(windows))]
fn list_wallpaper_monitors() -> Vec<WallpaperMonitor> {
    Vec::new()
}

#[cfg(windows)]
unsafe fn list_monitors_on_sta() -> Vec<WallpaperMonitor> {
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
        CoUninitialize,
    };
    use windows::Win32::UI::Shell::{DesktopWallpaper, IDesktopWallpaper};
    use windows::core::PCWSTR;

    unsafe {
        let co_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let friendly_names = crate::display::friendly_monitor_names();

        let monitors = (|| -> Option<Vec<WallpaperMonitor>> {
            let desktop: IDesktopWallpaper =
                CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL).ok()?;
            let count = desktop.GetMonitorDevicePathCount().ok()?;
            let mut out = Vec::new();
            let mut active_idx = 0usize;

            for i in 0..count {
                let Ok(pwstr) = desktop.GetMonitorDevicePathAt(i) else {
                    continue;
                };
                let id = pwstr.to_string().unwrap_or_default();
                let rect = desktop.GetMonitorRECT(PCWSTR(pwstr.0)).ok();
                let current_wallpaper = desktop.GetWallpaper(PCWSTR(pwstr.0)).ok().and_then(|w| {
                    let s = w.to_string().ok();
                    CoTaskMemFree(Some(w.0 as _));
                    s.filter(|p| !p.is_empty())
                });
                CoTaskMemFree(Some(pwstr.0 as _));

                // Skip inactive / disconnected monitor entries reported by IDesktopWallpaper.
                let Some(r) = rect else {
                    continue;
                };
                let width = r.right - r.left;
                let height = r.bottom - r.top;
                if width <= 0 || height <= 0 || id.is_empty() {
                    continue;
                }

                active_idx += 1;
                let primary = r.left == 0 && r.top == 0;
                let friendly = friendly_names
                    .iter()
                    .find(|(dev_path, _)| dev_path.eq_ignore_ascii_case(&id))
                    .and_then(|(_, name)| name.clone());
                let label = match friendly {
                    Some(name) => format!("Display {active_idx} · {name}"),
                    None => format!("Display {active_idx}"),
                };

                out.push(WallpaperMonitor {
                    id,
                    label,
                    width,
                    height,
                    primary,
                    current_wallpaper,
                });
            }
            Some(out)
        })()
        .unwrap_or_default();

        if co_hr.is_ok() {
            CoUninitialize();
        }
        monitors
    }
}

#[cfg(windows)]
fn set_desktop_wallpaper(path: &str, monitor_id: Option<&str>) -> Result<(), String> {
    let owned_path = path.to_string();
    let owned_mon = monitor_id.map(String::from);
    std::thread::spawn(move || unsafe {
        set_wallpaper_on_sta(&owned_path, owned_mon.as_deref())
    })
    .join()
    .map_err(|_| "Wallpaper thread panicked".to_string())?
}

#[cfg(not(windows))]
fn set_desktop_wallpaper(_path: &str, _monitor_id: Option<&str>) -> Result<(), String> {
    Err("Wallpaper changing is only supported on Windows".into())
}

#[cfg(windows)]
unsafe fn set_wallpaper_on_sta(path: &str, monitor_id: Option<&str>) -> Result<(), String> {
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
    };
    use windows::Win32::UI::Shell::{DesktopWallpaper, IDesktopWallpaper};
    use windows::Win32::UI::WindowsAndMessaging::{
        SPI_SETDESKWALLPAPER, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SystemParametersInfoW,
    };
    use windows::core::{HSTRING, PCWSTR};

    unsafe {
        let co_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let h_path = HSTRING::from(path);

        let com_result = (|| -> Result<(), String> {
            let desktop: IDesktopWallpaper =
                CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL)
                    .map_err(|e| format!("IDesktopWallpaper unavailable: {e}"))?;
            match monitor_id {
                Some(id) => {
                    let h_id = HSTRING::from(id);
                    desktop
                        .SetWallpaper(&h_id, &h_path)
                        .map_err(|e| format!("SetWallpaper failed: {e}"))
                }
                None => desktop
                    .SetWallpaper(PCWSTR::null(), &h_path)
                    .map_err(|e| format!("SetWallpaper failed: {e}")),
            }
        })();

        if co_hr.is_ok() {
            CoUninitialize();
        }

        if com_result.is_ok() {
            return Ok(());
        }

        // Fallback to SystemParametersInfoW when IDesktopWallpaper is unavailable
        // (applies to all monitors without touching any other Windows settings).
        let mut wide: Vec<u16> = path.encode_utf16().collect();
        wide.push(0);
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide.as_ptr() as *mut _),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
        .map_err(|e| format!("SystemParametersInfoW failed: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "myisland_wallpaper_{tag}_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn accepts_only_safe_image_extensions() {
        for ok in ["a.jpg", "b.JPEG", "c.png", "d.WeBp", "e.bmp"] {
            assert!(
                is_supported_wallpaper_extension(Path::new(ok)),
                "expected {ok} to be accepted"
            );
        }
        for bad in [
            "a.svg",
            "b.exe",
            "c.gif",
            "d.ico",
            "e.ps1",
            "f.txt",
            "noext",
        ] {
            assert!(
                !is_supported_wallpaper_extension(Path::new(bad)),
                "expected {bad} to be rejected"
            );
        }
    }

    #[test]
    fn validates_path_stays_inside_configured_folder() {
        let root = temp_dir("validate");
        let inside = root.join("walls");
        let outside = root.join("other");
        fs::create_dir_all(&inside).unwrap();
        fs::create_dir_all(&outside).unwrap();

        let good_img = inside.join("sunset.png");
        let bad_ext = inside.join("notes.txt");
        let outside_img = outside.join("secret.png");
        fs::write(&good_img, b"fake").unwrap();
        fs::write(&bad_ext, b"notes").unwrap();
        fs::write(&outside_img, b"secret").unwrap();

        assert!(validate_wallpaper_path(&inside, &good_img).is_ok());
        assert!(validate_wallpaper_path(&inside, &bad_ext).is_err());
        assert!(validate_wallpaper_path(&inside, &outside_img).is_err());
        let traversal = inside.join("..").join("other").join("secret.png");
        assert!(validate_wallpaper_path(&inside, &traversal).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_folder_filters_and_sorts_images() {
        let dir = temp_dir("scan");
        fs::write(dir.join("zeta.jpg"), b"1").unwrap();
        fs::write(dir.join("Alpha.PNG"), b"22").unwrap();
        fs::write(dir.join("beta.webp"), b"333").unwrap();
        fs::write(dir.join("readme.md"), b"skip").unwrap();
        fs::write(dir.join("vector.svg"), b"skip").unwrap();
        fs::create_dir_all(dir.join("nested")).unwrap();

        let items = scan_folder(&dir).unwrap();
        let names: Vec<&str> = items.iter().map(|i| i.name.as_str()).collect();
        assert_eq!(names, vec!["Alpha.PNG", "beta.webp", "zeta.jpg"]);
        assert_eq!(items[0].ext, "png");
        assert_eq!(items[1].ext, "webp");
        assert_eq!(items[2].ext, "jpg");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn overrides_applied_monitor_wallpaper_immediately() {
        let mut monitors = vec![
            WallpaperMonitor {
                id: r"\\?\DISPLAY#MON1".into(),
                label: "Display 1".into(),
                width: 2560,
                height: 1440,
                primary: true,
                current_wallpaper: Some(r"C:\walls\old.jpg".into()),
            },
            WallpaperMonitor {
                id: r"\\?\DISPLAY#MON2".into(),
                label: "Display 2".into(),
                width: 1920,
                height: 1080,
                primary: false,
                current_wallpaper: Some(r"C:\walls\old2.jpg".into()),
            },
        ];

        apply_monitor_override(&mut monitors, Some(r"\\?\display#mon2"), r"C:\walls\new.png");
        assert_eq!(
            monitors[0].current_wallpaper.as_deref(),
            Some(r"C:\walls\old.jpg")
        );
        assert_eq!(
            monitors[1].current_wallpaper.as_deref(),
            Some(r"C:\walls\new.png")
        );

        apply_monitor_override(&mut monitors, None, r"C:\walls\all.webp");
        assert_eq!(
            monitors[0].current_wallpaper.as_deref(),
            Some(r"C:\walls\all.webp")
        );
        assert_eq!(
            monitors[1].current_wallpaper.as_deref(),
            Some(r"C:\walls\all.webp")
        );
    }
}
