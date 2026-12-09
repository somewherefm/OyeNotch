//! OpenAI Codex (CLI + App/IDE) integration (`codex` provider).
//!
//! - Strictly read-only: scans `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl`
//!   (default `~/.codex/sessions/`), written by Codex CLI, Desktop App, and IDE.
//! - Sleeps with 0% background CPU whenever `agents.activeProvider != "codex"`.
//! - Persists the latest observed `rate_limits` to `codex-quota.json` so the UI
//!   can show stale-timestamped limits (`"as of HH:MM"`) when Codex is idle.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, UNIX_EPOCH};

use chrono::{DateTime, Local, TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::Manager;

use super::agy_hooks::{self, LiveToolState};
use super::{Provider, now_ms};
use crate::hub::Hub;

pub const ID: &str = "codex";
const QUOTA_CACHE_FILE: &str = "codex-quota.json";
const ACTIVE_POLL: Duration = Duration::from_secs(3);
const IDLE_POLL: Duration = Duration::from_secs(12);
const WORKING_WINDOW_MS: u64 = 5 * 60_000;
const DONE_WINDOW_MS: u64 = 10 * 60_000;
const RECENT_FILE_MS: u64 = 36 * 3_600_000;
const STALE_LIMITS_MS: u64 = 30 * 60_000;
const TAIL_BYTES: u64 = 256 * 1024;
const LIMITS_RESET_VISIBLE_MS: u64 = 12_000;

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
struct SessionActivity {
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    arg: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CodexSession {
    id: String,
    project: String,
    cwd: Option<String>,
    status: &'static str,
    activity: Option<SessionActivity>,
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
    #[serde(skip_serializing)]
    surface: &'static str,
    #[serde(skip_serializing)]
    hidden: bool,
    #[serde(skip_serializing)]
    last_tool_name: Option<String>,
    #[serde(skip_serializing)]
    last_tool_preview: Option<String>,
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

pub fn codex_home() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("CODEX_HOME") {
        return Some(PathBuf::from(dir));
    }
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(home).join(".codex"))
}

fn quota_cache_path(hub: &Hub) -> PathBuf {
    hub.app()
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
        .join(QUOTA_CACHE_FILE)
}

fn load_cached_quota(path: &Path) -> Option<CachedQuota> {
    let raw = fs::read_to_string(path).ok()?;
    let c: CachedQuota = serde_json::from_str(&raw).ok()?;
    (!c.limits.is_empty()).then_some(c)
}

fn save_cached_quota(path: &Path, cache: &CachedQuota) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cache) {
        let _ = fs::write(path, json);
    }
}

fn local_midnight_ms() -> (String, u64) {
    let date = Local::now().date_naive();
    let day_key = date.format("%Y-%m-%d").to_string();
    let midnight = date
        .and_hms_opt(0, 0, 0)
        .and_then(|ndt| Local.from_local_datetime(&ndt).earliest())
        .map(|dt| dt.timestamp_millis().max(0) as u64)
        .unwrap_or(0);
    (day_key, midnight)
}

fn parse_rfc3339_ms(s: &str) -> Option<u64> {
    DateTime::parse_from_rfc3339(s)
        .ok()
        .map(|d| d.timestamp_millis().max(0) as u64)
}

fn file_mtime_ms(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as u64)
}

fn collect_rollouts(dir: &Path, out: &mut Vec<(PathBuf, u64)>, min_mtime: u64) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_rollouts(&path, out, min_mtime);
        } else if path.extension().is_some_and(|e| e == "jsonl")
            && path
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("rollout-"))
            && let Some(mt) = file_mtime_ms(&path)
            && mt >= min_mtime
        {
            out.push((path, mt));
        }
    }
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

fn clean_preview(raw: &str, max: usize) -> Option<String> {
    let first = raw
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())?
        .replace(['`', '*'], "");
    let trimmed = first.trim();
    if trimmed.is_empty()
        || trimmed.starts_with("<environment_context>")
        || trimmed.starts_with("# AGENTS.md")
    {
        return None;
    }
    let mut out: String = trimmed.chars().take(max).collect();
    if trimmed.chars().count() > max {
        out.push('…');
    }
    Some(out)
}

