//! Strict filename sanitization, collision deduplication, dedicated upload folder
//! resolution, and bounded streaming disk writes for Phone Bridge uploads.
//!
//! Security guarantees:
//! - Strips path separators, `..`, control characters, and Windows reserved device names.
//! - Streams chunks directly to disk (64 KB buffer) and aborts + cleans up immediately
//!   if an upload exceeds `max_bytes` (never buffers entire uploads in RAM).
//! - Never auto-opens or auto-executes received files.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const DEFAULT_MAX_FILE_MB: u64 = 50;
pub const MAX_UPLOADS_PER_SESSION: usize = 50;
const STREAM_BUF_SIZE: usize = 64 * 1024;
const MAX_FILENAME_CHARS: usize = 120;

const WINDOWS_RESERVED_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

#[derive(Debug, PartialEq, Eq)]
pub enum UploadError {
    TooLarge { max_bytes: u64 },
    Io(String),
}

/// Default dedicated folder: `Downloads\OyeNotch Bridge`.
pub fn default_download_dir() -> PathBuf {
    #[cfg(windows)]
    {
        use windows::Win32::System::Com::CoTaskMemFree;
        use windows::Win32::UI::Shell::{FOLDERID_Downloads, KF_FLAG_DEFAULT, SHGetKnownFolderPath};
        let known = unsafe {
            SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None)
                .ok()
                .and_then(|p| {
                    let s = p.to_string().ok().map(PathBuf::from);
                    CoTaskMemFree(Some(p.0 as *const _));
                    s
                })
        };
        if let Some(downloads) = known {
            return downloads.join("OyeNotch Bridge");
        }
    }
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        return PathBuf::from(home).join("Downloads").join("OyeNotch Bridge");
    }
    std::env::temp_dir().join("OyeNotch Bridge")
}

/// Strictly sanitizes an untrusted client filename into a safe single-component Windows filename.
pub fn sanitize_filename(raw: &str) -> String {
    // Take only the last segment after any Unix or Windows path separator.
    let base = raw
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .replace("..", "");

    let mut clean: String = base
        .chars()
        .filter(|&c| {
            !c.is_control()
                && !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
        })
        .collect();

    // Trim leading/trailing whitespace and dots (Windows silently strips trailing dots/spaces).
    clean = clean.trim_matches(|c: char| c.is_whitespace() || c == '.').to_string();

    if clean.is_empty() {
        return "upload.bin".to_string();
    }

    // Split stem and optional extension to preserve extension when capping length or guarding reserved names.
    let (mut stem, ext) = match clean.rfind('.') {
        Some(idx) if idx > 0 && idx < clean.len() - 1 => {
            (clean[..idx].trim_end_matches([' ', '.']).to_string(), Some(clean[idx + 1..].to_string()))
        }
        _ => (clean, None),
    };

    if stem.is_empty() {
        stem = "upload".to_string();
    }

    // Prefix Windows reserved device names (e.g. CON, NUL, COM1, LPT1 — even with extensions like CON.txt).
    let upper = stem.to_ascii_uppercase();
    if WINDOWS_RESERVED_NAMES.contains(&upper.as_str()) {
        stem = format!("_{stem}");
    }

    // Cap total length safely while preserving extension.
    let ext_part = ext
        .filter(|e| !e.is_empty())
        .map(|e| {
            let capped: String = e.chars().take(16).collect();
            format!(".{capped}")
        })
        .unwrap_or_default();
    let max_stem = MAX_FILENAME_CHARS.saturating_sub(ext_part.chars().count()).max(1);
    let capped_stem: String = stem.chars().take(max_stem).collect();
    let final_stem = capped_stem.trim_end_matches([' ', '.']);
    let final_stem = if final_stem.is_empty() { "upload" } else { final_stem };

    format!("{final_stem}{ext_part}")
}

/// Finds a non-clashing destination path strictly inside `dir`.
pub fn unique_dest_path(dir: &Path, safe_name: &str) -> PathBuf {
    let candidate = dir.join(safe_name);
    if !candidate.exists() {
        return candidate;
    }
    let (stem, ext) = match safe_name.rfind('.') {
        Some(idx) if idx > 0 => (&safe_name[..idx], Some(&safe_name[idx..])),
        _ => (safe_name, None),
    };
    for n in 1..10_000u32 {
        let next_name = match ext {
            Some(ext) => format!("{stem} ({n}){ext}"),
            None => format!("{stem} ({n})"),
        };
        let next = dir.join(next_name);
        if !next.exists() {
            return next;
        }
    }
    dir.join(format!("{stem}-overflow"))
}

