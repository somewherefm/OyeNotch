//! Antigravity lifecycle hook broker (`POST 127.0.0.1:5199/agy/hook`) and
//! strictly opt-in `~/.gemini/config/hooks.json` installer/uninstaller.
//!
//! Safety guarantees:
//! - Never modifies `~/.gemini/config/hooks.json` automatically on startup; only
//!   when the user explicitly clicks Install / Uninstall in Settings.
//! - Creates a one-time backup (`hooks.json.myisland.bak`) before first edit and
//!   preserves all other user-defined top-level hooks.
//! - Fail-safe by construction: the generated `curl.exe` hook command has a 1s
//!   connect timeout and `|| echo {"decision":"ask"}` fallback, and our Rust
//!   long-poll waiter times out at 45s (under curl's 50s and hook's 55s limit)
//!   returning `{"decision":"ask"}` so `agy` never hangs.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tauri::Manager;

use super::now_ms;
use crate::hub::Hub;
use crate::settings::Settings;

pub const ACTIVE_PROVIDER_KEY: &str = "agents.activeProvider";
pub const SURFACE_KEY: &str = "agents.surface";
pub const APPROVAL_MODE_KEY: &str = "agents.hooks.approvalMode";
pub const MIRROR_PHONE_KEY: &str = "agents.hooks.mirrorToPhone";

/// Infers a model's context window size in tokens when the provider transcript
/// doesn't emit an explicit `model_context_window` field.
///
/// If a session's observed `used` token count already exceeds 200k on a Claude
/// or unknown model (e.g. 1M beta context), promotes the window to 1M so the
/// reported percentage stays honest rather than pinning at 100%.
pub fn infer_context_window(model: Option<&str>, used: u64) -> u64 {
    let lower = model.unwrap_or("").to_ascii_lowercase();
    if lower.contains("gemini") {
        return 1_000_000;
    }
    if lower.contains("claude") {
        if lower.contains("1m") || used > 200_000 {
            return 1_000_000;
        }
        return 200_000;
    }
    if lower.contains("gpt-5") || lower.contains("codex") {
        return if used > 400_000 { 1_000_000 } else { 400_000 };
    }
    if used > 200_000 {
        1_000_000
    } else {
        200_000
    }
}

/// Returns true when a session's active context drops sharply (>=35% decrease
/// from at least 30k tokens), indicating an auto-compaction or context reset.
pub fn is_compaction_drop(prev: Option<u64>, current: u64) -> bool {
    match prev {
        Some(p) if p >= 30_000 && current > 0 => current.saturating_mul(100) <= p.saturating_mul(65),
        _ => false,
    }
}

/// Computes a clamped `[0.0, 100.0]` context fill percentage.
pub fn compute_context_pct(used: u64, window: u64) -> Option<f64> {
    if used == 0 || window == 0 {
        return None;
    }
    Some(((used as f64 / window as f64) * 100.0).clamp(0.0, 100.0))
}

const CLAUDE_HOOK_MARKER: &str = "/claude/hook";

const MYISLAND_HOOK_KEY: &str = "myisland";
const APPROVAL_WAIT_TIMEOUT: Duration = Duration::from_secs(45);
const LIVE_TOOL_STALE_MS: u64 = 90_000;
const MAX_PENDING_APPROVALS: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ApprovalDecision {
    Allow,
    Deny,
    Ask,
}

