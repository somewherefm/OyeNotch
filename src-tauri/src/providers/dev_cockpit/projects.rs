//! Read-only discovery of active and recent projects from
//! `~/.gemini/antigravity-cli/{history.jsonl,settings.json}`. Never writes to `~/.gemini`.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

const HISTORY_TAIL_BYTES: u64 = 256 * 1024;
const MAX_RECENT_PROJECTS: usize = 10;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectItem {
    pub path: String,
    pub name: String,
    pub last_used_at: Option<u64>,
    pub source: &'static str,
}

#[derive(Deserialize)]
struct HistoryRow {
    workspace: Option<String>,
    timestamp: Option<u64>,
}

fn cli_root() -> Option<PathBuf> {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(home).join(".gemini").join("antigravity-cli"))
}

fn user_home_norm() -> Option<String> {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(normalize_key(Path::new(&home)))
}

fn normalize_key(path: &Path) -> String {
    path.to_string_lossy()
        .trim()
        .trim_end_matches(['\\', '/'])
        .to_lowercase()
}

fn is_bare_root_or_home(path: &Path, home_norm: Option<&str>) -> bool {
    let norm = normalize_key(path);
    if norm.is_empty() || (norm.len() == 2 && norm.ends_with(':')) || path.parent().is_none() {
        return true;
    }
    home_norm.is_some_and(|h| h == norm)
}

fn folder_name(path: &Path) -> String {
    path.file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

fn read_tail_lines(path: &Path, max_bytes: u64) -> Vec<String> {
    let Ok(mut file) = File::open(path) else {
        return vec![];
    };
    let Ok(meta) = file.metadata() else {
        return vec![];
    };
    let len = meta.len();
    let skip_partial = len > max_bytes;
    if skip_partial && file.seek(SeekFrom::Start(len - max_bytes)).is_err() {
        return vec![];
    }
    let mut reader = BufReader::new(file);
    let mut lines = Vec::new();
    let mut buf = String::new();
    if skip_partial {
        let _ = reader.read_line(&mut buf);
        buf.clear();
    }
    while let Ok(n) = reader.read_line(&mut buf) {
        if n == 0 {
            break;
        }
        let trimmed = buf.trim();
        if !trimmed.is_empty() {
            lines.push(trimmed.to_string());
        }
        buf.clear();
    }
    lines
}

fn collect_projects_from_root(root: &Path, home_norm: Option<&str>) -> Vec<ProjectItem> {
    let mut map: HashMap<String, ProjectItem> = HashMap::new();

    // 1. Recent workspaces from history.jsonl (carry timestamps).
    for line in read_tail_lines(&root.join("history.jsonl"), HISTORY_TAIL_BYTES) {
        let Ok(row) = serde_json::from_str::<HistoryRow>(&line) else {
            continue;
        };
        let Some(ws) = row.workspace.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        let p = Path::new(ws);
        if is_bare_root_or_home(p, home_norm) || !p.is_dir() {
            continue;
        }
        let key = normalize_key(p);
        let ts = row.timestamp;
        map.entry(key)
            .and_modify(|prev| {
                if ts > prev.last_used_at {
                    prev.last_used_at = ts;
                }
            })
            .or_insert_with(|| ProjectItem {
                path: ws.to_string(),
                name: folder_name(p),
                last_used_at: ts,
                source: "history",
            });
    }

    // 2. Trusted workspaces from settings.json (fill remaining slots).
    if let Ok(raw) = std::fs::read_to_string(root.join("settings.json"))
        && let Ok(v) = serde_json::from_str::<Value>(&raw)
        && let Some(list) = v["trustedWorkspaces"].as_array()
    {
        for entry in list {
            let Some(ws) = entry.as_str().map(str::trim).filter(|s| !s.is_empty()) else {
                continue;
            };
            let p = Path::new(ws);
            if is_bare_root_or_home(p, home_norm) || !p.is_dir() {
                continue;
            }
            let key = normalize_key(p);
            map.entry(key).or_insert_with(|| ProjectItem {
                path: ws.to_string(),
                name: folder_name(p),
                last_used_at: None,
                source: "trusted",
            });
        }
    }

    let mut items: Vec<ProjectItem> = map.into_values().collect();
    items.sort_by(|a, b| {
        b.last_used_at
            .cmp(&a.last_used_at)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    items.truncate(MAX_RECENT_PROJECTS);
    items
}

pub fn discover_projects(manual_override: Option<&str>) -> (Option<ProjectItem>, Vec<ProjectItem>) {
    let home_norm = user_home_norm();
    let mut recent = cli_root()
        .filter(|p| p.is_dir())
        .map(|root| collect_projects_from_root(&root, home_norm.as_deref()))
        .unwrap_or_default();

    let manual = manual_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(Path::new)
        .filter(|p| p.is_dir())
        .map(|p| ProjectItem {
            path: p.to_string_lossy().to_string(),
            name: folder_name(p),
            last_used_at: None,
            source: "manual",
        });

    if let Some(m) = &manual {
        let key = normalize_key(Path::new(&m.path));
        if !recent
            .iter()
            .any(|r| normalize_key(Path::new(&r.path)) == key)
        {
            recent.insert(0, m.clone());
            recent.truncate(MAX_RECENT_PROJECTS);
        }
    }

    let active = manual.or_else(|| recent.first().cloned());
    (active, recent)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn merges_history_and_trusted_and_skips_home_and_roots() {
        let base = std::env::temp_dir().join(format!("myisland-proj-test-{}", std::process::id()));
        let proj_a = base.join("alpha-app");
        let proj_b = base.join("beta-lib");
        let cli_dir = base.join("cli");
        let _ = std::fs::create_dir_all(&proj_a);
        let _ = std::fs::create_dir_all(&proj_b);
        let _ = std::fs::create_dir_all(&cli_dir);

        let history = [
            json!({ "workspace": base.to_string_lossy(), "timestamp": 100 }).to_string(),
            json!({ "workspace": proj_a.to_string_lossy(), "timestamp": 200 }).to_string(),
            json!({ "workspace": proj_a.to_string_lossy(), "timestamp": 500 }).to_string(),
        ]
        .join("\n");
        std::fs::write(cli_dir.join("history.jsonl"), history).unwrap();

        let settings = json!({
            "trustedWorkspaces": [
                "C:\\",
                base.to_string_lossy(),
                proj_a.to_string_lossy(),
                proj_b.to_string_lossy()
            ]
        });
        std::fs::write(cli_dir.join("settings.json"), settings.to_string()).unwrap();

        let home_norm = normalize_key(&base);
        let items = collect_projects_from_root(&cli_dir, Some(&home_norm));
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].name, "alpha-app");
        assert_eq!(items[0].last_used_at, Some(500));
        assert_eq!(items[0].source, "history");
        assert_eq!(items[1].name, "beta-lib");
        assert_eq!(items[1].source, "trusted");

        let _ = std::fs::remove_dir_all(base);
    }
}