fn file_basename(p: &str) -> String {
    Path::new(p)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| p.to_string())
}

fn extract_shell_command(args: &Value) -> String {
    if let Some(cmd) = args["cmd"]
        .as_str()
        .or_else(|| args["command"].as_str())
        .filter(|s| !s.is_empty())
    {
        return cmd.to_string();
    }
    if let Some(arr) = args["command"].as_array() {
        let parts: Vec<&str> = arr.iter().filter_map(Value::as_str).collect();
        if let Some(last) = parts.last()
            && parts.len() >= 3
            && (parts[1].eq_ignore_ascii_case("-lc")
                || parts[1].eq_ignore_ascii_case("-c")
                || parts[1].eq_ignore_ascii_case("-Command"))
        {
            return (*last).to_string();
        }
        return parts.join(" ");
    }
    String::new()
}

fn describe_codex_tool(name: &str, raw_args: &Value) -> (SessionActivity, String) {
    let args: Value = match raw_args {
        Value::String(s) => serde_json::from_str(s).unwrap_or_else(|_| raw_args.clone()),
        other => other.clone(),
    };
    match name {
        "shell" | "shell_command" | "exec_command" | "container.exec" => {
            let cmd = extract_shell_command(&args);
            let prev = clean_preview(&cmd, 60).unwrap_or_else(|| name.into());
            (
                SessionActivity {
                    kind: "run",
                    arg: clean_preview(&cmd, 42),
                },
                prev,
            )
        }
        "apply_patch" => {
            let raw = args.as_str().or_else(|| args["patch"].as_str()).unwrap_or("");
            let file = raw.lines().find_map(|l| {
                l.strip_prefix("*** Update File: ")
                    .or_else(|| l.strip_prefix("*** Add File: "))
                    .or_else(|| l.strip_prefix("*** Delete File: "))
                    .map(|p| file_basename(p.trim()))
            });
            let kind = if raw.contains("*** Add File:") {
                "write"
            } else {
                "edit"
            };
            let prev = file.clone().unwrap_or_else(|| "patch".into());
            (SessionActivity { kind, arg: file }, prev)
        }
        "read_file" | "view_file" => {
            let f = args["path"]
                .as_str()
                .or_else(|| args["file_path"].as_str())
                .map(file_basename);
            let prev = f.clone().unwrap_or_else(|| name.into());
            (SessionActivity { kind: "read", arg: f }, prev)
        }
        _ => (
            SessionActivity {
                kind: "tool",
                arg: Some(name.to_string()),
            },
            name.to_string(),
        ),
    }
}

fn parse_rate_limits(rl: &Value, event_ts: u64) -> Option<CachedQuota> {
    let mut limits = Vec::new();
    let parse_win = |w: &Value, id: &str, default_window: &str| -> Option<LimitItem> {
        let used_pct = w["used_percent"].as_f64()?.clamp(0.0, 100.0);
        let mins = w["window_minutes"].as_u64();
        let window = match mins {
            Some(m) if m <= 360 => "5h",
            Some(m) if m >= 7200 => "weekly",
            _ => default_window,
        };
        let resets_at = w["resets_at"]
            .as_u64()
            .map(|secs| (secs * 1000) as i64)
            .or_else(|| {
                w["resets_in_seconds"]
                    .as_u64()
                    .map(|s| (event_ts + s * 1000) as i64)
            });
        Some(LimitItem {
            id: id.into(),
            label: "Codex".into(),
            window: window.into(),
            used_pct,
            resets_at,
        })
    };
    if let Some(p) = parse_win(&rl["primary"], "codex-primary", "5h") {
        limits.push(p);
    }
    if let Some(s) = parse_win(&rl["secondary"], "codex-secondary", "weekly") {
        limits.push(s);
    }
    (!limits.is_empty()).then_some(CachedQuota {
        limits,
        updated_at: event_ts,
    })
}