impl ApprovalDecision {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "allow" => Some(Self::Allow),
            "deny" => Some(Self::Deny),
            "ask" => Some(Self::Ask),
            _ => None,
        }
    }

    pub fn to_hook_json(self) -> Value {
        match self {
            Self::Allow => json!({ "decision": "allow", "reason": "Approved in OyeNotch" }),
            Self::Deny => json!({ "decision": "deny", "reason": "Denied in OyeNotch" }),
            Self::Ask => json!({ "decision": "ask" }),
        }
    }

    pub fn to_claude_hook_json(self) -> Value {
        match self {
            Self::Allow => json!({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "allow",
                    "permissionDecisionReason": "Approved in OyeNotch"
                }
            }),
            Self::Deny => json!({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": "Denied in OyeNotch"
                }
            }),
            Self::Ask => json!({}),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingApproval {
    pub id: String,
    pub conversation_id: String,
    pub project: String,
    pub cwd: Option<String>,
    pub tool_name: String,
    pub category: String,
    pub preview: String,
    pub created_at: u64,
    pub expires_at: u64,
    pub is_test: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveToolState {
    pub conversation_id: String,
    pub project: String,
    pub tool_name: String,
    pub category: String,
    pub preview: String,
    pub in_progress: bool,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HookInstallStatus {
    pub installed: bool,
    pub hooks_path: String,
    pub has_backup: bool,
    pub port: u16,
    pub preview_json: String,
}

type Waiter = Arc<(Mutex<Option<ApprovalDecision>>, Condvar)>;

struct BrokerInner {
    next_id: AtomicU64,
    pending: Mutex<Vec<PendingApproval>>,
    waiters: Mutex<HashMap<String, Waiter>>,
    live_tools: Mutex<HashMap<String, LiveToolState>>,
    on_change: Mutex<Vec<Arc<dyn Fn() + Send + Sync>>>,
    config_epoch: Mutex<u64>,
    config_cv: Condvar,
}

impl Default for BrokerInner {
    fn default() -> Self {
        Self {
            next_id: AtomicU64::new(1),
            pending: Mutex::default(),
            waiters: Mutex::default(),
            live_tools: Mutex::default(),
            on_change: Mutex::default(),
            config_epoch: Mutex::new(0),
            config_cv: Condvar::new(),
        }
    }
}

static BROKER: OnceLock<Arc<BrokerInner>> = OnceLock::new();

fn broker() -> &'static Arc<BrokerInner> {
    BROKER.get_or_init(|| Arc::new(BrokerInner::default()))
}

/// Active AI provider id (`"antigravity"` | `"claude"` | `"codex"`).
pub fn active_provider(hub: &Hub) -> String {
    let raw = hub
        .app()
        .state::<Settings>()
        .get(ACTIVE_PROVIDER_KEY)
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_else(|| "antigravity".into());
    match raw.as_str() {
        "claude" | "codex" => raw,
        _ => "antigravity".into(),
    }
}

/// Active surface filter (`"auto"` | `"cli"` | `"app"`).
pub fn surface_filter(hub: &Hub) -> String {
    let raw = hub
        .app()
        .state::<Settings>()
        .get(SURFACE_KEY)
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_else(|| "auto".into());
    match raw.as_str() {
        "cli" | "app" => raw,
        _ => "auto".into(),
    }
}

/// Wakes all sleeping AI agent provider loops when `agents.activeProvider` or `agents.surface` changes.
pub fn notify_agent_config_changed() {
    let b = broker();
    let mut epoch = b.config_epoch.lock().unwrap();
    *epoch = epoch.wrapping_add(1);
    b.config_cv.notify_all();
}

/// Blocks with 0% CPU until `provider_id` is the active agent provider.
pub fn wait_until_active(hub: &Hub, provider_id: &str) {
    let b = broker();
    let mut epoch = b.config_epoch.lock().unwrap();
    while active_provider(hub) != provider_id {
        epoch = b.config_cv.wait(epoch).unwrap();
    }
}

/// Sleeps for up to `dur`, waking early if active provider or surface settings change.
pub fn sleep_or_config_change(dur: Duration) {
    let b = broker();
    let epoch = b.config_epoch.lock().unwrap();
    let cur = *epoch;
    let _ = b.config_cv.wait_timeout_while(epoch, dur, |e| *e == cur);
}

/// Registers an immediate-republish callback for an AI provider.
pub fn set_change_notifier(cb: Arc<dyn Fn() + Send + Sync>) {
    broker().on_change.lock().unwrap().push(cb);
}

fn notify_changed() {
    let cbs: Vec<_> = broker().on_change.lock().unwrap().clone();
    for cb in cbs {
        cb();
    }
}

/// Returns currently active pending approvals (pruning expired entries).
pub fn pending_approvals() -> Vec<PendingApproval> {
    let now = now_ms();
    let mut list = broker().pending.lock().unwrap();
    list.retain(|p| p.expires_at > now);
    list.clone()
}

/// Returns whether Phone Bridge should mirror pending approvals.
pub fn mirror_to_phone_enabled(app: &tauri::AppHandle) -> bool {
    let settings = app.state::<Settings>();
    settings
        .get(MIRROR_PHONE_KEY)
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

/// Returns the freshest non-stale live tool event across conversations.
pub fn live_tool_snapshot() -> Option<LiveToolState> {
    let now = now_ms();
    let mut map = broker().live_tools.lock().unwrap();
    map.retain(|_, v| now.saturating_sub(v.updated_at) <= LIVE_TOOL_STALE_MS);
    map.values()
        .max_by_key(|v| (v.in_progress, v.updated_at))
        .cloned()
}

/// Resolves a pending approval by id (from the notch card or authenticated Phone Bridge).
pub fn resolve_approval(id: &str, decision: ApprovalDecision) -> bool {
    let removed = {
        let mut list = broker().pending.lock().unwrap();
        let before = list.len();
        list.retain(|p| p.id != id);
        list.len() < before
    };
    let waiter = broker().waiters.lock().unwrap().remove(id);
    if let Some(w) = waiter {
        let (lock, cv) = &*w;
        *lock.lock().unwrap() = Some(decision);
        cv.notify_all();
    }
    if removed {
        notify_changed();
    }
    removed
}

/// Spawns a safe, non-executing sample approval card so the user can test notch
/// & Phone Bridge approval flows directly from Settings.
pub fn trigger_test_approval() -> String {
    let now = now_ms();
    let id = format!("test-{}", broker().next_id.fetch_add(1, Ordering::Relaxed));
    let item = PendingApproval {
        id: id.clone(),
        conversation_id: "test-preview".into(),
        project: "OyeNotch".into(),
        cwd: None,
        tool_name: "run_command".into(),
        category: "command".into(),
        preview: "cargo test --lib  (test preview — does not run anything)".into(),
        created_at: now,
        expires_at: now + 30_000,
        is_test: true,
    };
    {
        let mut list = broker().pending.lock().unwrap();
        list.retain(|p| !p.is_test);
        list.insert(0, item);
    }
    notify_changed();

    // Auto-expire the test card cleanly after 30s if untouched.
    let expire_id = id.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(30));
        let mut list = broker().pending.lock().unwrap();
        let before = list.len();
        list.retain(|p| p.id != expire_id);
        let changed = list.len() < before;
        drop(list);
        if changed {
            notify_changed();
        }
    });
    id
}