/// Streams bytes from `reader` straight to disk inside `dir`, enforcing `max_bytes`
/// without buffering the upload in RAM. Deletes partial files on error or overflow.
pub fn stream_upload<R: Read>(
    dir: &Path,
    raw_filename: &str,
    mut reader: R,
    max_bytes: u64,
) -> Result<(PathBuf, String, u64), UploadError> {
    fs::create_dir_all(dir).map_err(|e| UploadError::Io(e.to_string()))?;
    let safe_name = sanitize_filename(raw_filename);
    let dest = unique_dest_path(dir, &safe_name);
    let final_name = dest
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| safe_name.clone());

    // Write to a sibling `.part` file first so incomplete/oversized transfers never leave corrupt files.
    let part = dest.with_extension(format!(
        "{}.part",
        dest.extension().and_then(|e| e.to_str()).unwrap_or("tmp")
    ));
    let mut file = File::create(&part).map_err(|e| UploadError::Io(e.to_string()))?;

    let mut buf = [0u8; STREAM_BUF_SIZE];
    let mut total: u64 = 0;

    loop {
        match reader.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                total = total.saturating_add(n as u64);
                if total > max_bytes {
                    drop(file);
                    let _ = fs::remove_file(&part);
                    return Err(UploadError::TooLarge { max_bytes });
                }
                if let Err(e) = file.write_all(&buf[..n]) {
                    drop(file);
                    let _ = fs::remove_file(&part);
                    return Err(UploadError::Io(e.to_string()));
                }
            }
            Err(e) => {
                drop(file);
                let _ = fs::remove_file(&part);
                return Err(UploadError::Io(e.to_string()));
            }
        }
    }

    if let Err(e) = file.flush() {
        drop(file);
        let _ = fs::remove_file(&part);
        return Err(UploadError::Io(e.to_string()));
    }
    drop(file);

    if let Err(e) = fs::rename(&part, &dest) {
        let _ = fs::remove_file(&part);
        return Err(UploadError::Io(e.to_string()));
    }

    Ok((dest, final_name, total))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn sanitizes_traversal_control_chars_and_windows_reserved_names() {
        assert_eq!(sanitize_filename("../../Windows/System32/cmd.exe"), "cmd.exe");
        assert_eq!(sanitize_filename("..\\..\\secret.txt"), "secret.txt");
        assert_eq!(sanitize_filename("CON"), "_CON");
        assert_eq!(sanitize_filename("con.txt"), "_con.txt");
        assert_eq!(sanitize_filename("NUL.png"), "_NUL.png");
        assert_eq!(sanitize_filename("COM1.log"), "_COM1.log");
        assert_eq!(sanitize_filename("LPT9"), "_LPT9");
        assert_eq!(sanitize_filename("bad<>:\"|?*\x00name.pdf "), "badname.pdf");
        assert_eq!(sanitize_filename("...   ..."), "upload.bin");
        assert_eq!(sanitize_filename("vacation photo.jpg"), "vacation photo.jpg");
    }

    #[test]
    fn streams_within_limit_and_rejects_oversized_without_leaving_partial_files() {
        let tmp = std::env::temp_dir().join(format!(
            "myisland-bridge-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&tmp);

        // Within limit succeeds and deduplicates collisions.
        let (p1, n1, len1) =
            stream_upload(&tmp, "note.txt", Cursor::new(b"hello world"), 64).unwrap();
        assert_eq!(n1, "note.txt");
        assert_eq!(len1, 11);
        assert!(p1.exists());

        let (p2, n2, _) = stream_upload(&tmp, "note.txt", Cursor::new(b"second"), 64).unwrap();
        assert_eq!(n2, "note (1).txt");
        assert!(p2.exists());

        // Oversized upload aborts and cleans up any partial file.
        let big = vec![b'A'; 128];
        let err = stream_upload(&tmp, "huge.bin", Cursor::new(big), 64).unwrap_err();
        assert_eq!(err, UploadError::TooLarge { max_bytes: 64 });
        assert!(!tmp.join("huge.bin").exists());
        assert!(!tmp.join("huge.bin.part").exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
