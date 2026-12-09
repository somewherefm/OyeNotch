//! The island's shelf: files and folders dropped on it, kept by reference
//! (nothing is copied) until you drag them somewhere else or remove them.
//! Persisted in the app data folder as `shelf.json`.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use base64::Engine;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::Manager;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use super::Provider;
use super::activities::{self, Activity, Style};
use crate::hub::Hub;

fn image_media_type(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_string_lossy().to_lowercase();
    Some(match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => return None,
    })
}

fn data_url(path: &Path, media: &str) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    Some(format!(
        "data:{media};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

pub const ID: &str = "shelf";
pub const MAX_ITEMS: usize = 12;
const MAX_THUMB_BYTES: u64 = 4_000_000;
const MAX_CONVERT_INPUT_BYTES: u64 = 35 * 1024 * 1024;
const SHELF_ACCENT: &str = "#c4a7e7";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    path: String,
    name: String,
    is_dir: bool,
    /// Lowercase extension, for the file icon.
    ext: String,
    /// Small pictures: the picture itself, as a data URL.
    thumb: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
struct State {
    items: Vec<Item>,
}

struct Ctx {
    hub: Arc<Hub>,
    file: PathBuf,
    paths: Mutex<Vec<String>>,
    thumbs: Mutex<HashMap<String, Option<String>>>,
}

impl Ctx {
    /// Drops entries whose file was deleted or moved, saves and publishes.
    fn commit(&self) {
        let paths: Vec<String> = {
            let mut paths = self.paths.lock().unwrap();
            paths.retain(|p| Path::new(p).exists());
            paths.truncate(MAX_ITEMS);
            paths.clone()
        };
        if let Some(dir) = self.file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string(&paths) {
            let _ = std::fs::write(&self.file, text);
        }
        let mut thumbs = self.thumbs.lock().unwrap();
        let items = paths
            .iter()
            .map(|p| {
                let path = Path::new(p);
                let thumb = thumbs
                    .entry(p.clone())
                    .or_insert_with(|| {
                        let small =
                            std::fs::metadata(path).is_ok_and(|m| m.len() <= MAX_THUMB_BYTES);
                        image_media_type(path)
                            .filter(|_| small)
                            .and_then(|m| data_url(path, m))
                    })
                    .clone();
                Item {
                    path: p.clone(),
                    name: path
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_else(|| p.clone()),
                    is_dir: path.is_dir(),
                    ext: path
                        .extension()
                        .map(|e| e.to_string_lossy().to_lowercase())
                        .unwrap_or_default(),
                    thumb,
                }
            })
            .collect();
        thumbs.retain(|k, _| paths.contains(k));
        drop(thumbs);
        self.hub.publish(ID, &State { items });
    }
}

#[derive(Default)]
pub struct ShelfProvider {
    ctx: Mutex<Option<Arc<Ctx>>>,
}

static HANDLE: OnceLock<Arc<Ctx>> = OnceLock::new();

/// Stages local file paths onto the Shelf from another provider (e.g. Phone Bridge).
pub fn stage_paths(new: Vec<String>) {
    let Some(ctx) = HANDLE.get() else {
        return;
    };
    {
        let mut paths = ctx.paths.lock().unwrap();
        for p in new.into_iter().rev() {
            paths.retain(|q| !q.eq_ignore_ascii_case(&p));
            paths.insert(0, p);
        }
    }
    ctx.commit();
}

impl Provider for ShelfProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let file = hub
            .app()
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| std::env::temp_dir())
            .join("shelf.json");
        let paths = std::fs::read_to_string(&file)
            .ok()
            .and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok())
            .unwrap_or_default();
        let ctx = Arc::new(Ctx {
            hub,
            file,
            paths: Mutex::new(paths),
            thumbs: Mutex::default(),
        });
        *self.ctx.lock().unwrap() = Some(ctx.clone());
        let _ = HANDLE.set(ctx.clone());
        ctx.commit();
        // Notice files deleted or moved meanwhile.
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(Duration::from_secs(10));
                ctx.commit();
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self
            .ctx
            .lock()
            .unwrap()
            .clone()
            .ok_or("shelf not started")?;
        match action {
            // Newest first; dropping something already there moves it to the front.
            "add" => {
                let new: Vec<String> =
                    serde_json::from_value(payload).map_err(|e| e.to_string())?;
                let mut paths = ctx.paths.lock().unwrap();
                for p in new.into_iter().rev() {
                    paths.retain(|q| !q.eq_ignore_ascii_case(&p));
                    paths.insert(0, p);
                }
            }
            "remove" => {
                let path = payload.as_str().unwrap_or_default();
                ctx.paths.lock().unwrap().retain(|p| p != path);
            }
            "clear" => ctx.paths.lock().unwrap().clear(),
            "open" => {
                if let Some(path) = known(&ctx, &payload) {
                    crate::settings::open_url(&path);
                }
                return Ok(Value::Null);
            }
            // Drag an item out to any app (Explorer, WhatsApp, an e-mail…).
            "drag" => {
                let path = known(&ctx, &payload).ok_or("not on the shelf")?;
                start_drag(ctx.hub.app(), vec![PathBuf::from(path)]);
                return Ok(Value::Null);
            }
            // Phase 10 Drag-to-Notch Action Zones:
            "zip" => {
                let raw: Vec<String> =
                    serde_json::from_value(payload).map_err(|e| e.to_string())?;
                let inputs: Vec<PathBuf> = raw.into_iter().map(PathBuf::from).collect();
                let (out_path, name) = zip_paths(&inputs)?;
                push_action_peek("Archive created", &name, "download");
                return Ok(json!({ "path": out_path.to_string_lossy(), "name": name }));
            }
            "read_image" => {
                let raw = payload.as_str().ok_or("missing path")?;
                let path = Path::new(raw);
                let data_uri = read_image_data_url(path)?;
                return Ok(json!({ "dataUrl": data_uri }));
            }
            "write_converted" => {
                let source_raw = payload["sourcePath"].as_str().ok_or("missing sourcePath")?;
                let format = payload["format"].as_str().ok_or("missing format")?;
                let b64 = payload["dataBase64"].as_str().ok_or("missing dataBase64")?;
                let (out_path, name) = write_converted_image(Path::new(source_raw), format, b64)?;
                push_action_peek("Image converted", &name, "check");
                return Ok(json!({ "path": out_path.to_string_lossy(), "name": name }));
            }
            "copy_paths" => {
                let raw: Vec<String> =
                    serde_json::from_value(payload).map_err(|e| e.to_string())?;
                if raw.is_empty() {
                    return Ok(Value::Null);
                }
                let joined = raw.join("\r\n");
                crate::providers::clipboard::write_text(ctx.hub.app(), &joined)?;
                let sub = if raw.len() == 1 {
                    raw[0].clone()
                } else {
                    format!("{} file paths", raw.len())
                };
                push_action_peek("Copied path", &sub, "copy");
                return Ok(Value::Null);
            }
            "open_with" => {
                let raw = payload.as_str().ok_or("missing path")?;
                open_with_dialog(Path::new(raw))?;
                return Ok(Value::Null);
            }
            "send_to_phone" => {
                if !crate::providers::bridge::is_running() {
                    return Err("Phone Bridge is not running".into());
                }
                let raw: Vec<String> =
                    serde_json::from_value(payload).map_err(|e| e.to_string())?;
                let count = crate::providers::bridge::share_paths(raw)?;
                if count > 0 {
                    let sub = if count == 1 {
                        "1 file ready on Phone Bridge".to_string()
                    } else {
                        format!("{count} files ready on Phone Bridge")
                    };
                    push_action_peek("Shared to Phone", &sub, "upload");
                }
                return Ok(json!({ "count": count }));
            }
            _ => return Err(format!("{ID}: unknown action '{action}'")),
        }
        ctx.commit();
        Ok(Value::Null)
    }
}