/// Handles an incoming `POST /agy/hook` JSON payload from Antigravity's hook runner.
/// Blocks ONLY when `PreToolUse` requires interactive approval (up to 45s), always
/// returning a valid Antigravity hook JSON object.
pub fn handle_hook_payload(body: &str, app: &tauri::AppHandle) -> (u16, Value) {
    let payload: Value = match serde_json::from_str(body) {
        Ok(v) => v,
        Err(e) => {
            return (
                400,
                json!({ "decision": "ask", "error": format!("invalid JSON: {e}") }),
            );
        }
    };

    let event = payload["hookEventName"]
        .as_str()
        .unwrap_or_default()
        .trim();
    let conv_id = payload["conversationId"]
        .as_str()
        .unwrap_or("default")
        .to_string();
    let cwd = payload["cwd"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| {
            payload["workspacePaths"]
                .as_array()
                .and_then(|a| a.first())
                .and_then(Value::as_str)
                .map(String::from)
        });
    let project = cwd
        .as_deref()
        .map(project_name_from_path)
        .unwrap_or_else(|| "Antigravity".to_string());

    let now = now_ms();

    match event {
        "SessionStart" => {
            broker().live_tools.lock().unwrap().remove(&conv_id);
            notify_changed();
            (200, json!({}))
        }
        "Stop" => {
            broker().live_tools.lock().unwrap().remove(&conv_id);
            notify_changed();
            (200, json!({}))
        }
        "PostToolUse" => {
            let tool_name = payload["toolCall"]["name"]
                .as_str()
                .unwrap_or("tool")
                .to_string();
            let category = classify_tool(&tool_name).to_string();
            let preview = summarize_tool_args(&tool_name, &payload["toolCall"]["args"]);
            broker().live_tools.lock().unwrap().insert(
                conv_id.clone(),
                LiveToolState {
                    conversation_id: conv_id,
                    project,
                    tool_name,
                    category,
                    preview,
                    in_progress: false,
                    updated_at: now,
                },
            );
            notify_changed();
            (200, json!({}))
        }
        "PreToolUse" => {
            let tool_name = payload["toolCall"]["name"]
                .as_str()
                .unwrap_or("tool")
                .to_string();
            let category = classify_tool(&tool_name);
            let preview = summarize_tool_args(&tool_name, &payload["toolCall"]["args"]);

            // Record live tool immediately for the compact pill & TwoCode pet mood.
            broker().live_tools.lock().unwrap().insert(
                conv_id.clone(),
                LiveToolState {
                    conversation_id: conv_id.clone(),
                    project: project.clone(),
                    tool_name: tool_name.clone(),
                    category: category.to_string(),
                    preview: preview.clone(),
                    in_progress: true,
                    updated_at: now,
                },
            );

            let mode = app
                .state::<Settings>()
                .get(APPROVAL_MODE_KEY)
                .and_then(|v| v.as_str().map(String::from))
                .unwrap_or_else(|| "commands".into());

            if !should_prompt_approval(&mode, &tool_name, category) {
                notify_changed();
                return (200, ApprovalDecision::Ask.to_hook_json());
            }

            let decision = wait_for_approval(PendingApproval {
                id: format!("agy-{}", broker().next_id.fetch_add(1, Ordering::Relaxed)),
                conversation_id: conv_id,
                project,
                cwd,
                tool_name,
                category: category.to_string(),
                preview,
                created_at: now,
                expires_at: now + APPROVAL_WAIT_TIMEOUT.as_millis() as u64,
                is_test: false,
            });
            (200, decision.to_hook_json())
        }
        _ => (200, json!({})),
    }
}

