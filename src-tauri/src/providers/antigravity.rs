//! Google Antigravity CLI (`agy`) integration:
//! - Live account quota via the first-party `agy usage --json` command on a dedicated
//!   background thread (never blocks session polling, runs with `CREATE_NO_WINDOW` and
//!   closed stdin).
//! - Persists the last successful quota reading + timestamp (`antigravity-quota.json`)
//!   so the UI shows it explicitly labelled `"as of HH:MM"` while fetching or offline.
//! - Read-only CLI telemetry from `~/.gemini/antigravity-cli/` (`history.jsonl`,
//!   `settings.json`, `brain/<id>/.system_generated/logs/transcript.jsonl`, and
//!   `conversations/<id>.db-wal`) plus `processes_named("agy")`. Never writes to `~/.gemini`.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant, UNIX_EPOCH};

use chrono::{DateTime, Local, TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::Manager;

use super::{Provider, now_ms};
use crate::hub::Hub;
use crate::settings::Settings;

/// Quota poll cadence while `agy` CLI is actively running.
const QUOTA_ACTIVE_POLL: Duration = Duration::from_secs(120);
/// Quota poll cadence while `agy` CLI is idle.
const QUOTA_IDLE_POLL: Duration = Duration::from_secs(300);
/// Fast local CLI session poll cadence while `agy` is running (pure file reads).
const CLI_ACTIVE_POLL: Duration = Duration::from_secs(3);
/// Slow local CLI session poll cadence when `agy` is not running.
const CLI_IDLE_POLL: Duration = Duration::from_secs(15);
/// Timeout for a single `agy usage --json` subprocess call.
const USAGE_CMD_TIMEOUT: Duration = Duration::from_secs(25);
/// Minimum gap between on-demand `refreshLimits` triggers.
const MANUAL_REFRESH_MIN_GAP: Duration = Duration::from_secs(30);
/// How long a freshly-detected quota reset flag stays set for peek notifications.
const LIMITS_RESET_VISIBLE_MS: u64 = 12_000;
/// Unclosed CLI turns older than this drop from `working` to `idle` so crashes never stick.
const CLI_WORKING_TIMEOUT_MS: u64 = 5 * 60_000;
/// Finished CLI turns stay `done` for this long before dropping to `idle`.
const CLI_DONE_WINDOW_MS: u64 = 10 * 60_000;
/// Tail size read from `history.jsonl` and `transcript.jsonl` for session state.
const HISTORY_TAIL_BYTES: u64 = 256 * 1024;
const TRANSCRIPT_TAIL_BYTES: u64 = 192 * 1024;

/// Optional custom `agy.exe` path (`null` for auto-detected default install).
const CLI_EXE_KEY: &str = "agents.antigravityCliExe";
const QUOTA_CACHE_FILE: &str = "antigravity-quota.json";

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LimitItem {
    id: String,
    label: String,
    window: String,
    used_pct: f64,
    resets_at: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CachedQuota {
    limits: Vec<LimitItem>,
    updated_at: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct CliActivity {
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    arg: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CliSession {
    id: String,
    project: String,
    cwd: Option<String>,
    status: &'static str,
    activity: Option<CliActivity>,
    turn_started_at: Option<u64>,
    finished_at: Option<u64>,
    last_event_at: u64,
    model: Option<String>,
    context_used: Option<u64>,
    context_window: Option<u64>,
    context_pct: Option<f64>,
    context_compacted_at: Option<u64>,
    summary: Option<String>,
    prompt: Option<String>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct TokenTotals {
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
    messages: u64,
}

#[derive(Default)]
struct CachedTodayFile {
    day_key: String,
    len: u64,
    mtime_ms: u64,
    totals: TokenTotals,
}

#[derive(Clone, Debug, Default)]
struct QuotaSnapshot {
    connected: bool,
    fetching: bool,
    limits: Vec<LimitItem>,
    quota_updated_at: Option<u64>,
    quota_stale: bool,
    error: Option<&'static str>,
}

#[derive(Default)]
struct QuotaState {
    cached_quota: Option<CachedQuota>,
    quota_loaded: bool,
    limits_reset_at: Option<u64>,
    last_manual_refresh: Option<Instant>,
    refresh_requested: bool,
    snapshot: QuotaSnapshot,
}

/// Default per-user `agy.exe` CLI install path.
fn default_cli_executable() -> PathBuf {
    PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default())
        .join("agy")
        .join("bin")
        .join("agy.exe")
}

/// Rejects in-place updater backups (e.g. `agy.exe.<ts>.old`) reported by
/// `QueryFullProcessImageNameW` for a long-running process, preferring the live
/// sibling `agy.exe` in the same folder when present.
fn normalize_running_cli_exe(running: PathBuf) -> Option<PathBuf> {
    let is_agy_exe = running
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("agy.exe"));
    if is_agy_exe && running.is_file() {
        return Some(running);
    }
    let sibling = running.parent()?.join("agy.exe");
    sibling.is_file().then_some(sibling)
}

/// Resolves `agy.exe`: user setting → default install → `PATH` → running `agy` process.
fn cli_executable(hub: &Hub) -> PathBuf {
    if let Some(custom) = hub
        .app()
        .state::<Settings>()
        .get(CLI_EXE_KEY)
        .and_then(|v| {
            v.as_str()
                .filter(|s| !s.trim().is_empty())
                .map(PathBuf::from)
        })
    {
        return custom;
    }
    let default = default_cli_executable();
    if default.is_file() {
        return default;
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join("agy.exe");
            if candidate.is_file() {
                return candidate;
            }
        }
    }
    if let Some(running) = super::process::find_exe("agy").and_then(normalize_running_cli_exe) {
        return running;
    }
    default
}

fn quota_cache_path(hub: &Hub) -> PathBuf {
    hub.app()
        .path()
        .app_config_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
        .join(QUOTA_CACHE_FILE)
}

fn load_cached_quota(path: &Path) -> Option<CachedQuota> {
    let raw = std::fs::read_to_string(path).ok()?;
    let cached: CachedQuota = serde_json::from_str(&raw).ok()?;
    (!cached.limits.is_empty() && cached.updated_at > 0).then_some(cached)
}

fn save_cached_quota(path: &Path, cached: &CachedQuota) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cached) {
        let _ = std::fs::write(path, json);
    }
}

