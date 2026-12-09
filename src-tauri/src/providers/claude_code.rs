//! Claude Code (CLI + App/IDE) integration (`claude` provider).
//!
//! - Watches `~/.claude/projects/**/*.jsonl` (strictly read-only; never edits
//!   `~/.claude/settings.json` unless the user explicitly installs hooks in
//!   Settings via `agy_hooks::install_claude_hooks`).
//! - Sleeps with 0% background CPU whenever `agents.activeProvider != "claude"`.
//! - Fetches Anthropic plan quota on demand via `~/.claude/.credentials.json`
//!   OAuth token (`https://api.anthropic.com/api/oauth/usage`) with backoff and
//!   persisted `claude-quota.json` stale-timestamp fallback.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant, UNIX_EPOCH};

use chrono::{DateTime, Local, TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::Manager;

use super::agy_hooks::{self, LiveToolState};
use super::{Provider, now_ms};
use crate::hub::Hub;

pub const ID: &str = "claude";
const QUOTA_URL: &str = "https://api.anthropic.com/api/oauth/usage";
const QUOTA_BETA: &str = "oauth-2025-04-20";
const QUOTA_CACHE_FILE: &str = "claude-quota.json";

const ACTIVE_POLL: Duration = Duration::from_secs(3);
const IDLE_POLL: Duration = Duration::from_secs(12);
const QUOTA_ACTIVE_POLL: Duration = Duration::from_secs(180);
const QUOTA_IDLE_POLL: Duration = Duration::from_secs(300);
const MANUAL_REFRESH_MIN_GAP: Duration = Duration::from_secs(60);
const FAILURE_BACKOFF_MS: u64 = 5 * 60_000;
const WORKING_WINDOW_MS: u64 = 4 * 60_000;
const DONE_WINDOW_MS: u64 = 10 * 60_000;
const RECENT_FILE_MS: u64 = 36 * 3_600_000;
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
struct ClaudeSession {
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
    cached: Option<CachedQuota>,
    loaded: bool,
    limits_reset_at: Option<u64>,
    blocked_until: u64,
    last_manual_refresh: Option<Instant>,
    refresh_requested: bool,
    snapshot: QuotaSnapshot,
}

fn claude_home() -> Option<PathBuf> {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(home).join(".claude"))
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

fn access_token() -> Option<String> {
    let path = claude_home()?.join(".credentials.json");
    let v: Value = serde_json::from_str(&fs::read_to_string(path).ok()?).ok()?;
    let oauth = &v["claudeAiOauth"];
    if oauth["expiresAt"]
        .as_u64()
        .is_some_and(|exp| exp <= now_ms())
    {
        return None;
    }
    oauth["accessToken"]
        .as_str()
        .filter(|t| !t.is_empty())
        .map(str::to_string)
}

fn parse_usage_json(v: &Value) -> Vec<LimitItem> {
    let mut out = Vec::new();
    let parse_window = |w: &Value, id: &str, label: &str, window: &str| -> Option<LimitItem> {
        let used_pct = w["utilization"].as_f64()?.clamp(0.0, 100.0);
        let resets_at = w["resets_at"]
            .as_str()
            .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
            .map(|d| d.timestamp_millis());
        Some(LimitItem {
            id: id.into(),
            label: label.into(),
            window: window.into(),
            used_pct,
            resets_at,
        })
    };
    if let Some(five) = parse_window(&v["five_hour"], "claude-5h", "Claude", "5h") {
        out.push(five);
    }
    if let Some(week) = parse_window(&v["seven_day"], "claude-weekly", "Claude", "weekly") {
        out.push(week);
    }
    out
}

fn fetch_quota() -> Result<Vec<LimitItem>, (Option<u64>, &'static str)> {
    let token = access_token().ok_or((None, "no-oauth-token"))?;
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into();
    let mut res = agent
        .get(QUOTA_URL)
        .header("Authorization", &format!("Bearer {token}"))
        .header("anthropic-beta", QUOTA_BETA)
        .call()
        .map_err(|_| (None, "service-unavailable"))?;

    let status = res.status().as_u16();
    if status != 200 {
        let retry_ms = res
            .headers()
            .get("retry-after")
            .and_then(|h| h.to_str().ok())
            .and_then(|s| s.trim().parse::<u64>().ok())
            .map(|s| s.min(3600) * 1000);
        return Err((retry_ms, "service-unavailable"));
    }
    let body = res
        .body_mut()
        .read_to_string()
        .map_err(|_| (None, "service-unavailable"))?;
    let v: Value = serde_json::from_str(&body).map_err(|_| (None, "service-unavailable"))?;
    let limits = parse_usage_json(&v);
    if limits.is_empty() {
        return Err((None, "service-unavailable"));
    }
    Ok(limits)
}

fn detect_limits_reset(prev: &[LimitItem], next: &[LimitItem]) -> bool {
    next.iter().any(|cur| {
        prev.iter()
            .find(|p| p.id == cur.id)
            .is_some_and(|old| old.used_pct >= 5.0 && old.used_pct - cur.used_pct >= 10.0)
    })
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

fn collect_jsonl_files(dir: &Path, out: &mut Vec<(PathBuf, u64)>, min_mtime: u64) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if path.file_name().is_some_and(|n| n == "subagents") {
                continue;
            }
            collect_jsonl_files(&path, out, min_mtime);
        } else if path.extension().is_some_and(|e| e == "jsonl")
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
    if trimmed.is_empty() {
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

fn map_claude_tool(name: &str, input: &Value) -> (SessionActivity, String) {
    let s = |k: &str| input.get(k).and_then(Value::as_str).unwrap_or("");
    let file = || {
        let raw = if !s("file_path").is_empty() {
            s("file_path")
        } else {
            s("notebook_path")
        };
        if raw.is_empty() {
            None
        } else {
            Some(file_basename(raw))
        }
    };
    let preview = agy_hooks::summarize_tool_args(name, input);
    let act = match name {
        "Bash" | "PowerShell" => SessionActivity {
            kind: "run",
            arg: clean_preview(
                if !s("description").is_empty() {
                    s("description")
                } else {
                    s("command")
                },
                44,
            ),
        },
        "Read" => SessionActivity {
            kind: "read",
            arg: file(),
        },
        "Edit" | "MultiEdit" | "NotebookEdit" => SessionActivity {
            kind: "edit",
            arg: file(),
        },
        "Write" => SessionActivity {
            kind: "write",
            arg: file(),
        },
        "Grep" => SessionActivity {
            kind: "grep",
            arg: clean_preview(s("pattern"), 36),
        },
        "Glob" => SessionActivity {
            kind: "glob",
            arg: clean_preview(s("pattern"), 36),
        },
        "WebSearch" => SessionActivity {
            kind: "webSearch",
            arg: clean_preview(s("query"), 36),
        },
        "WebFetch" => SessionActivity {
            kind: "webFetch",
            arg: clean_preview(s("url"), 36),
        },
        _ => SessionActivity {
            kind: "tool",
            arg: Some(name.to_string()),
        },
    };
    (act, preview)
}

fn parse_claude_session_lines(
    lines: &[String],
    fallback_id: &str,
    now: u64,
    running: bool,
) -> Option<ClaudeSession> {
    let mut session_id = fallback_id.to_string();
    let mut cwd: Option<String> = None;
    let mut model: Option<String> = None;
    let mut surface: &'static str = "cli";
    let mut last_ts = 0u64;
    let mut turn_started_at: Option<u64> = None;
    let mut finished_at: Option<u64> = None;
    let mut turn_open = false;
    let mut activity: Option<SessionActivity> = None;
    let mut summary: Option<String> = None;
    let mut prompt: Option<String> = None;
    let mut prev_context_used: Option<u64> = None;
    let mut context_used: Option<u64> = None;
    let mut context_compacted_at: Option<u64> = None;
    let mut last_tool_name: Option<String> = None;
    let mut last_tool_preview: Option<String> = None;

    for line in lines {
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if let Some(sid) = v["sessionId"].as_str().filter(|s| !s.is_empty()) {
            session_id = sid.to_string();
        }
        if let Some(dir) = v["cwd"].as_str().filter(|s| !s.is_empty()) {
            cwd = Some(dir.to_string());
        }
        if let Some(ep) = v["entrypoint"]
            .as_str()
            .or_else(|| v["client"].as_str())
            .map(|s| s.to_ascii_lowercase())
            && (ep.contains("ide") || ep.contains("desktop") || ep.contains("vscode") || ep.contains("app"))
        {
            surface = "app";
        }
        let ts = v["timestamp"].as_str().and_then(parse_rfc3339_ms);
        if let Some(t) = ts {
            last_ts = last_ts.max(t);
        }

        match v["type"].as_str() {
            Some("user") => {
                if v["isMeta"].as_bool().unwrap_or(false) {
                    continue;
                }
                let content = &v["message"]["content"];
                let texts: Vec<&str> = match content {
                    Value::String(s) => vec![s.as_str()],
                    Value::Array(blocks) => blocks
                        .iter()
                        .filter(|b| b["type"] == "text")
                        .filter_map(|b| b["text"].as_str())
                        .collect(),
                    _ => vec![],
                };
                if texts
                    .iter()
                    .any(|t| t.starts_with("[Request interrupted by user"))
                {
                    turn_open = false;
                    finished_at = ts.or(Some(last_ts));
                    activity = Some(SessionActivity {
                        kind: "interrupted",
                        arg: None,
                    });
                    continue;
                }
                if let Some(first) = texts.first().and_then(|t| clean_preview(t, 100)) {
                    prompt = Some(first);
                    turn_open = true;
                    finished_at = None;
                    turn_started_at = ts.or(turn_started_at);
                    activity = Some(SessionActivity {
                        kind: "thinking",
                        arg: None,
                    });
                }
            }
            Some("assistant") => {
                if let Some(m) = v["message"]["model"].as_str().filter(|s| !s.is_empty()) {
                    model = Some(m.to_string());
                }
                let usage = &v["message"]["usage"];
                if usage.is_object() {
                    let turn_ctx = usage["input_tokens"]
                        .as_u64()
                        .unwrap_or(0)
                        .saturating_add(usage["cache_read_input_tokens"].as_u64().unwrap_or(0))
                        .saturating_add(usage["cache_creation_input_tokens"].as_u64().unwrap_or(0));
                    if turn_ctx > 0 {
                        if agy_hooks::is_compaction_drop(prev_context_used, turn_ctx) {
                            context_compacted_at = ts.or(Some(last_ts));
                        }
                        prev_context_used = Some(turn_ctx);
                        context_used = Some(turn_ctx);
                    }
                }
                let blocks = v["message"]["content"].as_array();
                let last_tool = blocks.and_then(|arr| {
                    arr.iter().rev().find(|b| b["type"].as_str() == Some("tool_use"))
                });
                let stop_reason = v["message"]["stop_reason"].as_str();
                if let Some(tool) = last_tool {
                    let name = tool["name"].as_str().unwrap_or("tool");
                    let (act, prev) = map_claude_tool(name, &tool["input"]);
                    turn_open = true;
                    finished_at = None;
                    activity = Some(act);
                    last_tool_name = Some(name.to_string());
                    last_tool_preview = Some(prev);
                } else if stop_reason == Some("end_turn") {
                    turn_open = false;
                    finished_at = ts.or(Some(last_ts));
                    activity = None;
                    last_tool_name = None;
                    if let Some(text) = blocks.and_then(|arr| {
                        arr.iter()
                            .filter(|b| b["type"].as_str() == Some("text"))
                            .filter_map(|b| b["text"].as_str())
                            .find_map(|s| clean_preview(s, 110))
                    }) {
                        summary = Some(text);
                    }
                } else if turn_open {
                    activity = Some(SessionActivity {
                        kind: "thinking",
                        arg: None,
                    });
                }
            }
            Some("system") if v["subtype"].as_str() == Some("compact_boundary") => {
                context_compacted_at = ts.or(Some(last_ts));
            }
            _ => {}
        }
    }

    if last_ts == 0 {
        return None;
    }

    let (context_window, context_pct) = match context_used {
        Some(used) => {
            let win = agy_hooks::infer_context_window(model.as_deref(), used);
            (Some(win), agy_hooks::compute_context_pct(used, win))
        }
        None => (None, None),
    };

    let status = if turn_open {
        if (running || now.saturating_sub(last_ts) < 90_000)
            && now.saturating_sub(last_ts) < WORKING_WINDOW_MS
        {
            "working"
        } else {
            "idle"
        }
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
        .unwrap_or_else(|| "Claude Code".into());

    Some(ClaudeSession {
        id: session_id,
        project,
        cwd,
        status,
        activity: if status == "working" { activity } else { None },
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
    })
}

fn sum_claude_tokens_since(path: &Path, since_ms: u64) -> TokenTotals {
    let Ok(file) = File::open(path) else {
        return TokenTotals::default();
    };
    let reader = BufReader::new(file);
    let mut totals = TokenTotals::default();
    let mut seen: HashSet<String> = HashSet::new();

    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("\"usage\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if v["type"].as_str() != Some("assistant") {
            continue;
        }
        let Some(ts) = v["timestamp"].as_str().and_then(parse_rfc3339_ms) else {
            continue;
        };
        if ts < since_ms {
            continue;
        }
        let usage = &v["message"]["usage"];
        if !usage.is_object() {
            continue;
        }
        let key = format!(
            "{}:{}",
            v["message"]["id"].as_str().unwrap_or(""),
            v["requestId"].as_str().unwrap_or("")
        );
        if !seen.insert(key) {
            continue;
        }
        totals.input += usage["input_tokens"].as_u64().unwrap_or(0);
        totals.output += usage["output_tokens"].as_u64().unwrap_or(0);
        totals.cache_read += usage["cache_read_input_tokens"].as_u64().unwrap_or(0);
        totals.cache_write += usage["cache_creation_input_tokens"].as_u64().unwrap_or(0);
        totals.messages += 1;
    }
    totals
}

struct ScanSnapshot {
    available: bool,
    running: bool,
    model: Option<String>,
    sessions: Vec<ClaudeSession>,
    tokens_today: Option<TokenTotals>,
    inferred_tool: Option<LiveToolState>,
}

fn scan_claude(
    surface: &str,
    token_cache: &mut HashMap<PathBuf, CachedTodayFile>,
) -> ScanSnapshot {
    let running = !super::process::processes_named("claude").is_empty();
    let Some(home) = claude_home().filter(|p| p.is_dir()) else {
        return ScanSnapshot {
            available: running,
            running,
            model: None,
            sessions: vec![],
            tokens_today: None,
            inferred_tool: None,
        };
    };

    let now = now_ms();
    let (day_key, midnight_ms) = local_midnight_ms();
    let projects_dir = home.join("projects");
    let mut files = Vec::new();
    collect_jsonl_files(&projects_dir, &mut files, now.saturating_sub(RECENT_FILE_MS));
    files.sort_by_key(|a| std::cmp::Reverse(a.1));

    let mut combined = TokenTotals::default();
    for (path, mtime_ms) in &files {
        if *mtime_ms < midnight_ms {
            continue;
        }
        let len = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
        let totals = match token_cache.get(path) {
            Some(c) if c.day_key == day_key && c.len == len && c.mtime_ms == *mtime_ms => c.totals,
            _ => {
                let fresh = sum_claude_tokens_since(path, midnight_ms);
                token_cache.insert(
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
        combined.input += totals.input;
        combined.output += totals.output;
        combined.cache_read += totals.cache_read;
        combined.cache_write += totals.cache_write;
        combined.messages += totals.messages;
    }

    let mut sessions = Vec::new();
    for (path, _) in files.iter().take(12) {
        let fallback_id = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let lines = read_tail_lines(path, TAIL_BYTES);
        if let Some(s) = parse_claude_session_lines(&lines, &fallback_id, now, running) {
            if surface != "auto" && s.surface != surface {
                continue;
            }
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

    let inferred_tool = sessions.iter().find_map(|s| {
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

    let model = sessions.iter().find_map(|s| s.model.clone());
    ScanSnapshot {
        available: true,
        running,
        model,
        sessions,
        tokens_today: (combined.messages > 0).then_some(combined),
        inferred_tool,
    }
}

#[derive(Default)]
pub struct ClaudeCodeProvider {
    hub: OnceLock<Arc<Hub>>,
    quota: Mutex<QuotaState>,
    quota_wake: Condvar,
    token_cache: Mutex<HashMap<PathBuf, CachedTodayFile>>,
}

impl ClaudeCodeProvider {
    fn ensure_quota_loaded(&self, hub: &Hub) {
        let path = quota_cache_path(hub);
        let mut st = self.quota.lock().unwrap();
        if st.loaded {
            return;
        }
        st.loaded = true;
        if let Some(c) = load_cached_quota(&path) {
            st.snapshot = QuotaSnapshot {
                connected: false,
                fetching: false,
                limits: c.limits.clone(),
                quota_updated_at: Some(c.updated_at),
                quota_stale: true,
                error: None,
            };
            st.cached = Some(c);
        }
    }

    fn poll_quota_once(&self, hub: &Hub) {
        self.ensure_quota_loaded(hub);
        let now = now_ms();
        {
            let mut st = self.quota.lock().unwrap();
            if now < st.blocked_until {
                return;
            }
            st.snapshot.fetching = true;
        }
        let cache_path = quota_cache_path(hub);
        match fetch_quota() {
            Ok(limits) => {
                let ts = now_ms();
                let mut st = self.quota.lock().unwrap();
                if let Some(prev) = &st.cached
                    && detect_limits_reset(&prev.limits, &limits)
                {
                    st.limits_reset_at = Some(ts);
                }
                let fresh = CachedQuota {
                    limits: limits.clone(),
                    updated_at: ts,
                };
                save_cached_quota(&cache_path, &fresh);
                st.cached = Some(fresh);
                st.snapshot = QuotaSnapshot {
                    connected: true,
                    fetching: false,
                    limits,
                    quota_updated_at: Some(ts),
                    quota_stale: false,
                    error: None,
                };
            }
            Err((retry_ms, err_code)) => {
                let mut st = self.quota.lock().unwrap();
                st.blocked_until = now_ms() + retry_ms.unwrap_or(FAILURE_BACKOFF_MS);
                let (limits, updated_at, stale) = match &st.cached {
                    Some(c) => (c.limits.clone(), Some(c.updated_at), true),
                    None => (vec![], None, false),
                };
                st.snapshot = QuotaSnapshot {
                    connected: false,
                    fetching: false,
                    limits,
                    quota_updated_at: updated_at,
                    quota_stale: stale,
                    error: Some(err_code),
                };
            }
        }
        self.publish(hub);
    }

    fn publish(&self, hub: &Hub) -> bool {
        self.ensure_quota_loaded(hub);
        let surface = agy_hooks::surface_filter(hub);
        let mut snap = {
            let mut cache = self.token_cache.lock().unwrap();
            scan_claude(&surface, &mut cache)
        };
        let pending_approvals = agy_hooks::pending_approvals();
        let live_tool = agy_hooks::live_tool_snapshot().or(snap.inferred_tool);
        let hooks = agy_hooks::claude_hook_status(super::activities::api::port());

        for approval in &pending_approvals {
            if let Some(existing) = snap
                .sessions
                .iter_mut()
                .find(|s| s.id == approval.conversation_id)
            {
                existing.status = "waiting";
                existing.last_event_at = existing.last_event_at.max(approval.created_at);
            } else {
                snap.sessions.insert(
                    0,
                    ClaudeSession {
                        id: approval.conversation_id.clone(),
                        project: approval.project.clone(),
                        cwd: approval.cwd.clone(),
                        status: "waiting",
                        activity: Some(SessionActivity {
                            kind: "run",
                            arg: Some(approval.preview.clone()),
                        }),
                        turn_started_at: Some(approval.created_at),
                        finished_at: None,
                        last_event_at: approval.created_at,
                        model: snap.model.clone(),
                        context_used: None,
                        context_window: None,
                        context_pct: None,
                        context_compacted_at: None,
                        summary: Some(approval.preview.clone()),
                        prompt: None,
                        surface: "cli",
                        last_tool_name: None,
                        last_tool_preview: None,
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
            ID,
            json!({
                "available": snap.available || !quota_snap.limits.is_empty() || !pending_approvals.is_empty(),
                "cliAvailable": snap.available,
                "cliRunning": snap.running,
                "connected": quota_snap.connected,
                "fetching": quota_snap.fetching,
                "limits": quota_snap.limits,
                "quotaUpdatedAt": quota_snap.quota_updated_at,
                "quotaStale": quota_snap.quota_stale,
                "limitsResetAt": limits_reset_at,
                "error": quota_snap.error,
                "model": snap.model,
                "sessions": snap.sessions,
                "tokensToday": snap.tokens_today,
                "pendingApprovals": pending_approvals,
                "liveTool": live_tool,
                "hooks": hooks,
            }),
        );
        snap.running || !pending_approvals.is_empty()
    }
}

impl Provider for ClaudeCodeProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let _ = self.hub.set(hub.clone());

        let hook_self = self.clone();
        let hook_hub = hub.clone();
        agy_hooks::set_change_notifier(Arc::new(move || {
            if agy_hooks::active_provider(&hook_hub) == ID {
                hook_self.publish(&hook_hub);
            }
        }));

        let fast_self = self.clone();
        let fast_hub = hub.clone();
        std::thread::spawn(move || {
            loop {
                agy_hooks::wait_until_active(&fast_hub, ID);
                let running = fast_self.publish(&fast_hub);
                agy_hooks::sleep_or_config_change(if running { ACTIVE_POLL } else { IDLE_POLL });
            }
        });

        std::thread::spawn(move || {
            loop {
                agy_hooks::wait_until_active(&hub, ID);
                self.poll_quota_once(&hub);
                let running = !super::process::processes_named("claude").is_empty();
                let wait = if running {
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
        let hub = self.hub.get().ok_or("claude: not started")?;
        match action {
            "refreshLimits" => {
                let mut st = self.quota.lock().unwrap();
                let ok = st
                    .last_manual_refresh
                    .is_none_or(|at| at.elapsed() >= MANUAL_REFRESH_MIN_GAP);
                if ok {
                    st.last_manual_refresh = Some(Instant::now());
                    st.blocked_until = 0;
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
                    .and_then(agy_hooks::ApprovalDecision::parse)
                    .ok_or("invalid approval decision")?;
                let resolved = agy_hooks::resolve_approval(id, decision);
                Ok(json!({ "resolved": resolved }))
            }
            "installHooks" => {
                let status = agy_hooks::install_claude_hooks(super::activities::api::port())?;
                self.publish(hub);
                Ok(serde_json::to_value(status).unwrap_or(Value::Null))
            }
            "uninstallHooks" => {
                let status = agy_hooks::uninstall_claude_hooks(super::activities::api::port())?;
                self.publish(hub);
                Ok(serde_json::to_value(status).unwrap_or(Value::Null))
            }
            "testApproval" => {
                let id = agy_hooks::trigger_test_approval();
                Ok(json!({ "id": id }))
            }
            _ => Err(format!("claude: unsupported action '{action}'")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_claude_usage_windows_with_5h_first() {
        let raw = json!({
            "five_hour": { "utilization": 34.5, "resets_at": "2026-12-05T14:00:00Z" },
            "seven_day": { "utilization": 18.0, "resets_at": "2026-12-10T00:00:00Z" }
        });
        let limits = parse_usage_json(&raw);
        assert_eq!(limits.len(), 2);
        assert_eq!(limits[0].window, "5h");
        assert_eq!(limits[0].used_pct, 34.5);
        assert_eq!(limits[1].window, "weekly");
        assert_eq!(limits[1].used_pct, 18.0);
    }

    #[test]
    fn parses_claude_transcript_sessions_and_deduplicates_tokens() {
        let now = now_ms();
        let ts = chrono::Utc::now().to_rfc3339();
        let lines = vec![
            json!({
                "type": "user",
                "sessionId": "s1",
                "cwd": r"C:\dev\myisland",
                "timestamp": ts,
                "message": { "content": "Refactor the navbar" }
            })
            .to_string(),
            json!({
                "type": "assistant",
                "sessionId": "s1",
                "timestamp": ts,
                "requestId": "req1",
                "message": {
                    "id": "msg1",
                    "model": "claude-sonnet-4-6",
                    "content": [{ "type": "tool_use", "name": "Edit", "input": { "file_path": "src/App.tsx" } }]
                }
            })
            .to_string(),
        ];

        let session = parse_claude_session_lines(&lines, "fallback", now, true).unwrap();
        assert_eq!(session.id, "s1");
        assert_eq!(session.project, "myisland");
        assert_eq!(session.status, "working");
        assert_eq!(session.model.as_deref(), Some("claude-sonnet-4-6"));
        assert_eq!(session.last_tool_name.as_deref(), Some("Edit"));
        assert_eq!(session.activity.as_ref().unwrap().kind, "edit");
        assert_eq!(session.activity.as_ref().unwrap().arg.as_deref(), Some("App.tsx"));
    }

    #[test]
    fn extracts_claude_context_window_and_detects_compaction() {
        let now = now_ms();
        let ts1 = "2026-12-09T10:00:00Z";
        let ts2 = "2026-12-09T10:05:00Z";
        let lines = vec![
            json!({
                "type": "assistant",
                "sessionId": "s2",
                "timestamp": ts1,
                "message": {
                    "model": "claude-sonnet-4-6",
                    "usage": { "input_tokens": 12_000, "cache_read_input_tokens": 148_000, "cache_creation_input_tokens": 10_000 },
                    "content": [{ "type": "text", "text": "Working on it." }]
                }
            })
            .to_string(),
            json!({
                "type": "assistant",
                "sessionId": "s2",
                "timestamp": ts2,
                "message": {
                    "model": "claude-sonnet-4-6",
                    "usage": { "input_tokens": 4_000, "cache_read_input_tokens": 36_000, "cache_creation_input_tokens": 0 },
                    "content": [{ "type": "text", "text": "Compacted and ready." }]
                }
            })
            .to_string(),
        ];

        let session = parse_claude_session_lines(&lines, "fallback", now, false).unwrap();
        assert_eq!(session.context_used, Some(40_000));
        assert_eq!(session.context_window, Some(200_000));
        assert_eq!(session.context_pct, Some(20.0));
        assert!(session.context_compacted_at.is_some());
    }
}