fn wait_for_approval(approval: PendingApproval) -> ApprovalDecision {
    let id = approval.id.clone();
    let waiter: Waiter = Arc::new((Mutex::new(None), Condvar::new()));
    {
        let mut pending = broker().pending.lock().unwrap();
        if pending.len() >= MAX_PENDING_APPROVALS {
            return ApprovalDecision::Ask;
        }
        pending.push(approval);
    }
    broker()
        .waiters
        .lock()
        .unwrap()
        .insert(id.clone(), waiter.clone());
    notify_changed();

    let (lock, cv) = &*waiter;
    let guard = lock.lock().unwrap();
    let (guard, _) = cv
        .wait_timeout_while(guard, APPROVAL_WAIT_TIMEOUT, |d| d.is_none())
        .unwrap();
    let decision = guard.unwrap_or(ApprovalDecision::Ask);
    drop(guard);

    // Ensure cleanup if we timed out without an explicit resolve call.
    broker().waiters.lock().unwrap().remove(&id);
    let mut pending = broker().pending.lock().unwrap();
    let before = pending.len();
    pending.retain(|p| p.id != id);
    let changed = pending.len() < before;
    drop(pending);
    if changed {
        notify_changed();
    }
    decision
}

/// Maps Antigravity tool names into semantic categories for live pills & pet moods.
pub fn classify_tool(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "read_file"
            | "read"
            | "view_file"
            | "view_file_outline"
            | "view_code_item"
            | "list_dir"
            | "find_by_name"
            | "grep_search"
            | "grep"
            | "glob"
            | "websearch"
            | "webfetch"
            | "search_web"
            | "read_url_content"
            | "read_resource"
            | "list_resources"
    ) || lower.starts_with("read_")
        || lower.starts_with("view_")
        || lower.starts_with("list_")
        || lower.starts_with("search_")
    {
        "reading"
    } else if matches!(
        lower.as_str(),
        "write_file"
            | "write"
            | "edit_file"
            | "edit"
            | "multiedit"
            | "notebookedit"
            | "apply_patch"
            | "write_to_file"
            | "replace_file_content"
            | "multi_replace_file_content"
            | "delete_file"
    ) || lower.starts_with("write_")
        || lower.starts_with("edit_")
        || lower.starts_with("replace_")
    {
        "editing"
    } else {
        "command"
    }
}

/// Decides whether a `PreToolUse` event should block for interactive notch approval.
pub fn should_prompt_approval(mode: &str, tool_name: &str, category: &str) -> bool {
    match mode {
        "telemetry_only" => false,
        "all" => true,
        "writes_and_commands" => category == "editing" || is_shell_or_exec_tool(tool_name),
        // Default `"commands"`: gate shell commands / workflows without interrupting reads/edits.
        _ => is_shell_or_exec_tool(tool_name),
    }
}

fn is_shell_or_exec_tool(tool_name: &str) -> bool {
    let lower = tool_name.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "run_command"
            | "send_command_input"
            | "run_workflow"
            | "execute_command"
            | "bash"
            | "powershell"
            | "shell"
    )
}

/// Builds a concise 1-line human preview from a tool call's argument object.
pub fn summarize_tool_args(tool_name: &str, args: &Value) -> String {
    let pick_str = |keys: &[&str]| -> Option<String> {
        keys.iter()
            .find_map(|k| args.get(*k).and_then(Value::as_str))
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| truncate_chars(s, 140))
    };

    if let Some(cmd) = pick_str(&["CommandLine", "command", "Command", "cmd"]) {
        return cmd;
    }
    if let Some(path) = pick_str(&[
        "Path",
        "TargetFile",
        "AbsolutePath",
        "DirectoryPath",
        "SearchPath",
        "file_path",
    ]) {
        return compact_path(&path);
    }
    if let Some(query) = pick_str(&["Query", "query", "Pattern", "Url", "url"]) {
        return query;
    }
    if let Some(desc) = pick_str(&["Description", "toolSummary"]) {
        return desc;
    }
    tool_name.to_string()
}

fn compact_path(raw: &str) -> String {
    let parts: Vec<&str> = raw
        .split(['\\', '/'])
        .filter(|s| !s.is_empty())
        .collect();
    if parts.len() <= 2 {
        truncate_chars(raw, 120)
    } else {
        truncate_chars(&parts[parts.len() - 2..].join("/"), 120)
    }
}

fn project_name_from_path(raw: &str) -> String {
    Path::new(raw)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Antigravity".into())
}

fn truncate_chars(s: &str, max: usize) -> String {
    let single_line = s.replace(['\r', '\n'], " ");
    let mut out: String = single_line.chars().take(max).collect();
    if single_line.chars().count() > max {
        out.push('…');
    }
    out
}

/// Default global Antigravity hooks file (`~/.gemini/config/hooks.json`).
pub fn default_hooks_path() -> PathBuf {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".gemini").join("config").join("hooks.json")
}

/// Builds the fail-safe `"myisland"` hook entry for `hooks.json`.
pub fn build_myisland_hook_entry(port: u16) -> Value {
    let pre_cmd = format!(
        r#"curl.exe -sf --connect-timeout 1 --max-time 50 -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:{port}/agy/hook 2>nul || echo {{"decision":"ask"}}"#
    );
    let telemetry_cmd = format!(
        r#"curl.exe -sf --connect-timeout 1 --max-time 5 -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:{port}/agy/hook 2>nul || echo {{}}"#
    );
    json!({
        "enabled": true,
        "SessionStart": [
            { "type": "command", "command": telemetry_cmd, "timeout": 10 }
        ],
        "PreToolUse": [
            {
                "matcher": "*",
                "hooks": [
                    { "type": "command", "command": pre_cmd, "timeout": 55 }
                ]
            }
        ],
        "PostToolUse": [
            {
                "matcher": "*",
                "hooks": [
                    { "type": "command", "command": telemetry_cmd, "timeout": 10 }
                ]
            }
        ],
        "Stop": [
            { "type": "command", "command": telemetry_cmd, "timeout": 10 }
        ]
    })
}