fn parse_rollout_lines(
    lines: &[String],
    fallback_id: &str,
    now: u64,
) -> (Option<CodexSession>, Option<CachedQuota>) {
    let mut id = fallback_id.to_string();
    let mut cwd: Option<String> = None;
    let mut model: Option<String> = None;
    let mut surface: &'static str = "cli";
    let mut hidden = false;
    let mut last_ts = 0u64;
    let mut turn_started_at: Option<u64> = None;
    let mut finished_at: Option<u64> = None;
    let mut turn_open = false;
    let mut interrupted = false;
    let mut activity: Option<SessionActivity> = None;
    let mut summary: Option<String> = None;
    let mut prompt: Option<String> = None;
    let mut prev_context_used: Option<u64> = None;
    let mut context_used: Option<u64> = None;
    let mut context_window: Option<u64> = None;
    let mut context_pct: Option<f64> = None;
    let mut context_compacted_at: Option<u64> = None;
    let mut latest_limits: Option<CachedQuota> = None;
    let mut last_tool_name: Option<String> = None;
    let mut last_tool_preview: Option<String> = None;

    for line in lines {
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let ts = v["timestamp"].as_str().and_then(parse_rfc3339_ms);
        if let Some(t) = ts {
            last_ts = last_ts.max(t);
        }
        let payload = &v["payload"];
        match v["type"].as_str() {
            Some("session_meta") => {
                if let Some(sid) = payload["id"].as_str().filter(|s| !s.is_empty()) {
                    id = sid.to_string();
                }
                if let Some(dir) = payload["cwd"].as_str().filter(|s| !s.is_empty()) {
                    cwd = Some(dir.to_string());
                }
                if payload["source"].is_object() {
                    hidden = true;
                } else if let Some(src) = payload["source"].as_str() {
                    let lower = src.to_ascii_lowercase();
                    surface = if lower == "cli" || lower == "exec" {
                        "cli"
                    } else {
                        "app"
                    };
                }
            }
            Some("turn_context") => {
                if let Some(dir) = payload["cwd"].as_str().filter(|s| !s.is_empty()) {
                    cwd = Some(dir.to_string());
                }
                if let Some(m) = payload["model"].as_str().filter(|s| !s.is_empty()) {
                    model = Some(m.to_string());
                }
            }
            Some("event_msg") => match payload["type"].as_str() {
                Some("task_started") => {
                    turn_open = true;
                    interrupted = false;
                    finished_at = None;
                    turn_started_at = ts.or(Some(last_ts));
                    activity = Some(SessionActivity {
                        kind: "thinking",
                        arg: None,
                    });
                }
                Some("user_message") => {
                    if let Some(msg) = payload["message"].as_str().and_then(|s| clean_preview(s, 100)) {
                        prompt = Some(msg);
                    }
                }
                Some("token_count") => {
                    let info = &payload["info"];
                    if let (Some(total), Some(win)) = (
                        info["last_token_usage"]["total_tokens"].as_u64(),
                        info["model_context_window"].as_u64().filter(|w| *w > 0),
                    ) && total > 0
                    {
                        if agy_hooks::is_compaction_drop(prev_context_used, total) {
                            context_compacted_at = ts.or(Some(last_ts));
                        }
                        prev_context_used = Some(total);
                        context_used = Some(total);
                        context_window = Some(win);
                        context_pct = agy_hooks::compute_context_pct(total, win);
                    }
                    if payload["rate_limits"].is_object()
                        && let Some(q) = parse_rate_limits(&payload["rate_limits"], ts.unwrap_or(last_ts))
                    {
                        latest_limits = Some(q);
                    }
                }
                Some("context_compacted") => {
                    context_compacted_at = ts.or(Some(last_ts));
                }
                Some("task_complete") => {
                    turn_open = false;
                    interrupted = false;
                    finished_at = ts.or(Some(last_ts));
                    activity = None;
                    last_tool_name = None;
                    if let Some(msg) = payload["last_agent_message"]
                        .as_str()
                        .and_then(|s| clean_preview(s, 110))
                    {
                        summary = Some(msg);
                    }
                }
                Some("turn_aborted") => {
                    turn_open = false;
                    interrupted = true;
                    finished_at = ts.or(Some(last_ts));
                    last_tool_name = None;
                    activity = Some(SessionActivity {
                        kind: "interrupted",
                        arg: None,
                    });
                }
                _ => {}
            },
            Some("response_item") => {
                let kind = payload["type"].as_str().unwrap_or("");
                if kind == "function_call" || kind == "custom_tool_call" {
                    let name = payload["name"].as_str().unwrap_or("tool");
                    let raw_args = if payload["arguments"].is_null() {
                        &payload["input"]
                    } else {
                        &payload["arguments"]
                    };
                    let (act, prev) = describe_codex_tool(name, raw_args);
                    activity = Some(act);
                    last_tool_name = Some(name.to_string());
                    last_tool_preview = Some(prev);
                }
            }
            _ => {}
        }
    }

    if last_ts == 0 {
        return (None, latest_limits);
    }

    let status = if turn_open {
        if now.saturating_sub(last_ts) < WORKING_WINDOW_MS {
            "working"
        } else {
            "idle"
        }
    } else if interrupted {
        "idle"
    } else if let Some(fin) = finished_at {
        if now.saturating_sub(fin) < DONE_WINDOW_MS {
            "done"
        } else {
            "idle"
        }
    } else {
        "idle"
    };

    let project = cwd
        .as_deref()
        .map(file_basename)
        .unwrap_or_else(|| "Codex".into());

    let session = CodexSession {
        id,
        project,
        cwd,
        status,
        activity: if status == "working" || interrupted {
            activity
        } else {
            None
        },
        turn_started_at,
        finished_at,
        last_event_at: last_ts,
        model,
        context_used,
        context_window,
        context_pct,
        context_compacted_at,
        summary,
        prompt,
        surface,
        hidden,
        last_tool_name: if status == "working" {
            last_tool_name
        } else {
            None
        },
        last_tool_preview: if status == "working" {
            last_tool_preview
        } else {
            None
        },
    };
    (Some(session), latest_limits)
}

