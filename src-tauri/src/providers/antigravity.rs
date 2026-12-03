//! Google Antigravity integration:
//! - Read-only plan quota from the running Antigravity Desktop app's local language server
//!   (CSRF token stays in-process and is never published to the UI).
//! - Persists the last successful Desktop quota reading + timestamp (`antigravity-quota.json`)
//!   so the UI can display it explicitly labelled as stale when the Desktop app is closed.
//! - Read-only Antigravity CLI (`agy`) session, workspace, model, and today's token telemetry
//!   from `~/.gemini/antigravity-cli/`. Never writes to `~/.gemini`.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, UNIX_EPOCH};

use chrono::{DateTime, Local, TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::Manager;

use super::{Provider, now_ms};
use crate::hub::Hub;
use crate::settings::Settings;

/// Desktop quota poll cadence while connected.
const CONNECTED_POLL: Duration = Duration::from_secs(60);
/// Desktop quota poll cadence while disconnected (cheap: PowerShell only runs if a server PID exists).
const DISCONNECTED_POLL: Duration = Duration::from_secs(15);
/// Fast local CLI poll cadence while `agy` is running (file metadata / tail read only).
const CLI_ACTIVE_POLL: Duration = Duration::from_secs(3);
/// Slow local CLI poll cadence when `agy` is not running.
const CLI_IDLE_POLL: Duration = Duration::from_secs(15);
/// How long a freshly-detected quota reset flag stays set for peek notifications.
const LIMITS_RESET_VISIBLE_MS: u64 = 12_000;
/// Unclosed CLI turns older than this drop from `working` to `idle` so crashes never stick.
const CLI_WORKING_TIMEOUT_MS: u64 = 5 * 60_000;
/// Finished CLI turns stay `done` for this long before dropping to `idle`.
const CLI_DONE_WINDOW_MS: u64 = 10 * 60_000;
/// Minimum interval between manual `refreshLimits` triggers.
const MANUAL_REFRESH_MIN_GAP: Duration = Duration::from_secs(5);
/// Tail size read from `history.jsonl` and `transcript.jsonl` for session state.
const HISTORY_TAIL_BYTES: u64 = 256 * 1024;
const TRANSCRIPT_TAIL_BYTES: u64 = 192 * 1024;

/// Antigravity Desktop exe, `null` for the default install.
const EXE_KEY: &str = "agents.antigravityExe";
const QUOTA_CACHE_FILE: &str = "antigravity-quota.json";
const LANGUAGE_SERVERS: [&str; 2] = ["language_server_windows_x64", "language_server"];

#[derive(Clone, Deserialize)]
struct LocalServer {
    port: u16,
    csrf: String,
}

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

#[derive(Clone, Debug)]
struct DesktopSnapshot {
    available: bool,
    connected: bool,
    limits: Vec<LimitItem>,
    quota_updated_at: Option<u64>,
    quota_stale: bool,
    error: Option<&'static str>,
}

#[derive(Default)]
struct CachedTodayFile {
    day_key: String,
    len: u64,
    mtime_ms: u64,
    totals: TokenTotals,
}

#[derive(Default)]
struct DesktopState {
    server: Option<LocalServer>,
    cached_quota: Option<CachedQuota>,
    quota_loaded: bool,
    limits_reset_at: Option<u64>,
    last_check: Option<Instant>,
    last_manual_refresh: Option<Instant>,
    last_snapshot: Option<DesktopSnapshot>,
}

/// The default per-user Desktop install.
fn default_executable() -> PathBuf {
    PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default())
        .join("Programs")
        .join("Antigravity")
        .join("Antigravity.exe")
}

/// The exe set in the settings, else the default install.
fn executable(hub: &Hub) -> PathBuf {
    hub.app()
        .state::<Settings>()
        .get(EXE_KEY)
        .and_then(|v| {
            v.as_str()
                .filter(|s| !s.trim().is_empty())
                .map(PathBuf::from)
        })
        .unwrap_or_else(default_executable)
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

/// User's `~/.gemini/antigravity-cli` folder (strictly read-only).
fn cli_root() -> Option<PathBuf> {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(home).join(".gemini").join("antigravity-cli"))
}

/// Language servers running from Antigravity's install folder, found by name in
/// the process list: no other process is inspected.
fn language_servers(exe: &Path) -> Vec<u32> {
    let Some(dir) = exe.parent().map(|d| d.to_string_lossy().to_lowercase()) else {
        return vec![];
    };
    LANGUAGE_SERVERS
        .iter()
        .flat_map(|stem| super::process::processes_named(stem))
        .filter(|(_, path)| path.to_string_lossy().to_lowercase().starts_with(&dir))
        .map(|(pid, _)| pid)
        .take(8)
        .collect()
}

