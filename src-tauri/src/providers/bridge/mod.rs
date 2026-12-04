//! Self-hosted LAN Phone Bridge (opt-in, disabled by default).
//!
//! Runs a separate `tiny_http` listener only when started by the user, paired
//! via QR + 6-digit PIN (`auth.rs`), with streaming capped uploads (`files.rs`),
//! Shelf + Clipboard integration, auto-stop inactivity timer, and a one-click
//! kill switch. Completely isolated from `127.0.0.1:5199` and Quick Actions.

pub mod auth;
pub mod files;
mod http;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::Manager;
use tiny_http::Server;

use self::auth::{AuthState, PairResult};
use self::files::{DEFAULT_MAX_FILE_MB, MAX_UPLOADS_PER_SESSION, default_download_dir};
use super::activities::{self, Activity, Style};
use super::dev_cockpit::ports::detect_lan_ip;
use super::{Provider, now_ms};
use crate::hub::Hub;
use crate::settings::Settings;

pub const ID: &str = "phone-bridge";
const DEFAULT_PORT: u16 = 5201;
const DEFAULT_AUTO_STOP_MIN: u64 = 15;
const MAX_HISTORY_ITEMS: usize = 20;
const BRIDGE_ACCENT: &str = "#c4a7e7";
const BRIDGE_WARN: &str = "#eb6f92";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingItem {
    pub id: String,
    pub kind: String, // "file" | "text"
    pub name: String,
    pub path: Option<String>,
    pub text: Option<String>,
    pub url: Option<String>,
    pub size: Option<u64>,
    pub received_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutgoingItem {
    pub id: String,
    pub kind: String, // "file" | "text"
    pub label: String,
    pub name: Option<String>,
    #[serde(skip_serializing)]
    pub path: Option<PathBuf>,
    pub text: Option<String>,
    pub size: Option<u64>,
    pub added_at: u64,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BridgeState {
    pub running: bool,
    pub port: u16,
    pub lan_ip: Option<String>,
    pub pair_url: Option<String>,
    pub pin: Option<String>,
    pub paired_count: usize,
    pub locked_until: Option<u64>,
    pub auto_stop_at: Option<u64>,
    pub download_dir: String,
    pub max_file_mb: u64,
    pub error: Option<String>,
    pub incoming: Vec<IncomingItem>,
    pub outgoing: Vec<OutgoingItem>,
}

/// Checks whether the inactivity auto-stop timestamp has elapsed.
pub fn is_auto_stop_expired(now: u64, auto_stop_at: u64) -> bool {
    auto_stop_at > 0 && now >= auto_stop_at
}

/// Returns `Some(url)` only if `text` is a single safe `http://` or `https://` URL.
pub fn extract_safe_http_url(text: &str) -> Option<String> {
    let trimmed = text.trim();
    if trimmed.contains(char::is_whitespace) {
        return None;
    }
    let parsed = url::Url::parse(trimmed).ok()?;
    matches!(parsed.scheme(), "http" | "https").then(|| parsed.into())
}

pub struct BridgeInner {
    hub: Arc<Hub>,
    running: AtomicBool,
    pub stop_flag: AtomicBool,
    pub auto_stop_at: AtomicU64,
    upload_count: AtomicUsize,
    next_id: AtomicU64,
    auth: Mutex<AuthState>,
    runtime: Mutex<RuntimeInfo>,
    incoming: Mutex<Vec<IncomingItem>>,
    outgoing: Mutex<Vec<OutgoingItem>>,
}

#[derive(Default)]
struct RuntimeInfo {
    port: u16,
    lan_ip: Option<String>,
    error: Option<String>,
}

static HANDLE: OnceLock<Arc<BridgeInner>> = OnceLock::new();

/// Shares local file paths to the paired phone (used by Phase 10's Send to Phone drop zone).
#[allow(dead_code)] // Used by Phase 10 drag-to-notch Send to Phone action zone
pub fn share_paths(paths: Vec<String>) -> Result<usize, String> {
    let inner = HANDLE.get().ok_or("phone bridge not started")?;
    let mut added = 0usize;
    for raw in paths {
        let path = PathBuf::from(&raw);
        if path.is_file() && inner.add_outgoing_file(path).is_ok() {
            added += 1;
        }
    }
    Ok(added)
}

/// Whether the Phone Bridge listener is currently active (used by Phase 10 drop zone visibility).
#[allow(dead_code)] // Used by Phase 10 drag-to-notch Send to Phone action zone
pub fn is_running() -> bool {
    HANDLE
        .get()
        .is_some_and(|inner| inner.running.load(Ordering::Relaxed))
}

impl BridgeInner {
    fn configured_port(&self) -> u16 {
        let port = self
            .hub
            .app()
            .try_state::<Settings>()
            .and_then(|s| s.get("bridge.port"))
            .and_then(|v| v.as_u64())
            .unwrap_or(u64::from(DEFAULT_PORT));
        port.clamp(1024, 65_535) as u16
    }

    fn configured_auto_stop_min(&self) -> u64 {
        let mins = self
            .hub
            .app()
            .try_state::<Settings>()
            .and_then(|s| s.get("bridge.autoStopMinutes"))
            .and_then(|v| v.as_u64())
            .unwrap_or(DEFAULT_AUTO_STOP_MIN);
        mins.clamp(5, 60)
    }

    fn configured_max_file_mb(&self) -> u64 {
        let mb = self
            .hub
            .app()
            .try_state::<Settings>()
            .and_then(|s| s.get("bridge.maxFileMb"))
            .and_then(|v| v.as_u64())
            .unwrap_or(DEFAULT_MAX_FILE_MB);
        mb.clamp(1, 500)
    }

    fn configured_download_dir(&self) -> PathBuf {
        let custom = self
            .hub
            .app()
            .try_state::<Settings>()
            .and_then(|s| s.get("bridge.downloadDir"))
            .and_then(|v| v.as_str().map(str::trim).map(str::to_string))
            .filter(|s| !s.is_empty());
        custom.map(PathBuf::from).unwrap_or_else(default_download_dir)
    }

    pub fn upload_config(&self) -> (PathBuf, u64) {
        let dir = self.configured_download_dir();
        let max_bytes = self.configured_max_file_mb() * 1024 * 1024;
        (dir, max_bytes)
    }

    pub fn touch_activity(&self) {
        let deadline = now_ms().saturating_add(self.configured_auto_stop_min() * 60_000);
        self.auto_stop_at.store(deadline, Ordering::Relaxed);
    }

    pub fn try_reserve_upload_slot(&self) -> bool {
        let prev = self.upload_count.fetch_add(1, Ordering::Relaxed);
        if prev >= MAX_UPLOADS_PER_SESSION {
            self.upload_count.fetch_sub(1, Ordering::Relaxed);
            return false;
        }
        true
    }

    pub fn verify_pin(&self, submitted: &str) -> PairResult {
        let now = now_ms();
        let res = self.auth.lock().unwrap().verify_pin(submitted, now);
        if let PairResult::LockedOut {
            newly_locked: true, ..
        } = &res
        {
            self.push_alert(
                "bridge.lockout",
                "Phone Bridge locked",
                Some("5 failed PIN attempts · locked for 5 min".into()),
                "warning",
                BRIDGE_WARN,
                true,
            );
        }
        self.publish();
        res
    }

    pub fn is_valid_token(&self, token: &str) -> bool {
        self.auth.lock().unwrap().is_valid_token(token)
    }

    pub fn revoke_token(&self, token: &str) {
        self.auth.lock().unwrap().revoke_token(token);
        self.publish();
    }

    pub fn phone_state_snapshot(&self) -> (u64, Vec<OutgoingItem>) {
        let items = self.outgoing.lock().unwrap().clone();
        (self.configured_max_file_mb(), items)
    }

    pub fn lookup_shared_file(&self, id: &str) -> Option<(PathBuf, String)> {
        let list = self.outgoing.lock().unwrap();
        let item = list.iter().find(|i| i.id == id && i.kind == "file")?;
        let path = item.path.clone()?;
        let name = item.name.clone().unwrap_or_else(|| item.label.clone());
        Some((path, name))
    }

    pub fn receive_text(&self, text: String) {
        let trimmed = text.trim().to_string();
        if trimmed.is_empty() {
            return;
        }
        crate::providers::clipboard::push_text(trimmed.clone(), "Phone Bridge");
        let url = extract_safe_http_url(&trimmed);
        let id = format!("in-{}", self.next_id.fetch_add(1, Ordering::Relaxed));
        let preview: String = trimmed.chars().take(80).collect();
        let item = IncomingItem {
            id,
            kind: "text".into(),
            name: if url.is_some() {
                "Link from phone".into()
            } else {
                "Text from phone".into()
            },
            path: None,
            text: Some(trimmed),
            url: url.clone(),
            size: None,
            received_at: now_ms(),
        };
        {
            let mut list = self.incoming.lock().unwrap();
            list.insert(0, item);
            list.truncate(MAX_HISTORY_ITEMS);
        }
        self.push_alert(
            "bridge.incoming.text",
            if url.is_some() {
                "Link received from phone"
            } else {
                "Text received from phone"
            },
            Some(preview),
            "clipboard",
            BRIDGE_ACCENT,
            true,
        );
        self.publish();
    }

    pub fn receive_file(&self, path: PathBuf, name: String, size: u64) {
        let path_str = path.to_string_lossy().to_string();
        crate::providers::shelf::stage_paths(vec![path_str.clone()]);
        let id = format!("in-{}", self.next_id.fetch_add(1, Ordering::Relaxed));
        let item = IncomingItem {
            id,
            kind: "file".into(),
            name: name.clone(),
            path: Some(path_str),
            text: None,
            url: None,
            size: Some(size),
            received_at: now_ms(),
        };
        {
            let mut list = self.incoming.lock().unwrap();
            list.insert(0, item);
            list.truncate(MAX_HISTORY_ITEMS);
        }
        self.push_alert(
            "bridge.incoming.file",
            "File received from phone",
            Some(format!("{name} · staged on Shelf")),
            "download",
            BRIDGE_ACCENT,
            true,
        );
        self.publish();
    }

    fn push_alert(
        &self,
        id: &str,
        title: &str,
        subtitle: Option<String>,
        icon: &str,
        color: &str,
        expand: bool,
    ) {
        let Some(acts) = activities::handle() else {
            return;
        };
        let mut alert = Activity::alert(id, "api", Duration::from_secs(5));
        alert.title = title.to_string();
        alert.subtitle = subtitle;
        alert.icon = Some(icon.to_string());
        alert.color = Some(color.to_string());
        alert.priority = 65;
        alert.style = Style::Standard;
        alert.expand = expand;
        acts.upsert(alert);
    }

    fn start_server(self: &Arc<Self>) -> Result<(), String> {
        if self.running.load(Ordering::Relaxed) {
            return Ok(());
        }
        let port = self.configured_port();
        let Some(lan_ip) = detect_lan_ip() else {
            let msg = "No private Wi-Fi / LAN IPv4 address detected".to_string();
            self.runtime.lock().unwrap().error = Some(msg.clone());
            self.publish();
            return Err(msg);
        };

        let server = Server::http(("0.0.0.0", port)).map_err(|e| {
            let msg = format!("Could not bind port {port}: {e}");
            self.runtime.lock().unwrap().error = Some(msg.clone());
            self.publish();
            msg
        })?;

        self.auth.lock().unwrap().reset_with_new_pin();
        self.upload_count.store(0, Ordering::Relaxed);
        self.stop_flag.store(false, Ordering::Relaxed);
        self.running.store(true, Ordering::Relaxed);
        self.touch_activity();
        {
            let mut rt = self.runtime.lock().unwrap();
            rt.port = port;
            rt.lan_ip = Some(lan_ip.clone());
            rt.error = None;
        }
        self.publish();

        let inner = self.clone();
        std::thread::spawn(move || http::serve(inner, server, lan_ip, port));
        Ok(())
    }

    fn stop_server(&self) {
        self.stop_flag.store(true, Ordering::Relaxed);
        self.mark_stopped();
    }

    pub fn mark_stopped(&self) {
        let was_running = self.running.swap(false, Ordering::Relaxed);
        self.auto_stop_at.store(0, Ordering::Relaxed);
        self.auth.lock().unwrap().clear();
        if was_running {
            self.publish();
        }
    }

    fn add_outgoing_file(&self, path: PathBuf) -> Result<(), String> {
        let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
        if !meta.is_file() {
            return Err("not a file".into());
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "file".into());
        let id = format!("out-{}", self.next_id.fetch_add(1, Ordering::Relaxed));
        let item = OutgoingItem {
            id,
            kind: "file".into(),
            label: name.clone(),
            name: Some(name),
            path: Some(path),
            text: None,
            size: Some(meta.len()),
            added_at: now_ms(),
        };
        {
            let mut list = self.outgoing.lock().unwrap();
            list.insert(0, item);
            list.truncate(MAX_HISTORY_ITEMS);
        }
        self.publish();
        Ok(())
    }

    fn add_outgoing_text(&self, text: String) {
        let trimmed = text.trim().to_string();
        if trimmed.is_empty() {
            return;
        }
        let label: String = trimmed.chars().take(48).collect();
        let id = format!("out-{}", self.next_id.fetch_add(1, Ordering::Relaxed));
        let item = OutgoingItem {
            id,
            kind: "text".into(),
            label,
            name: None,
            path: None,
            text: Some(trimmed),
            size: None,
            added_at: now_ms(),
        };
        {
            let mut list = self.outgoing.lock().unwrap();
            list.insert(0, item);
            list.truncate(MAX_HISTORY_ITEMS);
        }
        self.publish();
    }

    fn publish(&self) {
        let running = self.running.load(Ordering::Relaxed);
        let rt = self.runtime.lock().unwrap();
        let port = if running && rt.port != 0 {
            rt.port
        } else {
            self.configured_port()
        };
        let lan_ip = rt.lan_ip.clone().or_else(detect_lan_ip);
        let pair_url = if running {
            lan_ip.as_ref().map(|ip| format!("http://{ip}:{port}/?pair"))
        } else {
            None
        };
        let error = rt.error.clone();
        drop(rt);

        let now = now_ms();
        let auth = self.auth.lock().unwrap();
        let pin = running.then(|| auth.pin.clone()).filter(|p| !p.is_empty());
        let paired_count = if running { auth.tokens.len() } else { 0 };
        let locked_until = if running {
            auth.active_lockout(now)
        } else {
            None
        };
        drop(auth);

        let auto_stop = self.auto_stop_at.load(Ordering::Relaxed);
        let state = BridgeState {
            running,
            port,
            lan_ip,
            pair_url,
            pin,
            paired_count,
            locked_until,
            auto_stop_at: (running && auto_stop > 0).then_some(auto_stop),
            download_dir: self.configured_download_dir().to_string_lossy().to_string(),
            max_file_mb: self.configured_max_file_mb(),
            error,
            incoming: self.incoming.lock().unwrap().clone(),
            outgoing: self.outgoing.lock().unwrap().clone(),
        };
        self.hub.publish(ID, &state);
    }
}

#[derive(Default)]
pub struct BridgeProvider {
    inner: Mutex<Option<Arc<BridgeInner>>>,
}

impl Provider for BridgeProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        // Strictly opt-in: never starts listening automatically on launch.
        let inner = Arc::new(BridgeInner {
            hub,
            running: AtomicBool::new(false),
            stop_flag: AtomicBool::new(true),
            auto_stop_at: AtomicU64::new(0),
            upload_count: AtomicUsize::new(0),
            next_id: AtomicU64::new(1),
            auth: Mutex::default(),
            runtime: Mutex::default(),
            incoming: Mutex::default(),
            outgoing: Mutex::default(),
        });
        *self.inner.lock().unwrap() = Some(inner.clone());
        let _ = HANDLE.set(inner.clone());
        inner.publish();
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let inner = self
            .inner
            .lock()
            .unwrap()
            .clone()
            .ok_or("phone-bridge not started")?;

        match action {
            "start" => inner.start_server()?,
            "stop" => inner.stop_server(),
            "regenerate_pin" => {
                if inner.running.load(Ordering::Relaxed) {
                    inner.auth.lock().unwrap().reset_with_new_pin();
                    inner.touch_activity();
                    inner.publish();
                }
            }
            "share_file" => {
                if let Some(paths) = payload.as_array() {
                    for p in paths.iter().filter_map(|v| v.as_str()) {
                        let _ = inner.add_outgoing_file(PathBuf::from(p));
                    }
                } else if let Some(picked) = crate::dialog::pick_file("All files", "*.*") {
                    inner.add_outgoing_file(PathBuf::from(picked))?;
                }
            }
            "share_clipboard" => {
                if let Some(text) = crate::providers::clipboard::read_text()? {
                    inner.add_outgoing_text(text);
                }
            }
            "remove_outgoing" => {
                let id = payload.as_str().unwrap_or_default();
                inner.outgoing.lock().unwrap().retain(|i| i.id != id);
                inner.publish();
            }
            "clear_incoming" => {
                inner.incoming.lock().unwrap().clear();
                inner.publish();
            }
            "copy_incoming" => {
                let id = payload.as_str().unwrap_or_default();
                let text = inner
                    .incoming
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|i| i.id == id)
                    .and_then(|i| i.text.clone());
                if let Some(t) = text {
                    crate::providers::clipboard::write_text(inner.hub.app(), &t)?;
                }
            }
            "open_incoming_link" => {
                let id = payload.as_str().unwrap_or_default();
                let safe_url = inner
                    .incoming
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|i| i.id == id)
                    .and_then(|i| i.url.as_deref().and_then(extract_safe_http_url));
                if let Some(url) = safe_url {
                    crate::settings::open_url(&url);
                }
            }
            "open_download_dir" => {
                let dir = inner.configured_download_dir();
                let _ = std::fs::create_dir_all(&dir);
                if Path::new(&dir).exists() {
                    crate::settings::open_url(&dir.to_string_lossy());
                }
            }
            "pick_download_dir" => {
                if let Some(folder) = crate::dialog::pick_folder() {
                    crate::settings::set(
                        inner.hub.app(),
                        "bridge.downloadDir",
                        Value::String(folder.clone()),
                    );
                    inner.publish();
                    return Ok(Value::String(folder));
                }
            }
            "refresh" => inner.publish(),
            _ => return Err(format!("{ID}: unknown action '{action}'")),
        }
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_auto_stop_expiry_cleanly() {
        assert!(!is_auto_stop_expired(1_000, 0));
        assert!(!is_auto_stop_expired(1_000, 1_001));
        assert!(is_auto_stop_expired(1_000, 1_000));
        assert!(is_auto_stop_expired(2_000, 1_000));
    }

    #[test]
    fn allows_only_http_and_https_urls() {
        assert_eq!(
            extract_safe_http_url("https://example.com/test?a=1"),
            Some("https://example.com/test?a=1".to_string())
        );
        assert_eq!(
            extract_safe_http_url("http://192.168.1.5:3000"),
            Some("http://192.168.1.5:3000/".to_string())
        );
        assert_eq!(extract_safe_http_url("javascript:alert(1)"), None);
        assert_eq!(extract_safe_http_url("file:///C:/Windows/win.ini"), None);
        assert_eq!(extract_safe_http_url("hello world https://example.com"), None);
    }
}