fn sum_codex_tokens_since(path: &Path, since_ms: u64) -> TokenTotals {
    let Ok(file) = File::open(path) else {
        return TokenTotals::default();
    };
    let reader = BufReader::new(file);
    let mut totals = TokenTotals::default();
    let mut prev_total: Option<u64> = None;

    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("\"token_count\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if v["payload"]["type"].as_str() != Some("token_count") {
            continue;
        }
        let info = &v["payload"]["info"];
        let running_total = info["total_token_usage"]["total_tokens"].as_u64();
        if running_total.is_some() && running_total == prev_total {
            continue;
        }
        prev_total = running_total;

        let Some(ts) = v["timestamp"].as_str().and_then(parse_rfc3339_ms) else {
            continue;
        };
        if ts < since_ms {
            continue;
        }
        let last = &info["last_token_usage"];
        let total_in = last["input_tokens"].as_u64().unwrap_or(0);
        let cached = last["cached_input_tokens"].as_u64().unwrap_or(0);
        totals.input += total_in.saturating_sub(cached);
        totals.cache_read += cached;
        totals.output += last["output_tokens"].as_u64().unwrap_or(0);
        totals.messages += 1;
    }
    totals
}

#[derive(Default)]
struct CodexQuotaState {
    cached: Option<CachedQuota>,
    loaded: bool,
    limits_reset_at: Option<u64>,
}

#[derive(Default)]
pub struct CodexProvider {
    hub: OnceLock<Arc<Hub>>,
    quota: Mutex<CodexQuotaState>,
    token_cache: Mutex<HashMap<PathBuf, CachedTodayFile>>,
}

impl CodexProvider {
    fn ensure_quota_loaded(&self, hub: &Hub) {
        let path = quota_cache_path(hub);
        let mut st = self.quota.lock().unwrap();
        if st.loaded {
            return;
        }
        st.loaded = true;
        st.cached = load_cached_quota(&path);
    }