/// Antigravity telemetry root folders (`~/.gemini/antigravity-{cli,,ide}`) filtered by `surface`.
fn surface_roots(surface: &str) -> Vec<PathBuf> {
    let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) else {
        return vec![];
    };
    let gemini = PathBuf::from(home).join(".gemini");
    match surface {
        "cli" => vec![gemini.join("antigravity-cli")],
        "app" => vec![gemini.join("antigravity"), gemini.join("antigravity-ide")],
        _ => vec![
            gemini.join("antigravity-cli"),
            gemini.join("antigravity"),
            gemini.join("antigravity-ide"),
        ],
    }
}

fn is_antigravity_running(surface: &str) -> bool {
    let cli = !super::process::processes_named("agy").is_empty();
    let app = !super::process::processes_named("antigravity").is_empty();
    match surface {
        "cli" => cli,
        "app" => app,
        _ => cli || app,
    }
}

/// Parses `agy usage --json` output into ordered `LimitItem`s (`5h` before `weekly`).
fn parse_cli_usage_json(raw: &str) -> Vec<LimitItem> {
    let Ok(payload) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}').trim())
    else {
        return vec![];
    };
    let Some(groups) = payload
        .pointer("/command/data/groups")
        .and_then(Value::as_array)
    else {
        return vec![];
    };

    let mut limits = Vec::new();
    for (i, group) in groups.iter().take(8).enumerate() {
        let label = group["name"]
            .as_str()
            .or_else(|| group["displayName"].as_str())
            .unwrap_or("Antigravity")
            .to_string();
        let Some(buckets) = group["buckets"].as_array() else {
            continue;
        };

        let mut group_items = Vec::new();
        for bucket in buckets.iter().take(8) {
            let Some(remaining) = bucket["remaining_fraction"]
                .as_f64()
                .or_else(|| bucket["remainingFraction"].as_f64())
                .filter(|r| (0.0..=1.0).contains(r))
            else {
                continue;
            };
            let window = bucket["window"].as_str().unwrap_or("quota").to_string();
            let id = bucket["id"]
                .as_str()
                .filter(|s| !s.is_empty())
                .map(String::from)
                .unwrap_or_else(|| format!("antigravity-{i}-{window}"));
            let resets_at = bucket["reset_time"]
                .as_str()
                .or_else(|| bucket["resetTime"].as_str())
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|d| d.timestamp_millis())
                // `agy usage` emits `1970-01-01T00:00:00Z` for untouched 100%-remaining buckets.
                .filter(|&ms| ms > 0);
            group_items.push(LimitItem {
                id,
                label: label.clone(),
                window,
                used_pct: ((1.0 - remaining) * 100.0).clamp(0.0, 100.0),
                resets_at,
            });
        }
        // Order `5h` before `weekly` inside each group so session limits appear first.
        group_items.sort_by_key(|item| match item.window.as_str() {
            "5h" => 0,
            "weekly" => 1,
            _ => 2,
        });
        limits.extend(group_items);
    }
    limits
}

