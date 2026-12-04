//! Developer Cockpit provider (`dev-cockpit`):
//! - Active & recent projects (read-only from `~/.gemini/antigravity-cli/`, manual Settings fallback)
//! - Non-blocking `git status --porcelain=v2 --branch`
//! - In-process Windows listening ports via `GetExtendedTcpTable` + LAN exposure / QR URL
//! - Lightweight build watcher + local-only Quick Actions

mod actions;
mod builds;
mod git;
pub mod ports;
mod projects;

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::Manager;

use super::Provider;
use crate::hub::Hub;
use crate::settings::Settings;

pub const ID: &str = "dev-cockpit";
const PROJECT_PATH_KEY: &str = "devCockpit.projectPath";
const PORT_FILTER_KEY: &str = "devCockpit.portFilter";
const BUILD_ALERTS_KEY: &str = "devCockpit.buildAlerts";

/// Full refresh interval while the panel is open on screen.
const VIEWING_POLL: Duration = Duration::from_secs(4);
/// Slow background refresh interval while the panel is collapsed.
const IDLE_POLL: Duration = Duration::from_secs(25);
/// Build process scan cadence (cheap Win32 process list).
const BUILD_POLL: Duration = Duration::from_secs(3);

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct CockpitState {
    active_project: Option<projects::ProjectItem>,
    recent_projects: Vec<projects::ProjectItem>,
    git: git::GitStatus,
    lan_ip: Option<String>,
    ports: Vec<ports::ListeningPort>,
    active_builds: Vec<builds::ActiveBuild>,
    action_states: Vec<actions::ActionRunState>,
}

#[derive(Default)]
pub struct DevCockpitProvider {
    hub: OnceLock<Arc<Hub>>,
    viewing: AtomicBool,
    wake_lock: Mutex<bool>,
    wake: Condvar,
    cached: Mutex<CockpitState>,
    runner: Arc<actions::ActionRunner>,
}

impl DevCockpitProvider {
    fn read_settings(hub: &Hub) -> (Option<String>, String, bool) {
        let settings = hub.app().state::<Settings>();
        let manual = settings
            .get(PROJECT_PATH_KEY)
            .and_then(|v| v.as_str().map(String::from));
        let filter = settings
            .get(PORT_FILTER_KEY)
            .and_then(|v| v.as_str().map(String::from))
            .unwrap_or_else(|| "dev".into());
        let build_alerts = settings
            .get(BUILD_ALERTS_KEY)
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        (manual, filter, build_alerts)
    }

    fn refresh_full(&self, hub: &Hub, active_builds: Vec<builds::ActiveBuild>) {
        let (manual, port_filter, _) = Self::read_settings(hub);
        let (active_project, recent_projects) = projects::discover_projects(manual.as_deref());
        let git_status = active_project
            .as_ref()
            .map(|p| git::inspect_git(Path::new(&p.path)))
            .unwrap_or_default();
        let lan_ip = ports::detect_lan_ip();
        let listening = ports::list_listening_ports(&port_filter, lan_ip.as_deref());

        let state = CockpitState {
            active_project,
            recent_projects,
            git: git_status,
            lan_ip,
            ports: listening,
            active_builds,
            action_states: self.runner.snapshot(),
        };
        *self.cached.lock().unwrap() = state.clone();
        hub.publish(ID, &state);
    }

    fn publish_actions_and_builds(&self, hub: &Hub, active_builds: Option<Vec<builds::ActiveBuild>>) {
        let mut guard = self.cached.lock().unwrap();
        if let Some(builds) = active_builds {
            guard.active_builds = builds;
        }
        guard.action_states = self.runner.snapshot();
        let snap = guard.clone();
        drop(guard);
        hub.publish(ID, &snap);
    }

    fn trigger_refresh(&self) {
        *self.wake_lock.lock().unwrap() = true;
        self.wake.notify_one();
    }
}