/// Only paths that are actually on the shelf can be opened or dragged.
fn known(ctx: &Ctx, payload: &Value) -> Option<String> {
    let path = payload.as_str()?;
    ctx.paths
        .lock()
        .unwrap()
        .iter()
        .find(|p| *p == path)
        .cloned()
}

/// OLE drag & drop has to run on the UI thread, while the mouse button is down.
/// Also used by the clipboard history.
pub(crate) fn start_drag(app: &tauri::AppHandle, paths: Vec<PathBuf>) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(win) = handle.get_webview_window(crate::window::ISLAND_LABEL) else {
            return;
        };
        let image = match paths.as_slice() {
            [one] if image_media_type(one).is_some() => drag::Image::File(one.clone()),
            _ => drag::Image::Raw(vec![]),
        };
        let result = crate::file_drop::outgoing(|| {
            drag::start_drag(
                &win,
                drag::DragItem::Files(paths),
                image,
                |_, _| {},
                drag::Options::default(),
            )
        });
        if let Err(e) = result {
            log::warn!("drag failed: {e}");
        }
    });
}

fn push_action_peek(title: &str, subtitle: &str, icon: &str) {
    let Some(acts) = activities::handle() else {
        return;
    };
    let mut alert = Activity::alert("shelf.action", "api", Duration::from_secs(3));
    alert.title = title.to_string();
    alert.subtitle = Some(subtitle.to_string());
    alert.icon = Some(icon.to_string());
    alert.color = Some(SHELF_ACCENT.to_string());
    alert.priority = 65;
    alert.style = Style::Standard;
    alert.expand = true;
    acts.upsert(alert);
}