pub fn hook_status(port: u16) -> HookInstallStatus {
    hook_status_at(&default_hooks_path(), port)
}

pub fn hook_status_at(path: &Path, port: u16) -> HookInstallStatus {
    let installed = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.as_object().map(|o| o.contains_key(MYISLAND_HOOK_KEY)))
        .unwrap_or(false);
    let backup = backup_path_for(path);
    let preview = serde_json::to_string_pretty(&json!({
        MYISLAND_HOOK_KEY: build_myisland_hook_entry(port),
    }))
    .unwrap_or_default();

    HookInstallStatus {
        installed,
        hooks_path: path.to_string_lossy().to_string(),
        has_backup: backup.is_file(),
        port,
        preview_json: preview,
    }
}

/// Explicitly installs the `"myisland"` hook block into `hooks.json`, backing up
/// any existing file once and preserving all other top-level hooks.
pub fn install_hooks(port: u16) -> Result<HookInstallStatus, String> {
    install_hooks_at(&default_hooks_path(), port)
}

pub fn install_hooks_at(path: &Path, port: u16) -> Result<HookInstallStatus, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create config dir: {e}"))?;
    }

    let mut root: Map<String, Value> = if path.is_file() {
        let backup = backup_path_for(path);
        if !backup.exists() {
            fs::copy(path, &backup).map_err(|e| format!("Failed to back up hooks.json: {e}"))?;
        }
        let raw = fs::read_to_string(path).map_err(|e| format!("Could not read hooks.json: {e}"))?;
        if raw.trim().is_empty() {
            Map::new()
        } else {
            serde_json::from_str::<Map<String, Value>>(&raw)
                .map_err(|e| format!("Existing hooks.json is not a valid JSON object: {e}"))?
        }
    } else {
        Map::new()
    };

    root.insert(MYISLAND_HOOK_KEY.to_string(), build_myisland_hook_entry(port));
    let pretty = serde_json::to_string_pretty(&Value::Object(root))
        .map_err(|e| format!("Failed to serialize hooks.json: {e}"))?;
    fs::write(path, format!("{pretty}\n"))
        .map_err(|e| format!("Failed to write hooks.json: {e}"))?;

    Ok(hook_status_at(path, port))
}

/// Explicitly uninstalls ONLY the `"myisland"` hook entry from `hooks.json`,
/// preserving all other user hooks untouched.
pub fn uninstall_hooks(port: u16) -> Result<HookInstallStatus, String> {
    uninstall_hooks_at(&default_hooks_path(), port)
}

pub fn uninstall_hooks_at(path: &Path, port: u16) -> Result<HookInstallStatus, String> {
    if !path.is_file() {
        return Ok(hook_status_at(path, port));
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("Could not read hooks.json: {e}"))?;
    let mut root = serde_json::from_str::<Map<String, Value>>(&raw)
        .map_err(|e| format!("Existing hooks.json is not a valid JSON object: {e}"))?;
    root.remove(MYISLAND_HOOK_KEY);

    if root.is_empty() {
        fs::remove_file(path).map_err(|e| format!("Failed to remove empty hooks.json: {e}"))?;
    } else {
        let pretty = serde_json::to_string_pretty(&Value::Object(root))
            .map_err(|e| format!("Failed to serialize hooks.json: {e}"))?;
        fs::write(path, format!("{pretty}\n"))
            .map_err(|e| format!("Failed to write hooks.json: {e}"))?;
    }
    Ok(hook_status_at(path, port))
}

fn backup_path_for(path: &Path) -> PathBuf {
    path.with_file_name("hooks.json.myisland.bak")
}