impl Provider for DevCockpitProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let _ = self.hub.set(hub.clone());
        std::thread::spawn(move || {
            let mut build_watcher = builds::BuildWatcher::default();
            let mut last_full: Option<Instant> = None;
            loop {
                let (_, _, build_alerts) = Self::read_settings(&hub);
                let active_builds = build_watcher.poll(build_alerts);

                let viewing = self.viewing.load(Ordering::Relaxed);
                let cadence = if viewing { VIEWING_POLL } else { IDLE_POLL };
                let requested = {
                    let mut req = self.wake_lock.lock().unwrap();
                    let was = *req;
                    *req = false;
                    was
                };

                if requested || last_full.is_none_or(|t| t.elapsed() >= cadence) {
                    self.refresh_full(&hub, active_builds);
                    last_full = Some(Instant::now());
                } else {
                    let prev_builds = self.cached.lock().unwrap().active_builds.clone();
                    if prev_builds != active_builds {
                        self.publish_actions_and_builds(&hub, Some(active_builds));
                    }
                }

                let wait = if viewing {
                    BUILD_POLL.min(VIEWING_POLL)
                } else {
                    BUILD_POLL
                };
                let guard = self.wake_lock.lock().unwrap();
                let _ = self.wake.wait_timeout_while(guard, wait, |r| !*r).unwrap();
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let hub = self.hub.get().ok_or("dev-cockpit: not started")?;
        match action {
            "viewing" => {
                let on = payload.as_bool().unwrap_or(false);
                let prev = self.viewing.swap(on, Ordering::Relaxed);
                if on && !prev {
                    self.trigger_refresh();
                }
                Ok(Value::Null)
            }
            "refresh" => {
                self.trigger_refresh();
                Ok(Value::Null)
            }
            "pickProject" => Ok(crate::dialog::pick_folder().map_or(Value::Null, Value::String)),
            "selectProject" => {
                let path = payload.as_str().map(str::trim).filter(|s| !s.is_empty());
                if let Some(p) = path
                    && !Path::new(p).is_dir()
                {
                    return Err(format!("folder not found: {p}"));
                }
                crate::settings::set(
                    hub.app(),
                    PROJECT_PATH_KEY,
                    path.map_or(Value::Null, |s| Value::String(s.into())),
                );
                self.trigger_refresh();
                Ok(Value::Null)
            }
            "openProject" => {
                let path = payload
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .or_else(|| {
                        self.cached
                            .lock()
                            .unwrap()
                            .active_project
                            .as_ref()
                            .map(|p| p.path.clone())
                    })
                    .ok_or("no active project")?;
                if !Path::new(&path).is_dir() {
                    return Err(format!("folder not found: {path}"));
                }
                #[cfg(windows)]
                {
                    std::process::Command::new("explorer.exe")
                        .arg(&path)
                        .spawn()
                        .map_err(|e| format!("couldn't open folder: {e}"))?;
                }
                Ok(Value::Null)
            }
            "openTerminal" => {
                let path = payload
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .or_else(|| {
                        self.cached
                            .lock()
                            .unwrap()
                            .active_project
                            .as_ref()
                            .map(|p| p.path.clone())
                    })
                    .ok_or("no active project")?;
                if !Path::new(&path).is_dir() {
                    return Err(format!("folder not found: {path}"));
                }
                #[cfg(windows)]
                {
                    let wt = std::process::Command::new("wt.exe")
                        .args(["-d", &path])
                        .spawn();
                    if wt.is_err() {
                        std::process::Command::new("powershell.exe")
                            .current_dir(&path)
                            .spawn()
                            .map_err(|e| format!("couldn't open terminal: {e}"))?;
                    }
                }
                Ok(Value::Null)
            }
            "openPort" => {
                let port = payload
                    .as_u64()
                    .and_then(|p| u16::try_from(p).ok())
                    .filter(|&p| p > 0)
                    .ok_or("invalid port")?;
                crate::settings::open_url(&format!("http://localhost:{port}"));
                Ok(Value::Null)
            }
            "stopPort" => {
                let pid = payload
                    .as_u64()
                    .and_then(|p| u32::try_from(p).ok())
                    .ok_or("invalid pid")?;
                ports::stop_process(pid)?;
                self.trigger_refresh();
                Ok(json!({ "stopped": pid }))
            }
            "runQuickAction" => {
                let id = payload
                    .as_str()
                    .or_else(|| payload["id"].as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or("missing quick action id")?;
                let fallback_cwd = self
                    .cached
                    .lock()
                    .unwrap()
                    .active_project
                    .as_ref()
                    .map(|p| p.path.clone());
                let hub_for_cb = hub.clone();
                let runner_for_cb = self.runner.clone();
                let wake_cb: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
                    if let Some(mut snap) = hub_for_cb.snapshot().remove(ID) {
                        snap["actionStates"] =
                            serde_json::to_value(runner_for_cb.snapshot()).unwrap_or(Value::Null);
                        hub_for_cb.publish(ID, &snap);
                    }
                });
                self.runner.start(hub, id, fallback_cwd, wake_cb)?;
                Ok(Value::Null)
            }
            "cancelQuickAction" => {
                let id = payload
                    .as_str()
                    .or_else(|| payload["id"].as_str())
                    .unwrap_or_default();
                Ok(json!({ "cancelled": self.runner.cancel(id) }))
            }
            _ => Err(format!("{ID}: unsupported action '{action}'")),
        }
    }
}