/// Runs `agy.exe usage --json` with closed stdin, no console window, and a strict timeout.
fn fetch_cli_quota(exe: &Path) -> Option<Vec<LimitItem>> {
    use std::process::{Command, Stdio};

    if !exe.is_file() {
        return None;
    }

    let mut cmd = Command::new(exe);
    cmd.args(["usage", "--json"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd.spawn().ok()?;
    // Drain stdout on a reader thread while waiting so a >4 KiB payload can never
    // fill Windows' anonymous pipe buffer and deadlock `try_wait()`.
    let stdout_handle = child.stdout.take().map(|stdout| {
        std::thread::spawn(move || {
            let mut buf = String::new();
            let _ = stdout.take(512 * 1024).read_to_string(&mut buf);
            buf
        })
    });

    let started = Instant::now();
    let succeeded = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if started.elapsed() < USAGE_CMD_TIMEOUT => {
                std::thread::sleep(Duration::from_millis(120));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };

    let output = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    if !succeeded {
        return None;
    }
    let limits = parse_cli_usage_json(&output);
    (!limits.is_empty()).then_some(limits)
}

/// Detects whether any previously used limit bucket just rolled over / reset.
fn detect_limits_reset(prev: &[LimitItem], next: &[LimitItem]) -> bool {
    next.iter().any(|cur| {
        prev.iter().find(|p| p.id == cur.id).is_some_and(|old| {
            let dropped = old.used_pct >= 5.0 && old.used_pct - cur.used_pct >= 10.0;
            let rolled = match (old.resets_at, cur.resets_at) {
                (Some(a), Some(b)) => b > a + 60_000 && cur.used_pct + 1.0 < old.used_pct,
                _ => false,
            };
            dropped || rolled
        })
    })
}

// ---------------------------------------------------------------------------
// Antigravity CLI (`~/.gemini/antigravity-cli/`) read-only telemetry
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HistoryEntry {
    conversation_id: Option<String>,
    workspace: Option<String>,
    display: Option<String>,
    timestamp: Option<u64>,
}

struct HistorySummary {
    workspace: Option<String>,
    prompt: Option<String>,
    timestamp: u64,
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

fn file_mtime_ms(path: &Path) -> Option<u64> {
    let m = std::fs::metadata(path).ok()?.modified().ok()?;
    m.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

fn read_cli_settings_model(root: &Path) -> Option<String> {
    let raw = std::fs::read_to_string(root.join("settings.json")).ok()?;
    let v: Value = serde_json::from_str(&raw).ok()?;
    v["model"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
}

fn parse_history(root: &Path) -> HashMap<String, HistorySummary> {
    let mut map: HashMap<String, HistorySummary> = HashMap::new();
    for line in read_tail_lines(&root.join("history.jsonl"), HISTORY_TAIL_BYTES) {
        let Ok(entry) = serde_json::from_str::<HistoryEntry>(&line) else {
            continue;
        };
        let Some(id) = entry.conversation_id.filter(|s| !s.is_empty()) else {
            continue;
        };
        let ts = entry.timestamp.unwrap_or(0);
        let prompt = entry
            .display
            .as_deref()
            .and_then(|s| clean_preview(s, 100));
        let workspace = entry
            .workspace
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let replace = map.get(&id).is_none_or(|prev| ts >= prev.timestamp);
        if replace {
            let prev = map.get(&id);
            map.insert(
                id,
                HistorySummary {
                    workspace: workspace.or_else(|| prev.and_then(|p| p.workspace.clone())),
                    prompt: prompt.or_else(|| prev.and_then(|p| p.prompt.clone())),
                    timestamp: ts,
                },
            );
        }
    }
    map
}

fn parse_rfc3339_ms(s: &str) -> Option<u64> {
    DateTime::parse_from_rfc3339(s)
        .ok()
        .and_then(|d| u64::try_from(d.timestamp_millis()).ok())
}

fn clean_preview(raw: &str, max_chars: usize) -> Option<String> {
    let line = raw
        .lines()
        .map(str::trim)
        .find(|l| {
            !l.is_empty()
                && !l.starts_with("<USER_REQUEST>")
                && !l.starts_with("</USER_REQUEST>")
        })
        .unwrap_or("")
        .trim_start_matches("# ")
        .trim_start_matches("## ")
        .trim_start_matches("- ")
        .trim();
    if line.is_empty() {
        return None;
    }
    let collapsed: String = line.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return None;
    }
    let mut out: String = collapsed.chars().take(max_chars).collect();
    if collapsed.chars().count() > max_chars {
        out.push('…');
    }
    Some(out)
}

fn project_name(cwd: &str) -> String {
    Path::new(cwd)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| cwd.to_string())
}

fn unquote_arg(v: &Value) -> Option<String> {
    let raw = v.as_str()?.trim();
    let unquoted = serde_json::from_str::<String>(raw).unwrap_or_else(|_| raw.to_string());
    let trimmed = unquoted.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

fn file_basename(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| path.to_string())
}

fn map_tool_call(tc: &Value) -> CliActivity {
    let name = tc["name"].as_str().unwrap_or("");
    let args = &tc["args"];
    match name {
        "read_file" => CliActivity {
            kind: "read",
            arg: args.get("Path").and_then(unquote_arg).map(|p| file_basename(&p)),
        },
        "edit_file" => CliActivity {
            kind: "edit",
            arg: args.get("Path").and_then(unquote_arg).map(|p| file_basename(&p)),
        },
        "write_file" => CliActivity {
            kind: "write",
            arg: args.get("Path").and_then(unquote_arg).map(|p| file_basename(&p)),
        },
        "run_command" => {
            let label = args
                .get("toolSummary")
                .and_then(unquote_arg)
                .or_else(|| {
                    args.get("CommandLine")
                        .and_then(unquote_arg)
                        .and_then(|c| clean_preview(&c, 42))
                });
            CliActivity {
                kind: "run",
                arg: label,
            }
        }
        "search_web" => CliActivity {
            kind: "webSearch",
            arg: args
                .get("query")
                .and_then(unquote_arg)
                .and_then(|q| clean_preview(&q, 40)),
        },
        "grep_search" => CliActivity {
            kind: "grep",
            arg: args
                .get("Query")
                .and_then(unquote_arg)
                .and_then(|q| clean_preview(&q, 40)),
        },
        "find_by_name" | "list_dir" => CliActivity {
            kind: "glob",
            arg: args
                .get("Pattern")
                .or_else(|| args.get("DirectoryPath"))
                .and_then(unquote_arg)
                .map(|p| file_basename(&p)),
        },
        "invoke_subagent" | "run_workflow" => CliActivity {
            kind: "subagent",
            arg: args
                .get("Role")
                .or_else(|| args.get("Description"))
                .and_then(unquote_arg)
                .and_then(|s| clean_preview(&s, 40)),
        },
        "" => CliActivity {
            kind: "thinking",
            arg: None,
        },
        other => CliActivity {
            kind: "tool",
            arg: Some(other.to_string()),
        },
    }
}

struct ParsedTranscript {
    turn_started_at: Option<u64>,
    finished_at: Option<u64>,
    last_event_at: u64,
    model: Option<String>,
    context_used: Option<u64>,
    context_window: Option<u64>,
    context_pct: Option<f64>,
    context_compacted_at: Option<u64>,
    activity: Option<CliActivity>,
    summary: Option<String>,
    prompt: Option<String>,
    turn_open: bool,
}

fn parse_transcript_lines(lines: &[String]) -> Option<ParsedTranscript> {
    let mut turn_started_at = None;
    let mut finished_at = None;
    let mut last_event_at = 0u64;
    let mut model = None;
    let mut prev_context_used: Option<u64> = None;
    let mut context_used: Option<u64> = None;
    let mut context_compacted_at: Option<u64> = None;
    let mut activity = None;
    let mut summary = None;
    let mut prompt = None;
    let mut turn_open = false;
    let mut saw_any = false;

    for line in lines {
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let entry_type = v["type"].as_str().unwrap_or("");
        let status = v["status"].as_str().unwrap_or("");
        let created_at = v["created_at"].as_str().and_then(parse_rfc3339_ms);
        if let Some(ts) = created_at {
            last_event_at = last_event_at.max(ts);
        }
        saw_any = true;

        match entry_type {
            "USER_INPUT" => {
                turn_started_at = created_at.or(turn_started_at);
                turn_open = true;
                finished_at = None;
                summary = None;
                activity = Some(CliActivity {
                    kind: "thinking",
                    arg: None,
                });
                if let Some(text) = v["content"].as_str().and_then(|c| clean_preview(c, 100)) {
                    prompt = Some(text);
                }
            }
            "PLANNER_RESPONSE" => {
                if let Some(m) = v["model"].as_str().filter(|s| !s.is_empty()) {
                    model = Some(m.to_string());
                }
                let turn_ctx = v["input_tokens"]
                    .as_u64()
                    .unwrap_or(0)
                    .saturating_add(v["cache_read_tokens"].as_u64().unwrap_or(0));
                if turn_ctx > 0 {
                    if super::agy_hooks::is_compaction_drop(prev_context_used, turn_ctx) {
                        context_compacted_at = created_at.or(Some(last_event_at));
                    }
                    prev_context_used = Some(turn_ctx);
                    context_used = Some(turn_ctx);
                }
                let tools = v["tool_calls"].as_array();
                let has_tools = tools.is_some_and(|t| !t.is_empty());
                if has_tools {
                    turn_open = true;
                    finished_at = None;
                    if let Some(last_tc) = tools.and_then(|t| t.last()) {
                        activity = Some(map_tool_call(last_tc));
                    }
                } else if status == "DONE" {
                    turn_open = false;
                    finished_at = created_at.or(Some(last_event_at));
                    activity = None;
                    if let Some(c) = v["content"].as_str().and_then(|s| clean_preview(s, 110)) {
                        summary = Some(c);
                    }
                }
            }
            "GENERIC" if status == "RUNNING" => {
                turn_open = true;
                finished_at = None;
            }
            other if other.contains("COMPACT") => {
                context_compacted_at = created_at.or(Some(last_event_at));
            }
            _ => {}
        }
    }

    let (context_window, context_pct) = match context_used {
        Some(used) => {
            let win = super::agy_hooks::infer_context_window(model.as_deref(), used);
            (Some(win), super::agy_hooks::compute_context_pct(used, win))
        }
        None => (None, None),
    };

    saw_any.then_some(ParsedTranscript {
        turn_started_at,
        finished_at,
        last_event_at,
        model,
        context_used,
        context_window,
        context_pct,
        context_compacted_at,
        activity,
        summary,
        prompt,
        turn_open,
    })
}

fn local_midnight_ms() -> (String, u64) {
    let now_local = Local::now();
    let date = now_local.date_naive();
    let day_key = date.format("%Y-%m-%d").to_string();
    let midnight = date
        .and_hms_opt(0, 0, 0)
        .and_then(|ndt| Local.from_local_datetime(&ndt).earliest())
        .map(|dt| dt.timestamp_millis().max(0) as u64)
        .unwrap_or(0);
    (day_key, midnight)
}

fn sum_transcript_tokens_since(path: &Path, since_ms: u64) -> TokenTotals {
    let Ok(file) = File::open(path) else {
        return TokenTotals::default();
    };
    let reader = BufReader::new(file);
    let mut totals = TokenTotals::default();
    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("\"PLANNER_RESPONSE\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if v["type"].as_str() != Some("PLANNER_RESPONSE") {
            continue;
        }
        let Some(ts) = v["created_at"].as_str().and_then(parse_rfc3339_ms) else {
            continue;
        };
        if ts < since_ms {
            continue;
        }
        let input = v["input_tokens"].as_u64().unwrap_or(0);
        let output = v["output_tokens"].as_u64().unwrap_or(0);
        let cache_read = v["cache_read_tokens"].as_u64().unwrap_or(0);
        totals.input += input;
        totals.output += output;
        totals.cache_read += cache_read;
        totals.messages += 1;
    }
    totals
}

fn collect_today_tokens(
    root: &Path,
    cache: &mut HashMap<PathBuf, CachedTodayFile>,
) -> Option<TokenTotals> {
    let brain_dir = root.join("brain");
    let Ok(entries) = std::fs::read_dir(&brain_dir) else {
        return None;
    };
    let (day_key, midnight_ms) = local_midnight_ms();
    let mut combined = TokenTotals::default();

    for entry in entries.flatten() {
        let transcript = entry
            .path()
            .join(".system_generated")
            .join("logs")
            .join("transcript.jsonl");
        let Ok(meta) = std::fs::metadata(&transcript) else {
            continue;
        };
        let mtime_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        if mtime_ms < midnight_ms {
            continue;
        }
        let len = meta.len();
        let totals = match cache.get(&transcript) {
            Some(c) if c.day_key == day_key && c.len == len && c.mtime_ms == mtime_ms => c.totals,
            _ => {
                let fresh = sum_transcript_tokens_since(&transcript, midnight_ms);
                cache.insert(
                    transcript,
                    CachedTodayFile {
                        day_key: day_key.clone(),
                        len,
                        mtime_ms,
                        totals: fresh,
                    },
                );
                fresh
            }
        };
        combined.input += totals.input;
        combined.output += totals.output;
        combined.cache_read += totals.cache_read;
        combined.cache_write += totals.cache_write;
        combined.messages += totals.messages;
    }

    (combined.messages > 0).then_some(combined)
}

struct CliSnapshot {
    available: bool,
    running: bool,
    model: Option<String>,
    sessions: Vec<CliSession>,
    tokens_today: Option<TokenTotals>,
}

fn read_cli_snapshot(
    surface: &str,
    token_cache: &mut HashMap<PathBuf, CachedTodayFile>,
) -> CliSnapshot {
    let running = is_antigravity_running(surface);
    let roots: Vec<PathBuf> = surface_roots(surface)
        .into_iter()
        .filter(|p| p.is_dir())
        .collect();
    if roots.is_empty() {
        return CliSnapshot {
            available: running,
            running,
            model: None,
            sessions: vec![],
            tokens_today: None,
        };
    }

    let now = now_ms();
    let mut configured_model = None;
    let mut history: HashMap<String, HistorySummary> = HashMap::new();
    let mut candidates: HashMap<String, (PathBuf, u64)> = HashMap::new();

    for root in &roots {
        if configured_model.is_none() {
            configured_model = read_cli_settings_model(root);
        }
        for (id, h) in parse_history(root) {
            let ts = h.timestamp;
            history
                .entry(id.clone())
                .and_modify(|prev| {
                    if ts >= prev.timestamp {
                        prev.timestamp = ts;
                        if h.workspace.is_some() {
                            prev.workspace = h.workspace.clone();
                        }
                        if h.prompt.is_some() {
                            prev.prompt = h.prompt.clone();
                        }
                    }
                })
                .or_insert(h);
            candidates
                .entry(id)
                .and_modify(|(prev_root, prev_ts)| {
                    if ts > *prev_ts {
                        *prev_root = root.clone();
                        *prev_ts = ts;
                    }
                })
                .or_insert_with(|| (root.clone(), ts));
        }
        if let Ok(entries) = std::fs::read_dir(root.join("brain")) {
            for entry in entries.flatten() {
                let id = entry.file_name().to_string_lossy().to_string();
                let transcript = entry
                    .path()
                    .join(".system_generated")
                    .join("logs")
                    .join("transcript.jsonl");
                if let Some(mt) = file_mtime_ms(&transcript) {
                    candidates
                        .entry(id)
                        .and_modify(|(prev_root, prev_ts)| {
                            if mt > *prev_ts {
                                *prev_root = root.clone();
                                *prev_ts = mt;
                            }
                        })
                        .or_insert_with(|| (root.clone(), mt));
                }
            }
        }
    }

    let mut ranked: Vec<(String, PathBuf, u64)> = candidates
        .into_iter()
        .map(|(id, (root, ts))| (id, root, ts))
        .collect();
    ranked.sort_by_key(|a| std::cmp::Reverse(a.2));
    ranked.truncate(6);

    let mut sessions = Vec::new();
    for (id, root, hist_ts) in ranked {
        let hist = history.get(&id);
        let transcript_path = root
            .join("brain")
            .join(&id)
            .join(".system_generated")
            .join("logs")
            .join("transcript.jsonl");
        let wal_path = root.join("conversations").join(format!("{id}.db-wal"));
        let transcript_mtime = file_mtime_ms(&transcript_path).unwrap_or(0);
        let wal_mtime = file_mtime_ms(&wal_path).unwrap_or(0);
        let parsed =
            parse_transcript_lines(&read_tail_lines(&transcript_path, TRANSCRIPT_TAIL_BYTES));

        let last_event_at = parsed
            .as_ref()
            .map(|p| p.last_event_at)
            .unwrap_or(0)
            .max(transcript_mtime)
            .max(hist_ts);
        if last_event_at == 0 {
            continue;
        }
        let fresh_at = last_event_at.max(wal_mtime);

        let (
            status,
            activity,
            turn_started_at,
            finished_at,
            summary,
            model,
            prompt,
            context_used,
            context_window,
            context_pct,
            context_compacted_at,
        ) = if let Some(p) = parsed {
            let status = if p.turn_open {
                if running && now.saturating_sub(fresh_at) < CLI_WORKING_TIMEOUT_MS {
                    "working"
                } else {
                    "idle"
                }
            } else if let Some(fin) = p.finished_at {
                if now.saturating_sub(fin) < CLI_DONE_WINDOW_MS {
                    "done"
                } else {
                    "idle"
                }
            } else {
                "idle"
            };
            (
                status,
                if status == "working" { p.activity } else { None },
                p.turn_started_at.or(Some(hist_ts).filter(|&t| t > 0)),
                p.finished_at,
                p.summary,
                p.model,
                hist.and_then(|h| h.prompt.clone()).or(p.prompt),
                p.context_used,
                p.context_window,
                p.context_pct,
                p.context_compacted_at,
            )
        } else {
            (
                "idle",
                None,
                None,
                None,
                None,
                None,
                hist.and_then(|h| h.prompt.clone()),
                None,
                None,
                None,
                None,
            )
        };

        let cwd = hist.and_then(|h| h.workspace.clone());
        let project = cwd
            .as_deref()
            .map(project_name)
            .unwrap_or_else(|| "Antigravity CLI".to_string());

        sessions.push(CliSession {
            id,
            project,
            cwd,
            status,
            activity,
            turn_started_at,
            finished_at,
            last_event_at,
            model,
            context_used,
            context_window,
            context_pct,
            context_compacted_at,
            summary,
            prompt,
        });
    }

    sessions.sort_by(|a, b| {
        let rank = |s: &str| match s {
            "working" => 0,
            "done" => 1,
            _ => 2,
        };
        rank(a.status)
            .cmp(&rank(b.status))
            .then_with(|| b.last_event_at.cmp(&a.last_event_at))
    });

    let active_model = configured_model.or_else(|| sessions.iter().find_map(|s| s.model.clone()));
    let mut combined_tokens = TokenTotals::default();
    for root in &roots {
        if let Some(t) = collect_today_tokens(root, token_cache) {
            combined_tokens.input += t.input;
            combined_tokens.output += t.output;
            combined_tokens.cache_read += t.cache_read;
            combined_tokens.cache_write += t.cache_write;
            combined_tokens.messages += t.messages;
        }
    }
    let tokens_today = (combined_tokens.messages > 0).then_some(combined_tokens);

    CliSnapshot {
        available: true,
        running,
        model: active_model,
        sessions,
        tokens_today,
    }
}

#[derive(Default)]
pub struct AntigravityProvider {
    hub: OnceLock<Arc<Hub>>,
    quota: Mutex<QuotaState>,
    quota_wake: Condvar,
    token_cache: Mutex<HashMap<PathBuf, CachedTodayFile>>,
}

impl AntigravityProvider {
    /// Ensures persisted cache is loaded once so startup immediately has last known quota.
    fn ensure_quota_loaded(&self, hub: &Hub) {
        let cache_path = quota_cache_path(hub);
        let mut st = self.quota.lock().unwrap();
        if st.quota_loaded {
            return;
        }
        st.quota_loaded = true;
        if let Some(cached) = load_cached_quota(&cache_path) {
            st.snapshot = QuotaSnapshot {
                connected: false,
                fetching: true,
                limits: cached.limits.clone(),
                quota_updated_at: Some(cached.updated_at),
                quota_stale: true,
                error: None,
            };
            st.cached_quota = Some(cached);
        }
    }

    /// Runs `agy usage --json` on the dedicated quota thread and updates `self.quota`.
    fn poll_quota_once(&self, hub: &Hub) {
        self.ensure_quota_loaded(hub);
        let exe = cli_executable(hub);
        let cache_path = quota_cache_path(hub);

        if !exe.is_file() {
            let mut st = self.quota.lock().unwrap();
            let (limits, updated_at, stale) = match &st.cached_quota {
                Some(c) => (c.limits.clone(), Some(c.updated_at), true),
                None => (vec![], None, false),
            };
            st.snapshot = QuotaSnapshot {
                connected: false,
                fetching: false,
                limits,
                quota_updated_at: updated_at,
                quota_stale: stale,
                error: Some("cli-not-found"),
            };
            drop(st);
            self.publish(hub);
            return;
        }

        {
            let mut st = self.quota.lock().unwrap();
            st.snapshot.fetching = true;
        }

        let live = fetch_cli_quota(&exe);
        let now = now_ms();

        {
            let mut st = self.quota.lock().unwrap();
            if let Some(limits) = live {
                if let Some(prev) = &st.cached_quota
                    && detect_limits_reset(&prev.limits, &limits)
                {
                    st.limits_reset_at = Some(now);
                }
                let fresh_cache = CachedQuota {
                    limits: limits.clone(),
                    updated_at: now,
                };
                save_cached_quota(&cache_path, &fresh_cache);
                st.cached_quota = Some(fresh_cache);
                st.snapshot = QuotaSnapshot {
                    connected: true,
                    fetching: false,
                    limits,
                    quota_updated_at: Some(now),
                    quota_stale: false,
                    error: None,
                };
            } else {
                let (limits, updated_at, stale) = match &st.cached_quota {
                    Some(c) => (c.limits.clone(), Some(c.updated_at), true),
                    None => (vec![], None, false),
                };
                st.snapshot = QuotaSnapshot {
                    connected: false,
                    fetching: false,
                    limits,
                    quota_updated_at: updated_at,
                    quota_stale: stale,
                    error: Some("service-unavailable"),
                };
            }
        }
        self.publish(hub);
    }

    /// Publishes combined CLI sessions + CLI quota state; returns whether `agy` is running.
    fn publish(&self, hub: &Hub) -> bool {
        self.ensure_quota_loaded(hub);
        let exe = cli_executable(hub);
        let cli_bin_found = exe.is_file();
        let surface = super::agy_hooks::surface_filter(hub);
        let mut cli = {
            let mut cache = self.token_cache.lock().unwrap();
            read_cli_snapshot(&surface, &mut cache)
        };
        let pending_approvals = super::agy_hooks::pending_approvals();
        let live_tool = super::agy_hooks::live_tool_snapshot();
        let hooks_status = super::agy_hooks::hook_status(super::activities::api::port());

        // Reflect any live pending hook approval immediately in the session list so
        // the notch peaks right away even before transcript polling ticks.
        for approval in &pending_approvals {
            if let Some(existing) = cli.sessions.iter_mut().find(|s| s.id == approval.conversation_id) {
                existing.status = "waiting";
                existing.last_event_at = existing.last_event_at.max(approval.created_at);
            } else {
                cli.sessions.insert(
                    0,
                    CliSession {
                        id: approval.conversation_id.clone(),
                        project: approval.project.clone(),
                        cwd: approval.cwd.clone(),
                        status: "waiting",
                        activity: Some(CliActivity {
                            kind: "running",
                            arg: Some(approval.preview.clone()),
                        }),
                        turn_started_at: Some(approval.created_at),
                        finished_at: None,
                        last_event_at: approval.created_at,
                        model: cli.model.clone(),
                        context_used: None,
                        context_window: None,
                        context_pct: None,
                        context_compacted_at: None,
                        summary: Some(approval.preview.clone()),
                        prompt: None,
                    },
                );
            }
        }

        let now = now_ms();
        let (quota_snap, limits_reset_at) = {
            let mut st = self.quota.lock().unwrap();
            if st
                .limits_reset_at
                .is_some_and(|at| now.saturating_sub(at) > LIMITS_RESET_VISIBLE_MS)
            {
                st.limits_reset_at = None;
            }
            (st.snapshot.clone(), st.limits_reset_at)
        };

        hub.publish(
            self.id(),
            json!({
                "available": cli.available || cli_bin_found || !quota_snap.limits.is_empty() || !pending_approvals.is_empty(),
                "cliAvailable": cli.available || cli_bin_found,
                "cliRunning": cli.running,
                "exe": exe,
                "defaultExe": default_cli_executable(),
                "connected": quota_snap.connected,
                "fetching": quota_snap.fetching,
                "limits": quota_snap.limits,
                "quotaUpdatedAt": quota_snap.quota_updated_at,
                "quotaStale": quota_snap.quota_stale,
                "limitsResetAt": limits_reset_at,
                "error": quota_snap.error,
                "model": cli.model,
                "sessions": cli.sessions,
                "tokensToday": cli.tokens_today,
                "pendingApprovals": pending_approvals,
                "liveTool": live_tool,
                "hooks": hooks_status,
            }),
        );
        cli.running || !pending_approvals.is_empty()
    }
}

impl Provider for AntigravityProvider {
    fn id(&self) -> &'static str {
        "antigravity"
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let _ = self.hub.set(hub.clone());

        // Hook events republish immediately without waiting for the 3s file poll.
        let hook_self = self.clone();
        let hook_hub = hub.clone();
        super::agy_hooks::set_change_notifier(Arc::new(move || {
            if super::agy_hooks::active_provider(&hook_hub) == "antigravity" {
                hook_self.publish(&hook_hub);
            }
        }));

        // Fast thread: pure local file telemetry (pauses cleanly when another agent is active).
        let fast_self = self.clone();
        let fast_hub = hub.clone();
        std::thread::spawn(move || {
            loop {
                super::agy_hooks::wait_until_active(&fast_hub, "antigravity");
                let cli_running = fast_self.publish(&fast_hub);
                super::agy_hooks::sleep_or_config_change(if cli_running {
                    CLI_ACTIVE_POLL
                } else {
                    CLI_IDLE_POLL
                });
            }
        });

        // Dedicated quota thread: runs `agy usage --json` only while Antigravity is active.
        std::thread::spawn(move || {
            loop {
                super::agy_hooks::wait_until_active(&hub, "antigravity");
                self.poll_quota_once(&hub);
                let surface = super::agy_hooks::surface_filter(&hub);
                let cli_running = is_antigravity_running(&surface);
                let wait = if cli_running {
                    QUOTA_ACTIVE_POLL
                } else {
                    QUOTA_IDLE_POLL
                };
                let mut st = self.quota.lock().unwrap();
                let (mut guard, _) = self
                    .quota_wake
                    .wait_timeout_while(st, wait, |s| !s.refresh_requested)
                    .unwrap();
                guard.refresh_requested = false;
                st = guard;
                drop(st);
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let hub = self.hub.get().ok_or("antigravity: not started")?;
        match action {
            "pickExe" => Ok(
                crate::dialog::pick_file("Antigravity CLI (agy.exe)", "*.exe")
                    .map_or(Value::Null, Value::String),
            ),
            // A new `agy.exe` path (`null` or empty: auto-detect default install).
            "setExe" => {
                let exe = payload.as_str().map(str::trim).filter(|s| !s.is_empty());
                crate::settings::set(
                    hub.app(),
                    CLI_EXE_KEY,
                    exe.map_or(Value::Null, |s| Value::String(s.into())),
                );
                {
                    let mut st = self.quota.lock().unwrap();
                    st.refresh_requested = true;
                }
                self.quota_wake.notify_one();
                self.publish(hub);
                Ok(Value::Null)
            }
            "refreshLimits" => {
                let mut st = self.quota.lock().unwrap();
                let ok = st
                    .last_manual_refresh
                    .is_none_or(|at| at.elapsed() >= MANUAL_REFRESH_MIN_GAP);
                if ok {
                    st.last_manual_refresh = Some(Instant::now());
                    st.refresh_requested = true;
                    drop(st);
                    self.quota_wake.notify_one();
                }
                Ok(Value::Null)
            }
            "openProject" => {
                let Some(cwd) = payload.as_str().map(str::trim).filter(|s| !s.is_empty()) else {
                    return Err("missing project path".into());
                };
                let path = Path::new(cwd);
                if !path.is_dir() {
                    return Err(format!("folder not found: {cwd}"));
                }
                #[cfg(windows)]
                {
                    std::process::Command::new("explorer.exe")
                        .arg(path)
                        .spawn()
                        .map_err(|e| format!("couldn't open folder: {e}"))?;
                }
                Ok(Value::Null)
            }
            "resolveApproval" => {
                let id = payload["id"]
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or("missing approval id")?;
                let decision = payload["decision"]
                    .as_str()
                    .and_then(super::agy_hooks::ApprovalDecision::parse)
                    .ok_or("invalid approval decision")?;
                let resolved = super::agy_hooks::resolve_approval(id, decision);
                Ok(json!({ "resolved": resolved }))
            }
            "installHooks" => {
                let status = super::agy_hooks::install_hooks(super::activities::api::port())?;
                self.publish(hub);
                Ok(serde_json::to_value(status).unwrap_or(Value::Null))
            }
            "uninstallHooks" => {
                let status = super::agy_hooks::uninstall_hooks(super::activities::api::port())?;
                self.publish(hub);
                Ok(serde_json::to_value(status).unwrap_or(Value::Null))
            }
            "testApproval" => {
                let id = super::agy_hooks::trigger_test_approval();
                Ok(json!({ "id": id }))
            }
            _ => Err(format!("antigravity: unsupported action '{action}'")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_agy_usage_json_with_5h_first_and_filters_epoch_resets() {
        let raw = json!({
            "status": "SUCCESS",
            "command": {
                "name": "usage",
                "data": {
                    "groups": [
                        {
                            "name": "Gemini Models",
                            "buckets": [
                                {
                                    "id": "gemini-weekly",
                                    "window": "weekly",
                                    "remaining_fraction": 0.72,
                                    "reset_time": "2026-12-08T06:26:49Z"
                                },
                                {
                                    "id": "gemini-5h",
                                    "window": "5h",
                                    "remaining_fraction": 0.75,
                                    "reset_time": "2026-12-03T06:23:26Z"
                                }
                            ]
                        },
                        {
                            "name": "Claude and GPT models",
                            "buckets": [
                                {
                                    "id": "3p-5h",
                                    "window": "5h",
                                    "remaining_fraction": 1.0,
                                    "reset_time": "1970-01-01T00:00:00Z"
                                }
                            ]
                        }
                    ]
                }
            }
        })
        .to_string();

        let limits = parse_cli_usage_json(&raw);
        assert_eq!(limits.len(), 3);
        // `5h` sorted ahead of `weekly` inside Gemini Models.
        assert_eq!(limits[0].id, "gemini-5h");
        assert!((limits[0].used_pct - 25.0).abs() < 0.01);
        assert!(limits[0].resets_at.unwrap() > 0);
        assert_eq!(limits[1].id, "gemini-weekly");
        assert!((limits[1].used_pct - 28.0).abs() < 0.01);
        // Epoch `1970-01-01T00:00:00Z` filtered to None.
        assert_eq!(limits[2].id, "3p-5h");
        assert_eq!(limits[2].used_pct, 0.0);
        assert_eq!(limits[2].resets_at, None);
    }

    #[test]
    fn skips_invalid_or_out_of_range_usage_json() {
        let bad = json!({"command":{"data":{"groups":[{"buckets":[{"remaining_fraction":2.0},{"window":"5h"}]}]}}})
            .to_string();
        assert!(parse_cli_usage_json(&bad).is_empty());
        assert!(parse_cli_usage_json("{}").is_empty());
        assert!(parse_cli_usage_json("not json").is_empty());
    }

    #[test]
    fn detects_quota_reset_drop_and_rollover() {
        let prev = vec![LimitItem {
            id: "gemini-5h".into(),
            label: "Gemini Models".into(),
            window: "5h".into(),
            used_pct: 64.0,
            resets_at: Some(1_700_000_000_000),
        }];
        let reset = vec![LimitItem {
            id: "gemini-5h".into(),
            label: "Gemini Models".into(),
            window: "5h".into(),
            used_pct: 0.0,
            resets_at: Some(1_700_018_000_000),
        }];
        let normal = vec![LimitItem {
            id: "gemini-5h".into(),
            label: "Gemini Models".into(),
            window: "5h".into(),
            used_pct: 68.0,
            resets_at: Some(1_700_000_000_000),
        }];
        assert!(detect_limits_reset(&prev, &reset));
        assert!(!detect_limits_reset(&prev, &normal));
    }

    #[test]
    fn persists_and_reloads_cached_quota() {
        let dir = std::env::temp_dir().join(format!("myisland-ag-quota-{}", std::process::id()));
        let path = dir.join(QUOTA_CACHE_FILE);
        let sample = CachedQuota {
            limits: vec![LimitItem {
                id: "gemini-5h".into(),
                label: "Gemini Models".into(),
                window: "5h".into(),
                used_pct: 26.3,
                resets_at: Some(1_796_280_000_000),
            }],
            updated_at: 1_796_260_000_000,
        };
        save_cached_quota(&path, &sample);
        let loaded = load_cached_quota(&path).expect("reloaded quota");
        assert_eq!(loaded, sample);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn parses_cli_transcript_working_and_done_states() {
        let working_lines = vec![
            json!({
                "type": "USER_INPUT",
                "status": "DONE",
                "created_at": "2026-12-03T01:40:00Z",
                "content": "<USER_REQUEST>\nstart phase 4\n</USER_REQUEST>"
            })
            .to_string(),
            json!({
                "type": "PLANNER_RESPONSE",
                "status": "DONE",
                "created_at": "2026-12-03T01:40:05Z",
                "model": "gemini-4-neon-high",
                "tool_calls": [{
                    "name": "edit_file",
                    "args": { "Path": "\"C:\\\\Users\\\\user\\\\projects\\\\MyIsland\\\\src\\\\App.tsx\"" }
                }]
            })
            .to_string(),
        ];
        let working = parse_transcript_lines(&working_lines).expect("working transcript");
        assert!(working.turn_open);
        assert_eq!(working.model.as_deref(), Some("gemini-4-neon-high"));
        assert_eq!(
            working.activity,
            Some(CliActivity {
                kind: "edit",
                arg: Some("App.tsx".into())
            })
        );
        assert_eq!(working.prompt.as_deref(), Some("start phase 4"));

        let mut done_lines = working_lines;
        done_lines.push(
            json!({
                "type": "PLANNER_RESPONSE",
                "status": "DONE",
                "created_at": "2026-12-03T01:41:10Z",
                "model": "gemini-4-neon-high",
                "content": "Phase 4 completed cleanly."
            })
            .to_string(),
        );
        let done = parse_transcript_lines(&done_lines).expect("done transcript");
        assert!(!done.turn_open);
        assert!(done.finished_at.is_some());
        assert_eq!(done.summary.as_deref(), Some("Phase 4 completed cleanly."));
    }

    #[test]
    fn sums_today_tokens_from_transcript() {
        let dir = std::env::temp_dir().join(format!("myisland-ag-tok-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("transcript.jsonl");
        let lines = [
            json!({
                "type": "PLANNER_RESPONSE",
                "created_at": "2026-12-02T23:00:00Z",
                "input_tokens": 999,
                "output_tokens": 99,
                "cache_read_tokens": 5000
            })
            .to_string(),
            json!({
                "type": "PLANNER_RESPONSE",
                "created_at": "2026-12-03T01:00:00Z",
                "input_tokens": 1200,
                "output_tokens": 300,
                "cache_read_tokens": 8000
            })
            .to_string(),
            json!({
                "type": "PLANNER_RESPONSE",
                "created_at": "2026-12-03T02:00:00Z",
                "input_tokens": 800,
                "output_tokens": 200,
                "cache_read_tokens": 4000
            })
            .to_string(),
        ]
        .join("\n");
        std::fs::write(&path, lines).unwrap();
        let since = parse_rfc3339_ms("2026-12-03T00:00:00Z").unwrap();
        let totals = sum_transcript_tokens_since(&path, since);
        assert_eq!(
            totals,
            TokenTotals {
                input: 2000,
                output: 500,
                cache_read: 12_000,
                cache_write: 0,
                messages: 2,
            }
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn extracts_antigravity_context_and_compaction_drop() {
        let lines = vec![
            json!({
                "type": "PLANNER_RESPONSE",
                "status": "DONE",
                "created_at": "2026-12-09T10:00:00Z",
                "model": "gemini-4-neon-high",
                "input_tokens": 10_000,
                "cache_read_tokens": 840_000,
                "output_tokens": 500
            })
            .to_string(),
            json!({
                "type": "PLANNER_RESPONSE",
                "status": "DONE",
                "created_at": "2026-12-09T10:02:00Z",
                "model": "gemini-4-neon-high",
                "input_tokens": 5_000,
                "cache_read_tokens": 195_000,
                "output_tokens": 300
            })
            .to_string(),
        ];
        let parsed = parse_transcript_lines(&lines).expect("parsed");
        assert_eq!(parsed.context_used, Some(200_000));
        assert_eq!(parsed.context_window, Some(1_000_000));
        assert_eq!(parsed.context_pct, Some(20.0));
        assert_eq!(
            parsed.context_compacted_at,
            parse_rfc3339_ms("2026-12-09T10:02:00Z")
        );
    }

    #[test]
    fn normalize_running_cli_exe_redirects_old_updater_backup_to_live_agy_exe() {
        let dir = std::env::temp_dir().join(format!("oyenotch-agy-exe-{}", now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let live_exe = dir.join("agy.exe");
        let renamed_old = dir.join("agy.exe.1796819987914707200.old");
        std::fs::write(&live_exe, b"live").unwrap();
        std::fs::write(&renamed_old, b"old").unwrap();

        assert_eq!(
            normalize_running_cli_exe(renamed_old.clone()),
            Some(live_exe.clone())
        );
        assert_eq!(normalize_running_cli_exe(live_exe.clone()), Some(live_exe));

        // When no live sibling `agy.exe` exists, do not try to run a `.old` backup.
        let _ = std::fs::remove_file(dir.join("agy.exe"));
        assert_eq!(normalize_running_cli_exe(renamed_old), None);

        let _ = std::fs::remove_dir_all(dir);
    }
}