/// Handles an incoming `POST /claude/hook` JSON payload from Claude Code's opt-in
/// hooks (`PreToolUse`, `PostToolUse`, `SessionStart`, `Stop`), sharing the same
/// notch Allow/Reject approval card, Phone Bridge mirror, and pet reactions.
pub fn handle_claude_hook_payload(body: &str, app: &tauri::AppHandle) -> (u16, Value) {
    let payload: Value = match serde_json::from_str(body) {
        Ok(v) => v,
        Err(e) => return (400, json!({ "error": format!("invalid JSON: {e}") })),
    };

    let event = payload["hook_event_name"]
        .as_str()
        .unwrap_or_default()
        .trim();
    let conv_id = payload["session_id"]
        .as_str()
        .unwrap_or("claude-default")
        .to_string();
    let cwd = payload["cwd"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    let project = cwd
        .as_deref()
        .map(project_name_from_path)
        .unwrap_or_else(|| "Claude Code".to_string());
    let now = now_ms();

    match event {
        "SessionStart" | "Stop" => {
            broker().live_tools.lock().unwrap().remove(&conv_id);
            notify_changed();
            (200, json!({}))
        }
        "PostToolUse" => {
            let tool_name = payload["tool_name"].as_str().unwrap_or("tool").to_string();
            let category = classify_tool(&tool_name).to_string();
            let preview = summarize_tool_args(&tool_name, &payload["tool_input"]);
            broker().live_tools.lock().unwrap().insert(
                conv_id.clone(),
                LiveToolState {
                    conversation_id: conv_id,
                    project,
                    tool_name,
                    category,
                    preview,
                    in_progress: false,
                    updated_at: now,
                },
            );
            notify_changed();
            (200, json!({}))
        }
        "PreToolUse" => {
            let tool_name = payload["tool_name"].as_str().unwrap_or("tool").to_string();
            let category = classify_tool(&tool_name);
            let preview = summarize_tool_args(&tool_name, &payload["tool_input"]);

            broker().live_tools.lock().unwrap().insert(
                conv_id.clone(),
                LiveToolState {
                    conversation_id: conv_id.clone(),
                    project: project.clone(),
                    tool_name: tool_name.clone(),
                    category: category.to_string(),
                    preview: preview.clone(),
                    in_progress: true,
                    updated_at: now,
                },
            );

            let mode = app
                .state::<Settings>()
                .get(APPROVAL_MODE_KEY)
                .and_then(|v| v.as_str().map(String::from))
                .unwrap_or_else(|| "commands".into());

            if !should_prompt_approval(&mode, &tool_name, category) {
                notify_changed();
                return (200, ApprovalDecision::Ask.to_claude_hook_json());
            }

            let decision = wait_for_approval(PendingApproval {
                id: format!("claude-{}", broker().next_id.fetch_add(1, Ordering::Relaxed)),
                conversation_id: conv_id,
                project,
                cwd,
                tool_name,
                category: category.to_string(),
                preview,
                created_at: now,
                expires_at: now + APPROVAL_WAIT_TIMEOUT.as_millis() as u64,
                is_test: false,
            });
            (200, decision.to_claude_hook_json())
        }
        _ => (200, json!({})),
    }
}

/// Default Claude Code user settings file (`~/.claude/settings.json`).
pub fn default_claude_settings_path() -> PathBuf {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".claude").join("settings.json")
}

fn claude_backup_path_for(path: &Path) -> PathBuf {
    path.with_file_name("settings.json.myisland.bak")
}

fn build_claude_hooks_block(port: u16) -> Map<String, Value> {
    let pre_cmd = format!(
        r#"curl.exe -sf --connect-timeout 1 --max-time 50 -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:{port}{CLAUDE_HOOK_MARKER} 2>nul || echo {{}}"#
    );
    let tel_cmd = format!(
        r#"curl.exe -sf --connect-timeout 1 --max-time 5 -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:{port}{CLAUDE_HOOK_MARKER} 2>nul || echo {{}}"#
    );
    let entry = |cmd: String, timeout: u64| {
        json!({
            "matcher": "",
            "hooks": [{ "type": "command", "command": cmd, "timeout": timeout }]
        })
    };
    let mut map = Map::new();
    map.insert("SessionStart".into(), json!([entry(tel_cmd.clone(), 10)]));
    map.insert("PreToolUse".into(), json!([entry(pre_cmd, 55)]));
    map.insert("PostToolUse".into(), json!([entry(tel_cmd.clone(), 10)]));
    map.insert("Stop".into(), json!([entry(tel_cmd, 10)]));
    map
}

fn is_myisland_claude_entry(v: &Value) -> bool {
    v.get("hooks")
        .and_then(Value::as_array)
        .is_some_and(|arr| {
            arr.iter().any(|h| {
                h.get("command")
                    .and_then(Value::as_str)
                    .is_some_and(|c| c.contains(CLAUDE_HOOK_MARKER))
            })
        })
}

pub fn claude_hook_status(port: u16) -> HookInstallStatus {
    claude_hook_status_at(&default_claude_settings_path(), port)
}

pub fn claude_hook_status_at(path: &Path, port: u16) -> HookInstallStatus {
    let installed = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.get("hooks").and_then(Value::as_object).cloned())
        .is_some_and(|hooks| {
            hooks.values().any(|arr| {
                arr.as_array()
                    .is_some_and(|list| list.iter().any(is_myisland_claude_entry))
            })
        });
    let backup = claude_backup_path_for(path);
    let preview = serde_json::to_string_pretty(&json!({
        "hooks": Value::Object(build_claude_hooks_block(port))
    }))
    .unwrap_or_default();

    HookInstallStatus {
        installed,
        hooks_path: path.to_string_lossy().to_string(),
        has_backup: backup.is_file(),
        port,
        preview_json: preview,
    }
}