    fn publish(&self, hub: &Hub) -> bool {
        self.ensure_quota_loaded(hub);
        let surface = agy_hooks::surface_filter(hub);
        let running = !super::process::processes_named("codex").is_empty();
        let home = codex_home().filter(|p| p.is_dir());
        let now = now_ms();

        let (available, sessions, tokens_today, newest_limits, inferred_tool) = match home {
            Some(dir) => {
                let (day_key, midnight_ms) = local_midnight_ms();
                let mut files = Vec::new();
                collect_rollouts(
                    &dir.join("sessions"),
                    &mut files,
                    now.saturating_sub(RECENT_FILE_MS),
                );
                files.sort_by_key(|a| std::cmp::Reverse(a.1));

                let mut combined = TokenTotals::default();
                {
                    let mut cache = self.token_cache.lock().unwrap();
                    for (path, mtime_ms) in &files {
                        if *mtime_ms < midnight_ms {
                            continue;
                        }
                        let len = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
                        let t = match cache.get(path) {
                            Some(c)
                                if c.day_key == day_key
                                    && c.len == len
                                    && c.mtime_ms == *mtime_ms =>
                            {
                                c.totals
                            }
                            _ => {
                                let fresh = sum_codex_tokens_since(path, midnight_ms);
                                cache.insert(
                                    path.clone(),
                                    CachedTodayFile {
                                        day_key: day_key.clone(),
                                        len,
                                        mtime_ms: *mtime_ms,
                                        totals: fresh,
                                    },
                                );
                                fresh
                            }
                        };
                        combined.input += t.input;
                        combined.output += t.output;
                        combined.cache_read += t.cache_read;
                        combined.messages += t.messages;
                    }
                }

                let mut sessions = Vec::new();
                let mut newest_limits: Option<CachedQuota> = None;
                for (path, _) in files.iter().take(12) {
                    let fallback = path
                        .file_stem()
                        .map(|s| s.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let lines = read_tail_lines(path, TAIL_BYTES);
                    let (sess, lim) = parse_rollout_lines(&lines, &fallback, now);
                    if let Some(q) = lim
                        && newest_limits
                            .as_ref()
                            .is_none_or(|cur| q.updated_at > cur.updated_at)
                    {
                        newest_limits = Some(q);
                    }
                    if let Some(s) = sess
                        && !s.hidden
                        && (surface == "auto" || s.surface == surface)
                    {
                        sessions.push(s);
                    }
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
                sessions.truncate(6);

                let inferred = sessions.iter().find_map(|s| {
                    let tool = s.last_tool_name.as_ref()?;
                    Some(LiveToolState {
                        conversation_id: s.id.clone(),
                        project: s.project.clone(),
                        tool_name: tool.clone(),
                        category: agy_hooks::classify_tool(tool).to_string(),
                        preview: s
                            .last_tool_preview
                            .clone()
                            .unwrap_or_else(|| tool.clone()),
                        in_progress: true,
                        updated_at: s.last_event_at,
                    })
                });
                (
                    true,
                    sessions,
                    (combined.messages > 0).then_some(combined),
                    newest_limits,
                    inferred,
                )
            }
            None => (running, vec![], None, None, None),
        };

        let cache_path = quota_cache_path(hub);
        let (limits, quota_updated_at, quota_stale, limits_reset_at) = {
            let mut st = self.quota.lock().unwrap();
            if let Some(fresh) = newest_limits {
                let prev_newer = st
                    .cached
                    .as_ref()
                    .is_some_and(|c| c.updated_at >= fresh.updated_at);
                if !prev_newer {
                    if let Some(prev) = &st.cached
                        && fresh.limits.iter().any(|cur| {
                            prev.limits.iter().find(|p| p.id == cur.id).is_some_and(|old| {
                                old.used_pct >= 5.0 && old.used_pct - cur.used_pct >= 10.0
                            })
                        })
                    {
                        st.limits_reset_at = Some(now);
                    }
                    save_cached_quota(&cache_path, &fresh);
                    st.cached = Some(fresh);
                }
            }
            if st
                .limits_reset_at
                .is_some_and(|at| now.saturating_sub(at) > LIMITS_RESET_VISIBLE_MS)
            {
                st.limits_reset_at = None;
            }
            match &st.cached {
                Some(c) => {
                    let stale = now.saturating_sub(c.updated_at) > STALE_LIMITS_MS;
                    (c.limits.clone(), Some(c.updated_at), stale, st.limits_reset_at)
                }
                None => (vec![], None, false, st.limits_reset_at),
            }
        };

        let model = sessions.iter().find_map(|s| s.model.clone());
        let any_working = running || sessions.iter().any(|s| s.status == "working");

        hub.publish(
            ID,
            json!({
                "available": available || !limits.is_empty(),
                "cliAvailable": available,
                "cliRunning": any_working,
                "connected": !limits.is_empty() && !quota_stale,
                "fetching": false,
                "limits": limits,
                "quotaUpdatedAt": quota_updated_at,
                "quotaStale": quota_stale,
                "limitsResetAt": limits_reset_at,
                "error": Value::Null,
                "model": model,
                "sessions": sessions,
                "tokensToday": tokens_today,
                "pendingApprovals": [],
                "liveTool": inferred_tool,
            }),
        );
        any_working
    }
}

impl Provider for CodexProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let _ = self.hub.set(hub.clone());
        std::thread::spawn(move || {
            loop {
                agy_hooks::wait_until_active(&hub, ID);
                let running = self.publish(&hub);
                agy_hooks::sleep_or_config_change(if running { ACTIVE_POLL } else { IDLE_POLL });
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let hub = self.hub.get().ok_or("codex: not started")?;
        match action {
            "openApp" => {
                crate::settings::open_url("codex://");
                Ok(Value::Null)
            }
            "refreshLimits" => {
                self.publish(hub);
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
            _ => Err(format!("codex: unsupported action '{action}'")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(kind: &str, payload: Value) -> String {
        json!({
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "type": kind,
            "payload": payload
        })
        .to_string()
    }

    #[test]
    fn parses_codex_rollout_lifecycle_tokens_and_rate_limits() {
        let now = now_ms();
        let lines = vec![
            line(
                "session_meta",
                json!({ "id": "t1", "cwd": r"C:\dev\app", "source": "cli" }),
            ),
            line(
                "turn_context",
                json!({ "cwd": r"C:\dev\app", "model": "gpt-5-codex" }),
            ),
            line("event_msg", json!({ "type": "task_started" })),
            line(
                "event_msg",
                json!({ "type": "user_message", "message": "fix the tests" }),
            ),
            line(
                "response_item",
                json!({
                    "type": "function_call",
                    "name": "shell",
                    "arguments": r#"{"command":["bash","-lc","cargo test"]}"#
                }),
            ),
            line(
                "event_msg",
                json!({
                    "type": "token_count",
                    "info": {
                        "last_token_usage": { "total_tokens": 1500 },
                        "model_context_window": 10000
                    },
                    "rate_limits": {
                        "primary": { "used_percent": 22.0, "window_minutes": 300, "resets_at": 4102444800u64 },
                        "secondary": { "used_percent": 45.0, "window_minutes": 10080, "resets_in_seconds": 120 }
                    }
                }),
            ),
        ];

        let (sess, limits) = parse_rollout_lines(&lines, "fallback", now);
        let s = sess.unwrap();
        assert_eq!(s.id, "t1");
        assert_eq!(s.project, "app");
        assert_eq!(s.status, "working");
        assert_eq!(s.surface, "cli");
        assert_eq!(s.context_used, Some(1500));
        assert_eq!(s.context_window, Some(10000));
        assert_eq!(s.context_pct, Some(15.0));
        assert_eq!(s.context_compacted_at, None);
        assert_eq!(s.activity.as_ref().unwrap().kind, "run");
        assert_eq!(s.activity.as_ref().unwrap().arg.as_deref(), Some("cargo test"));
        let q = limits.unwrap();
        assert_eq!(q.limits.len(), 2);
        assert_eq!(q.limits[0].window, "5h");
        assert_eq!(q.limits[1].window, "weekly");
    }

    #[test]
    fn filters_codex_surfaces_and_skips_subagents() {
        let now = now_ms();
        let app_lines = vec![
            line(
                "session_meta",
                json!({ "id": "t2", "cwd": r"C:\dev\web", "source": "vscode" }),
            ),
            line("event_msg", json!({ "type": "task_complete", "last_agent_message": "Done!" })),
        ];
        let (app_sess, _) = parse_rollout_lines(&app_lines, "x", now);
        assert_eq!(app_sess.as_ref().unwrap().surface, "app");
        assert!(!app_sess.as_ref().unwrap().hidden);

        let sub_lines = vec![line(
            "session_meta",
            json!({ "id": "t3", "cwd": r"C:\dev\web", "source": { "subagent": "review" } }),
        )];
        let (sub_sess, _) = parse_rollout_lines(&sub_lines, "y", now);
        assert!(sub_sess.unwrap().hidden);
    }
}