/// Ports and CSRF tokens of these language servers (read from their command lines).
#[cfg(windows)]
fn discover(pids: &[u32]) -> Vec<LocalServer> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const TIMEOUT: Duration = Duration::from_secs(8);
    if pids.is_empty() {
        return vec![];
    }
    let pids = pids
        .iter()
        .map(u32::to_string)
        .collect::<Vec<_>>()
        .join(",");
    let script = format!(
        r#"$ErrorActionPreference='Stop'; $items=@(); foreach($id in @({pids})) {{ $p=Get-CimInstance Win32_Process -Filter "ProcessId=$id"; if($p) {{ $csrf=[regex]::Match([string]$p.CommandLine,'--csrf_token[=\s]+([^\s"]+)').Groups[1].Value; if($csrf) {{ Get-NetTCPConnection -State Listen -OwningProcess $id -ErrorAction SilentlyContinue | Where-Object {{$_.LocalAddress -eq '127.0.0.1'}} | ForEach-Object {{ $items += @{{port=$_.LocalPort;csrf=$csrf}} }} }} }} }}; ConvertTo-Json -InputObject @($items) -Compress"#
    );
    let shell = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_default())
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let Ok(mut child) = Command::new(shell)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
    else {
        return vec![];
    };
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(None) if started.elapsed() < TIMEOUT => {
                std::thread::sleep(Duration::from_millis(100))
            }
            Ok(Some(_)) => return vec![],
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return vec![];
            }
        }
    }
    let mut output = String::new();
    if let Some(stdout) = child.stdout.take() {
        let _ = stdout.take(16 * 1024).read_to_string(&mut output);
    }
    serde_json::from_str::<Vec<LocalServer>>(output.trim_start_matches('\u{feff}').trim())
        .unwrap_or_default()
        .into_iter()
        .filter(|s| s.port > 0 && !s.csrf.is_empty())
        .take(8)
        .collect()
}

#[cfg(not(windows))]
fn discover(_pids: &[u32]) -> Vec<LocalServer> {
    vec![]
}

fn parse_limits(payload: &Value) -> Vec<LimitItem> {
    let Some(groups) = payload
        .pointer("/response/groups")
        .and_then(Value::as_array)
    else {
        return vec![];
    };
    let mut limits = vec![];
    for (i, group) in groups.iter().take(8).enumerate() {
        let label = group["displayName"]
            .as_str()
            .unwrap_or("Antigravity")
            .to_string();
        let Some(buckets) = group["buckets"].as_array() else {
            continue;
        };
        for bucket in buckets.iter().take(8) {
            let Some(remaining) = bucket["remainingFraction"]
                .as_f64()
                .filter(|r| (0.0..=1.0).contains(r))
            else {
                continue;
            };
            let window = bucket["window"].as_str().unwrap_or("quota").to_string();
            let resets_at = bucket["resetTime"]
                .as_str()
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|d| d.timestamp_millis());
            limits.push(LimitItem {
                id: format!("antigravity-{i}-{window}"),
                label: label.clone(),
                window,
                used_pct: (1.0 - remaining) * 100.0,
                resets_at,
            });
        }
    }
    limits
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