/// Validates a path exists and is a regular file (never a symlink).
fn is_regular_non_symlink(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| !m.file_type().is_symlink() && m.is_file())
}

/// Strictly allows only PNG, WebP, or JPG output extensions for image conversion.
pub fn is_valid_convert_format(fmt: &str) -> bool {
    matches!(fmt.to_ascii_lowercase().as_str(), "png" | "webp" | "jpg")
}

/// Generates a non-clashing sibling output path (`stem.ext`, `stem (1).ext`, ...).
/// Never overwrites an existing file.
pub fn unique_output_path(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let clean_stem = if stem.trim().is_empty() { "output" } else { stem.trim() };
    let clean_ext = ext.trim_start_matches('.').to_ascii_lowercase();
    let first = dir.join(format!("{clean_stem}.{clean_ext}"));
    if !first.exists() {
        return first;
    }
    for n in 1..10_000u32 {
        let candidate = dir.join(format!("{clean_stem} ({n}).{clean_ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{clean_stem}-new.{clean_ext}"))
}

fn read_image_data_url(path: &Path) -> Result<String, String> {
    if !is_regular_non_symlink(path) {
        return Err("source is not a regular file".into());
    }
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_CONVERT_INPUT_BYTES {
        return Err("image exceeds 35 MB limit".into());
    }
    let mime = image_media_type(path).ok_or("unsupported image format")?;
    data_url(path, mime).ok_or_else(|| "could not read image".into())
}

fn write_converted_image(
    source_path: &Path,
    format: &str,
    data_base64: &str,
) -> Result<(PathBuf, String), String> {
    if !is_valid_convert_format(format) {
        return Err(format!("unsupported target format '{format}'"));
    }
    if !is_regular_non_symlink(source_path) {
        return Err("source is not a regular file".into());
    }
    let parent = source_path.parent().ok_or("source has no parent folder")?;
    let stem = source_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "image".into());
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.trim())
        .map_err(|e| format!("invalid image payload: {e}"))?;
    if bytes.is_empty() || bytes.len() as u64 > MAX_CONVERT_INPUT_BYTES {
        return Err("converted image payload out of bounds".into());
    }
    let dest = unique_output_path(parent, &stem, format);
    fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    let name = dest
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| format!("{stem}.{format}"));
    Ok((dest, name))
}

/// Compresses one or more local files/folders into a non-clashing sibling `.zip`
/// using the existing `zip = "9"` crate (never deletes/modifies originals, skips
/// symlinks, and normalizes internal archive paths without traversal).
pub fn zip_paths(paths: &[PathBuf]) -> Result<(PathBuf, String), String> {
    if paths.is_empty() {
        return Err("no files to zip".into());
    }
    let first = &paths[0];
    let parent = first.parent().ok_or("missing parent directory")?;
    let base_stem = if paths.len() == 1 {
        first
            .file_stem()
            .or_else(|| first.file_name())
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "archive".into())
    } else {
        "archive".into()
    };

    let dest = unique_output_path(parent, &base_stem, "zip");
    let file = File::create(&dest).map_err(|e| e.to_string())?;
    let mut writer = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let result: Result<(), String> = (|| {
        for item in paths {
            let meta = fs::symlink_metadata(item).map_err(|e| e.to_string())?;
            if meta.file_type().is_symlink() {
                continue;
            }
            let root_name = item
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .filter(|n| !n.is_empty() && !n.contains("..") && !n.contains('/') && !n.contains('\\'))
                .ok_or("invalid entry name")?;
            if meta.is_file() {
                add_file_to_zip(&mut writer, item, &root_name, options)?;
            } else if meta.is_dir() {
                add_dir_to_zip(&mut writer, item, &root_name, options)?;
            }
        }
        writer.finish().map_err(|e| e.to_string())?;
        Ok(())
    })();

    if let Err(e) = result {
        let _ = fs::remove_file(&dest);
        return Err(e);
    }

    let name = dest
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| format!("{base_stem}.zip"));
    Ok((dest, name))
}

fn add_file_to_zip(
    writer: &mut ZipWriter<File>,
    src_path: &Path,
    entry_name: &str,
    options: SimpleFileOptions,
) -> Result<(), String> {
    if entry_name.contains("..") || entry_name.starts_with('/') {
        return Err("unsafe archive path".into());
    }
    writer
        .start_file(entry_name, options)
        .map_err(|e| e.to_string())?;
    let mut src = File::open(src_path).map_err(|e| e.to_string())?;
    io::copy(&mut src, writer).map_err(|e| e.to_string())?;
    Ok(())
}