/// Strictly opt-in installer for `~/.claude/settings.json` hooks (backs up once,
/// preserves all existing Claude settings and user hooks).
pub fn install_claude_hooks(port: u16) -> Result<HookInstallStatus, String> {
    install_claude_hooks_at(&default_claude_settings_path(), port)
}

pub fn install_claude_hooks_at(path: &Path, port: u16) -> Result<HookInstallStatus, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create .claude dir: {e}"))?;
    }
    let mut root: Map<String, Value> = if path.is_file() {
        let backup = claude_backup_path_for(path);
        if !backup.exists() {
            fs::copy(path, &backup)
                .map_err(|e| format!("Failed to back up Claude settings.json: {e}"))?;
        }
        let raw = fs::read_to_string(path)
            .map_err(|e| format!("Could not read Claude settings.json: {e}"))?;
        if raw.trim().is_empty() {
            Map::new()
        } else {
            serde_json::from_str::<Map<String, Value>>(&raw).map_err(|e| {
                format!("Existing Claude settings.json is not a valid JSON object: {e}")
            })?
        }
    } else {
        Map::new()
    };

    let mut hooks_obj = root
        .remove("hooks")
        .and_then(|v| match v {
            Value::Object(m) => Some(m),
            _ => None,
        })
        .unwrap_or_default();

    for (event, entries) in build_claude_hooks_block(port) {
        let mut list = hooks_obj
            .remove(&event)
            .and_then(|v| match v {
                Value::Array(a) => Some(a),
                _ => None,
            })
            .unwrap_or_default();
        list.retain(|item| !is_myisland_claude_entry(item));
        if let Value::Array(new_entries) = entries {
            list.extend(new_entries);
        }
        hooks_obj.insert(event, Value::Array(list));
    }

    root.insert("hooks".into(), Value::Object(hooks_obj));
    let pretty = serde_json::to_string_pretty(&Value::Object(root))
        .map_err(|e| format!("Failed to serialize Claude settings.json: {e}"))?;
    fs::write(path, format!("{pretty}\n"))
        .map_err(|e| format!("Failed to write Claude settings.json: {e}"))?;

    Ok(claude_hook_status_at(path, port))
}

/// Removes ONLY MyIsland's entries from `~/.claude/settings.json` hooks,
/// preserving all other user hooks and settings untouched.
pub fn uninstall_claude_hooks(port: u16) -> Result<HookInstallStatus, String> {
    uninstall_claude_hooks_at(&default_claude_settings_path(), port)
}