/// The server's quota limits; `None` when it can't be read or has none.
fn quota(server: &LocalServer) -> Option<Vec<LimitItem>> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .timeout_global(Some(Duration::from_secs(3)))
        .build()
        .into();
    let url = format!(
        "http://127.0.0.1:{}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
        server.port
    );
    let mut response = agent
        .post(&url)
        .header("x-codeium-csrf-token", &server.csrf)
        .header("Connect-Protocol-Version", "1")
        .header("Content-Type", "application/json")
        .send(b"{}")
        .ok()?;
    let body = response
        .body_mut()
        .with_config()
        .limit(512 * 1024)
        .read_to_string()
        .ok()?;
    let limits = parse_limits(&serde_json::from_str(&body).ok()?);
    (!limits.is_empty()).then_some(limits)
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
        .find(|l| !l.is_empty() && !l.starts_with("<USER_REQUEST>") && !l.starts_with("</USER_REQUEST>"))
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
            _ => {}
        }
    }

    saw_any.then_some(ParsedTranscript {
        turn_started_at,
        finished_at,
        last_event_at,
        model,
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

fn read_cli_snapshot(token_cache: &mut HashMap<PathBuf, CachedTodayFile>) -> CliSnapshot {
    let running = !super::process::processes_named("agy").is_empty();
    let Some(root) = cli_root().filter(|p| p.is_dir()) else {
        return CliSnapshot {
            available: running,
            running,
            model: None,
            sessions: vec![],
            tokens_today: None,
        };
    };

    let now = now_ms();
    let configured_model = read_cli_settings_model(&root);
    let history = parse_history(&root);

    // Candidate conversations: recent entries from history.jsonl + any recently written brain transcripts.
    let mut candidates: HashMap<String, u64> = HashMap::new();
    for (id, h) in &history {
        candidates.insert(id.clone(), h.timestamp);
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
                    .and_modify(|prev| *prev = (*prev).max(mt))
                    .or_insert(mt);
            }
        }
    }

    let mut ranked: Vec<(String, u64)> = candidates.into_iter().collect();
    ranked.sort_by_key(|a| std::cmp::Reverse(a.1));
    ranked.truncate(6);

    let mut sessions = Vec::new();
    for (id, hist_ts) in ranked {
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
        let parsed = parse_transcript_lines(&read_tail_lines(&transcript_path, TRANSCRIPT_TAIL_BYTES));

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

        let (status, activity, turn_started_at, finished_at, summary, model, prompt) =
            if let Some(p) = parsed {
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
    let tokens_today = collect_today_tokens(&root, token_cache);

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
    desktop: Mutex<DesktopState>,
    token_cache: Mutex<HashMap<PathBuf, CachedTodayFile>>,
}

impl AntigravityProvider {
    fn refresh_desktop(&self, hub: &Hub, force: bool) -> DesktopSnapshot {
        let exe = executable(hub);
        let cache_path = quota_cache_path(hub);

        let (cached_server, should_poll, existing_snapshot) = {
            let mut st = self.desktop.lock().unwrap();
            if !st.quota_loaded {
                st.cached_quota = load_cached_quota(&cache_path);
                st.quota_loaded = true;
            }
            let due = force
                || match (&st.last_check, &st.last_snapshot) {
                    (None, _) => true,
                    (Some(at), Some(snap)) => {
                        let gap = if snap.connected {
                            CONNECTED_POLL
                        } else {
                            DISCONNECTED_POLL
                        };
                        at.elapsed() >= gap
                    }
                    (Some(at), None) => at.elapsed() >= DISCONNECTED_POLL,
                };
            (st.server.clone(), due, st.last_snapshot.clone())
        };

        if !should_poll && let Some(snap) = existing_snapshot {
            return snap;
        }

        let mut pids = None;
        let found = cached_server
            .and_then(|s| quota(&s).map(|limits| (s, limits)))
            .or_else(|| {
                discover(pids.insert(language_servers(&exe)))
                    .into_iter()
                    .find_map(|s| quota(&s).map(|limits| (s, limits)))
            });

        let connected = found.is_some();
        let running = connected || pids.is_some_and(|p| !p.is_empty());
        let (server, live_limits) = found.unzip();
        let now = now_ms();

        let mut st = self.desktop.lock().unwrap();
        st.server = server;
        st.last_check = Some(Instant::now());

        let snapshot = if let Some(limits) = live_limits {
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
            DesktopSnapshot {
                available: true,
                connected: true,
                limits,
                quota_updated_at: Some(now),
                quota_stale: false,
                error: None,
            }
        } else {
            let (limits, quota_updated_at, quota_stale) = match &st.cached_quota {
                Some(cached) => (cached.limits.clone(), Some(cached.updated_at), true),
                None => (vec![], None, false),
            };
            DesktopSnapshot {
                available: running || exe.is_file(),
                connected: false,
                limits,
                quota_updated_at,
                quota_stale,
                error: Some(if running {
                    "service-unavailable"
                } else {
                    "not-running"
                }),
            }
        };

        st.last_snapshot = Some(snapshot.clone());
        snapshot
    }

    /// Publishes combined Desktop + CLI state; returns whether CLI is actively running.
    fn publish(&self, hub: &Hub, force_desktop: bool) -> bool {
        let exe = executable(hub);
        let desktop = self.refresh_desktop(hub, force_desktop);
        let cli = {
            let mut cache = self.token_cache.lock().unwrap();
            read_cli_snapshot(&mut cache)
        };
        let now = now_ms();
        let limits_reset_at = {
            let mut st = self.desktop.lock().unwrap();
            if st
                .limits_reset_at
                .is_some_and(|at| now.saturating_sub(at) > LIMITS_RESET_VISIBLE_MS)
            {
                st.limits_reset_at = None;
            }
            st.limits_reset_at
        };

        hub.publish(
            self.id(),
            json!({
                "available": desktop.available || cli.available || !desktop.limits.is_empty(),
                "desktopAvailable": desktop.available,
                "cliAvailable": cli.available,
                "cliRunning": cli.running,
                "exe": exe,
                "defaultExe": default_executable(),
                "connected": desktop.connected,
                "limits": desktop.limits,
                "quotaUpdatedAt": desktop.quota_updated_at,
                "quotaStale": desktop.quota_stale,
                "limitsResetAt": limits_reset_at,
                "error": desktop.error,
                "model": cli.model,
                "sessions": cli.sessions,
                "tokensToday": cli.tokens_today,
            }),
        );
        cli.running
    }
}

impl Provider for AntigravityProvider {
    fn id(&self) -> &'static str {
        "antigravity"
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let _ = self.hub.set(hub.clone());
        std::thread::spawn(move || {
            let mut first = true;
            loop {
                let cli_running = self.publish(&hub, first);
                first = false;
                std::thread::sleep(if cli_running {
                    CLI_ACTIVE_POLL
                } else {
                    CLI_IDLE_POLL
                });
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let hub = self.hub.get().ok_or("antigravity: not started")?;
        match action {
            "pickExe" => {
                Ok(crate::dialog::pick_file("Antigravity", "*.exe")
                    .map_or(Value::Null, Value::String))
            }
            // A new exe path (`null` or empty: the default install).
            "setExe" => {
                let exe = payload.as_str().map(str::trim).filter(|s| !s.is_empty());
                crate::settings::set(
                    hub.app(),
                    EXE_KEY,
                    exe.map_or(Value::Null, |s| Value::String(s.into())),
                );
                {
                    let mut st = self.desktop.lock().unwrap();
                    st.server = None;
                    st.last_check = None;
                }
                self.publish(hub, true);
                Ok(Value::Null)
            }
            "refreshLimits" => {
                let allowed = {
                    let mut st = self.desktop.lock().unwrap();
                    let ok = st
                        .last_manual_refresh
                        .is_none_or(|at| at.elapsed() >= MANUAL_REFRESH_MIN_GAP);
                    if ok {
                        st.last_manual_refresh = Some(Instant::now());
                    }
                    ok
                };
                if allowed {
                    self.publish(hub, true);
                }
                Ok(Value::Null)
            }
            "launch" => {
                let exe = executable(hub);
                if !exe.is_file() {
                    return Err(format!("Antigravity not found at {}", exe.display()));
                }
                std::process::Command::new(exe)
                    .spawn()
                    .map_err(|e| format!("couldn't start Antigravity: {e}"))?;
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
            _ => Err(format!("antigravity: unsupported action '{action}'")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_remaining_fractions_and_reset_dates() {
        let data = json!({"response":{"groups":[{"displayName":"Gemini Models","buckets":[{"window":"5h","remainingFraction":0.75,"resetTime":"2026-11-03T08:22:05Z"},{"window":"weekly","remainingFraction":0.4}]}]}});
        let limits = parse_limits(&data);
        assert_eq!(limits.len(), 2);
        assert_eq!(limits[0].used_pct, 25.0);
        assert_eq!(limits[0].label, "Gemini Models");
        assert!(limits[0].resets_at.unwrap() > 0);
        assert_eq!(limits[1].resets_at, None);
    }

    #[test]
    fn skips_out_of_range_and_missing_fractions() {
        let data = json!({"response":{"groups":[{"buckets":[{"remainingFraction":2.0},{"window":"5h"}]}]}});
        assert!(parse_limits(&data).is_empty());
        assert!(parse_limits(&json!({})).is_empty());
    }

    #[test]
    fn detects_quota_reset_drop_and_rollover() {
        let prev = vec![LimitItem {
            id: "antigravity-0-5h".into(),
            label: "Gemini Models".into(),
            window: "5h".into(),
            used_pct: 64.0,
            resets_at: Some(1_700_000_000_000),
        }];
        let reset = vec![LimitItem {
            id: "antigravity-0-5h".into(),
            label: "Gemini Models".into(),
            window: "5h".into(),
            used_pct: 0.0,
            resets_at: Some(1_700_018_000_000),
        }];
        let normal = vec![LimitItem {
            id: "antigravity-0-5h".into(),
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
                id: "antigravity-0-5h".into(),
                label: "Gemini Models".into(),
                window: "5h".into(),
                used_pct: 32.5,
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
}