fn add_dir_to_zip(
    writer: &mut ZipWriter<File>,
    dir: &Path,
    prefix: &str,
    options: SimpleFileOptions,
) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    let mut has_children = false;
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.is_empty() || name.contains("..") || name.contains('/') || name.contains('\\') {
            continue;
        }
        has_children = true;
        let rel = format!("{prefix}/{name}");
        if meta.is_file() {
            add_file_to_zip(writer, &path, &rel, options)?;
        } else if meta.is_dir() {
            add_dir_to_zip(writer, &path, &rel, options)?;
        }
    }
    if !has_children {
        writer
            .add_directory(format!("{prefix}/"), options)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Opens Windows' native "Open With" dialog for a single existing non-symlink file
/// using `SHOpenWithDialog` on a dedicated STA thread (Windows 11's modern picker
/// silently fails when invoked from an MTA worker thread via `ShellExecuteW("openas")`).
#[cfg(windows)]
fn open_with_dialog(path: &Path) -> Result<(), String> {
    use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize};
    use windows::Win32::UI::Shell::{
        OAIF_ALLOW_REGISTRATION, OAIF_EXEC, OPENASINFO, SHOpenWithDialog,
    };
    use windows::core::{HSTRING, PCWSTR};

    if !is_regular_non_symlink(path) {
        return Err("target is not a regular file".into());
    }
    let path_buf = path.to_path_buf();
    std::thread::spawn(move || unsafe {
        let init = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let file = HSTRING::from(path_buf.as_os_str());
        let info = OPENASINFO {
            pcszFile: PCWSTR(file.as_ptr()),
            pcszClass: PCWSTR::null(),
            oaifInFlags: OAIF_ALLOW_REGISTRATION | OAIF_EXEC,
        };
        if let Err(e) = SHOpenWithDialog(None, &info) {
            log::warn!("shelf: SHOpenWithDialog failed: {e}");
        }
        if init.is_ok() {
            CoUninitialize();
        }
    });
    Ok(())
}

#[cfg(not(windows))]
fn open_with_dialog(_: &Path) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn generates_non_clashing_output_paths() {
        let tmp = std::env::temp_dir().join(format!("myisland-shelf-uniq-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let p0 = unique_output_path(&tmp, "photo", "webp");
        assert_eq!(p0.file_name().unwrap(), "photo.webp");
        fs::write(&p0, b"first").unwrap();

        let p1 = unique_output_path(&tmp, "photo", "webp");
        assert_eq!(p1.file_name().unwrap(), "photo (1).webp");
        fs::write(&p1, b"second").unwrap();

        let p2 = unique_output_path(&tmp, "photo", "webp");
        assert_eq!(p2.file_name().unwrap(), "photo (2).webp");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn validates_convert_format_allowlist() {
        assert!(is_valid_convert_format("png"));
        assert!(is_valid_convert_format("WEBP"));
        assert!(is_valid_convert_format("jpg"));
        assert!(!is_valid_convert_format("exe"));
        assert!(!is_valid_convert_format("svg"));
        assert!(!is_valid_convert_format("../png"));
    }

    #[test]
    fn zips_files_and_nested_folders_without_path_traversal() {
        let tmp = std::env::temp_dir().join(format!("myisland-shelf-zip-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let sub = tmp.join("docs").join("nested");
        fs::create_dir_all(&sub).unwrap();

        let f1 = tmp.join("readme.txt");
        let f2 = sub.join("hello.md");
        fs::write(&f1, b"top level").unwrap();
        fs::write(&f2, b"nested content").unwrap();

        let (zip_path, zip_name) = zip_paths(&[f1.clone(), tmp.join("docs")]).unwrap();
        assert_eq!(zip_name, "archive.zip");
        assert!(zip_path.exists());
        // Originals remain intact.
        assert!(f1.exists());
        assert!(f2.exists());

        let mut archive = zip::ZipArchive::new(File::open(&zip_path).unwrap()).unwrap();
        let mut names: Vec<String> = (0..archive.len())
            .map(|i| archive.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        names.sort();
        assert_eq!(names, vec!["docs/nested/hello.md", "readme.txt"]);
        for n in &names {
            assert!(!n.contains(".."));
            assert!(!n.starts_with('/'));
        }

        let mut content = String::new();
        archive
            .by_name("docs/nested/hello.md")
            .unwrap()
            .read_to_string(&mut content)
            .unwrap();
        assert_eq!(content, "nested content");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn open_with_rejects_missing_or_directory_paths() {
        let missing = std::env::temp_dir().join("myisland-nonexistent-open-with.png");
        assert!(open_with_dialog(&missing).is_err());
        assert!(open_with_dialog(&std::env::temp_dir()).is_err());
    }
}