pub fn uninstall_claude_hooks_at(path: &Path, port: u16) -> Result<HookInstallStatus, String> {
    if !path.is_file() {
        return Ok(claude_hook_status_at(path, port));
    }
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Could not read Claude settings.json: {e}"))?;
    let mut root = serde_json::from_str::<Map<String, Value>>(&raw)
        .map_err(|e| format!("Existing Claude settings.json is not a valid JSON object: {e}"))?;

    if let Some(Value::Object(mut hooks_obj)) = root.remove("hooks") {
        let keys: Vec<String> = hooks_obj.keys().cloned().collect();
        for key in keys {
            if let Some(Value::Array(mut list)) = hooks_obj.remove(&key) {
                list.retain(|item| !is_myisland_claude_entry(item));
                if !list.is_empty() {
                    hooks_obj.insert(key, Value::Array(list));
                }
            }
        }
        if !hooks_obj.is_empty() {
            root.insert("hooks".into(), Value::Object(hooks_obj));
        }
    }

    let pretty = serde_json::to_string_pretty(&Value::Object(root))
        .map_err(|e| format!("Failed to serialize Claude settings.json: {e}"))?;
    fs::write(path, format!("{pretty}\n"))
        .map_err(|e| format!("Failed to write Claude settings.json: {e}"))?;

    Ok(claude_hook_status_at(path, port))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_hooks_file(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "myisland_hooks_{tag}_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir.join("hooks.json")
    }

    #[test]
    fn classifies_antigravity_tools_into_pet_categories() {
        assert_eq!(classify_tool("read_file"), "reading");
        assert_eq!(classify_tool("grep_search"), "reading");
        assert_eq!(classify_tool("search_web"), "reading");
        assert_eq!(classify_tool("edit_file"), "editing");
        assert_eq!(classify_tool("write_file"), "editing");
        assert_eq!(classify_tool("replace_file_content"), "editing");
        assert_eq!(classify_tool("run_command"), "command");
        assert_eq!(classify_tool("run_workflow"), "command");
    }

    #[test]
    fn extracts_clean_previews_from_tool_args() {
        assert_eq!(
            summarize_tool_args("run_command", &json!({ "CommandLine": "cargo test --lib" })),
            "cargo test --lib"
        );
        assert_eq!(
            summarize_tool_args(
                "edit_file",
                &json!({ "Path": r"C:\Users\dev\repo\src\app.tsx" })
            ),
            "src/app.tsx"
        );
        assert_eq!(
            summarize_tool_args("search_web", &json!({ "query": "rose pine colors" })),
            "rose pine colors"
        );
    }

    #[test]
    fn applies_approval_mode_gate_rules() {
        assert!(should_prompt_approval("commands", "run_command", "command"));
        assert!(!should_prompt_approval("commands", "edit_file", "editing"));
        assert!(!should_prompt_approval("commands", "read_file", "reading"));

        assert!(should_prompt_approval("writes_and_commands", "run_command", "command"));
        assert!(should_prompt_approval("writes_and_commands", "edit_file", "editing"));
        assert!(!should_prompt_approval("writes_and_commands", "read_file", "reading"));

        assert!(should_prompt_approval("all", "read_file", "reading"));
        assert!(!should_prompt_approval("telemetry_only", "run_command", "command"));
    }

    #[test]
    fn installs_preserves_other_hooks_creates_backup_and_uninstalls_cleanly() {
        let path = temp_hooks_file("install");
        let existing = json!({
            "user-linter": {
                "Stop": [{ "type": "command", "command": "echo lint" }]
            }
        });
        fs::write(&path, serde_json::to_string_pretty(&existing).unwrap()).unwrap();

        let status = install_hooks_at(&path, 5199).unwrap();
        assert!(status.installed);
        assert!(status.has_backup);

        let after_install: Value =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert!(after_install.get("user-linter").is_some());
        assert!(after_install.get("myisland").is_some());

        let after_uninstall = uninstall_hooks_at(&path, 5199).unwrap();
        assert!(!after_uninstall.installed);
        let restored: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert!(restored.get("user-linter").is_some());
        assert!(restored.get("myisland").is_none());

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn resolves_pending_approval_and_unblocks_waiter() {
        let now = now_ms();
        let id = "test-wait-1".to_string();
        let approval = PendingApproval {
            id: id.clone(),
            conversation_id: "c1".into(),
            project: "OyeNotch".into(),
            cwd: None,
            tool_name: "run_command".into(),
            category: "command".into(),
            preview: "bun test".into(),
            created_at: now,
            expires_at: now + 10_000,
            is_test: false,
        };

        let handle = std::thread::spawn(move || wait_for_approval(approval));
        // Wait briefly for the waiter to register.
        for _ in 0..50 {
            if pending_approvals().iter().any(|p| p.id == id) {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }

        assert!(resolve_approval(&id, ApprovalDecision::Allow));
        let decision = handle.join().unwrap();
        assert_eq!(decision, ApprovalDecision::Allow);
        assert_eq!(decision.to_hook_json()["decision"], "allow");
        assert_eq!(
            decision.to_claude_hook_json()["hookSpecificOutput"]["permissionDecision"],
            "allow"
        );
    }

    #[test]
    fn installs_and_uninstalls_claude_hooks_preserving_existing_settings() {
        let dir = std::env::temp_dir().join(format!(
            "myisland_claude_hooks_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");

        let existing = json!({
            "model": "claude-sonnet-4-6",
            "hooks": {
                "Stop": [{ "matcher": "", "hooks": [{ "type": "command", "command": "echo user" }] }]
            }
        });
        fs::write(&path, serde_json::to_string_pretty(&existing).unwrap()).unwrap();

        let status = install_claude_hooks_at(&path, 5199).unwrap();
        assert!(status.installed);
        assert!(status.has_backup);

        let installed_val: Value =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(installed_val["model"], "claude-sonnet-4-6");
        assert_eq!(installed_val["hooks"]["Stop"].as_array().unwrap().len(), 2);

        let after_uninstall = uninstall_claude_hooks_at(&path, 5199).unwrap();
        assert!(!after_uninstall.installed);
        let restored: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(restored["model"], "claude-sonnet-4-6");
        assert_eq!(restored["hooks"]["Stop"].as_array().unwrap().len(), 1);
        assert_eq!(
            restored["hooks"]["Stop"][0]["hooks"][0]["command"],
            "echo user"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn infers_context_windows_and_compaction_drops() {
        assert_eq!(infer_context_window(Some("gemini-4-neon-high"), 120_000), 1_000_000);
        assert_eq!(infer_context_window(Some("claude-sonnet-4-6"), 140_000), 200_000);
        assert_eq!(infer_context_window(Some("claude-sonnet-4-6"), 250_000), 1_000_000);
        assert_eq!(infer_context_window(Some("claude-opus-4-6[1m]"), 80_000), 1_000_000);
        assert_eq!(infer_context_window(Some("gpt-5-codex"), 100_000), 400_000);

        assert!(!is_compaction_drop(None, 20_000));
        assert!(!is_compaction_drop(Some(20_000), 5_000)); // below 30k floor
        assert!(!is_compaction_drop(Some(100_000), 75_000)); // only 25% drop
        assert!(is_compaction_drop(Some(100_000), 60_000)); // 40% drop -> compaction
        assert_eq!(compute_context_pct(150_000, 200_000), Some(75.0));
        assert_eq!(compute_context_pct(0, 200_000), None);
    }
}
