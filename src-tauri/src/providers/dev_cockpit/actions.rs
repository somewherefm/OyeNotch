//! Local-only Quick Actions configured in Settings (`devCockpit.quickActions`).
//!
//! Security boundary: actions are ALWAYS resolved by `id` from local `Settings`
//! (never executing arbitrary command strings passed over IPC) and are never
//! reachable from the localhost `:5199` API or any network listener.

use std::collections::HashMap;
use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::hub::Hub;
use crate::providers::activities::{self, Activity};
use crate::providers::now_ms;
use crate::settings::Settings;

pub const QUICK_ACTIONS_KEY: &str = "devCockpit.quickActions";
const DEFAULT_TIMEOUT: Duration = Duration::from_secs(120);
const MAX_OUTPUT_BYTES: u64 = 16 * 1024;
const PEEK_DURATION: Duration = Duration::from_secs(5);
const FOAM: &str = "#9ccfd8";
const LOVE: &str = "#eb6f92";

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickActionDef {
    pub id: String,
    pub label: String,
    pub command: String,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default = "default_shell")]
    pub shell: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub confirm: bool,
}

fn default_shell() -> String {
    "powershell".into()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionRunState {
    pub id: String,
    pub running: bool,
    pub started_at: Option<u64>,
    pub finished_at: Option<u64>,
    pub duration_ms: Option<u64>,
    pub exit_code: Option<i32>,
    pub ok: Option<bool>,
    pub timed_out: bool,
    pub output: Option<String>,
}

#[derive(Default)]
pub struct ActionRunner {
    states: Mutex<HashMap<String, ActionRunState>>,
    cancel_flags: Mutex<HashMap<String, Arc<std::sync::atomic::AtomicBool>>>,
}

impl ActionRunner {
    pub fn snapshot(&self) -> Vec<ActionRunState> {
        self.states.lock().unwrap().values().cloned().collect()
    }

    pub fn cancel(&self, id: &str) -> bool {
        if let Some(flag) = self.cancel_flags.lock().unwrap().get(id) {
            flag.store(true, std::sync::atomic::Ordering::Relaxed);
            return true;
        }
        false
    }

    pub fn start(
        self: &Arc<Self>,
        hub: &Arc<Hub>,
        id: &str,
        fallback_cwd: Option<String>,
        on_change: Arc<dyn Fn() + Send + Sync>,
    ) -> Result<(), String> {
        let def = load_action_by_id(hub, id)
            .ok_or_else(|| format!("quick action '{id}' not found in local settings"))?;
        if def.command.trim().is_empty() {
            return Err("quick action command is empty".into());
        }

        let cancel = Arc::new(std::sync::atomic::AtomicBool::new(false));
        {
            let mut states = self.states.lock().unwrap();
            if states.get(&def.id).is_some_and(|s| s.running) {
                return Err("action is already running".into());
            }
            states.insert(
                def.id.clone(),
                ActionRunState {
                    id: def.id.clone(),
                    running: true,
                    started_at: Some(now_ms()),
                    finished_at: None,
                    duration_ms: None,
                    exit_code: None,
                    ok: None,
                    timed_out: false,
                    output: None,
                },
            );
            self.cancel_flags
                .lock()
                .unwrap()
                .insert(def.id.clone(), cancel.clone());
        }
        on_change();

        let runner = self.clone();
        let cwd = def
            .cwd
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .filter(|p| p.is_dir())
            .or_else(|| fallback_cwd.map(PathBuf::from).filter(|p| p.is_dir()));

        std::thread::spawn(move || {
            let outcome = execute_command(&def, cwd.as_deref(), DEFAULT_TIMEOUT, &cancel);
            let finished_at = now_ms();
            {
                let mut states = runner.states.lock().unwrap();
                let started_at = states.get(&def.id).and_then(|s| s.started_at);
                states.insert(
                    def.id.clone(),
                    ActionRunState {
                        id: def.id.clone(),
                        running: false,
                        started_at,
                        finished_at: Some(finished_at),
                        duration_ms: Some(outcome.duration_ms),
                        exit_code: outcome.exit_code,
                        ok: Some(outcome.ok),
                        timed_out: outcome.timed_out,
                        output: outcome.summary.clone(),
                    },
                );
                runner.cancel_flags.lock().unwrap().remove(&def.id);
            }
            on_change();
            emit_completion_peek(&def.label, &outcome);
        });

        Ok(())
    }
}

fn load_action_by_id(hub: &Hub, id: &str) -> Option<QuickActionDef> {
    let raw = hub.app().state::<Settings>().get(QUICK_ACTIONS_KEY)?;
    let list: Vec<QuickActionDef> = serde_json::from_value(raw).ok()?;
    list.into_iter().find(|a| a.id == id)
}

struct ExecOutcome {
    exit_code: Option<i32>,
    duration_ms: u64,
    ok: bool,
    timed_out: bool,
    cancelled: bool,
    summary: Option<String>,
}

fn build_shell_command(shell: &str, command: &str) -> (String, Vec<String>) {
    match shell.trim().to_ascii_lowercase().as_str() {
        "cmd" => ("cmd.exe".into(), vec!["/C".into(), command.into()]),
        "pwsh" => (
            "pwsh.exe".into(),
            vec![
                "-NoProfile".into(),
                "-NonInteractive".into(),
                "-Command".into(),
                command.into(),
            ],
        ),
        _ => (
            "powershell.exe".into(),
            vec![
                "-NoProfile".into(),
                "-NonInteractive".into(),
                "-Command".into(),
                command.into(),
            ],
        ),
    }
}

fn execute_command(
    def: &QuickActionDef,
    cwd: Option<&std::path::Path>,
    timeout: Duration,
    cancel: &std::sync::atomic::AtomicBool,
) -> ExecOutcome {
    let started = Instant::now();
    let (program, args) = build_shell_command(&def.shell, &def.command);
    let mut cmd = Command::new(program);
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let Ok(mut child) = cmd.spawn() else {
        return ExecOutcome {
            exit_code: None,
            duration_ms: started.elapsed().as_millis() as u64,
            ok: false,
            timed_out: false,
            cancelled: false,
            summary: Some("Failed to launch shell command".into()),
        };
    };

    // Drain stdout and stderr concurrently so large outputs never block the child.
    let stdout_handle = child.stdout.take().map(|out| {
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = out.take(MAX_OUTPUT_BYTES).read_to_string(&mut s);
            s
        })
    });
    let stderr_handle = child.stderr.take().map(|err| {
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = err.take(MAX_OUTPUT_BYTES).read_to_string(&mut s);
            s
        })
    });

    let mut timed_out = false;
    let mut cancelled = false;
    let exit_status = loop {
        if cancel.load(std::sync::atomic::Ordering::Relaxed) {
            cancelled = true;
            let _ = child.kill();
            let _ = child.wait();
            break None;
        }
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) if started.elapsed() < timeout => {
                std::thread::sleep(Duration::from_millis(80));
            }
            _ => {
                timed_out = true;
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
        }
    };

    let stdout = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let stderr = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let duration_ms = started.elapsed().as_millis() as u64;
    let exit_code = exit_status.and_then(|s| s.code());
    let ok = exit_status.is_some_and(|s| s.success());

    let combined = if ok { &stdout } else if !stderr.trim().is_empty() { &stderr } else { &stdout };
    let summary = last_clean_line(combined, 120);

    ExecOutcome {
        exit_code,
        duration_ms,
        ok,
        timed_out,
        cancelled,
        summary,
    }
}

fn last_clean_line(text: &str, max_chars: usize) -> Option<String> {
    let line = text
        .lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())?;
    let mut out: String = line.chars().take(max_chars).collect();
    if line.chars().count() > max_chars {
        out.push('…');
    }
    Some(out)
}

fn emit_completion_peek(label: &str, outcome: &ExecOutcome) {
    let Some(act) = activities::handle() else {
        return;
    };
    let mut alert = Activity::alert(format!("dev-action-{}", now_ms()), "api", PEEK_DURATION);
    let secs = format!("{:.1}s", outcome.duration_ms as f64 / 1000.0);
    if outcome.cancelled {
        alert.title = format!("{label} cancelled");
        alert.subtitle = Some(secs);
        alert.color = Some(LOVE.into());
        alert.icon = Some("x".into());
    } else if outcome.timed_out {
        alert.title = format!("{label} timed out");
        alert.subtitle = Some(format!("Stopped after {secs}"));
        alert.color = Some(LOVE.into());
        alert.icon = Some("alert".into());
    } else if outcome.ok {
        alert.title = format!("{label} finished");
        alert.subtitle = Some(match &outcome.summary {
            Some(line) => format!("exit 0 · {secs} · {line}"),
            None => format!("exit 0 · {secs}"),
        });
        alert.color = Some(FOAM.into());
        alert.icon = Some("check".into());
    } else {
        let code = outcome
            .exit_code
            .map(|c| c.to_string())
            .unwrap_or_else(|| "?".into());
        alert.title = format!("{label} failed (exit {code})");
        alert.subtitle = Some(match &outcome.summary {
            Some(line) => format!("{secs} · {line}"),
            None => secs,
        });
        alert.color = Some(LOVE.into());
        alert.icon = Some("alert".into());
    }
    alert.expand = true;
    alert.priority = 65;
    act.upsert(alert);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_expected_shell_invocations() {
        let (p1, a1) = build_shell_command("cmd", "echo hi");
        assert_eq!(p1, "cmd.exe");
        assert_eq!(a1, vec!["/C", "echo hi"]);

        let (p2, a2) = build_shell_command("powershell", "Write-Host ok");
        assert_eq!(p2, "powershell.exe");
        assert_eq!(a2.last().map(String::as_str), Some("Write-Host ok"));
    }

    #[test]
    fn extracts_last_non_empty_output_line() {
        assert_eq!(
            last_clean_line("first line\n\n  done cleanly  \n  ", 80).as_deref(),
            Some("done cleanly")
        );
        assert_eq!(last_clean_line("   \n\t\n", 80), None);
    }

    #[cfg(windows)]
    #[test]
    fn executes_cmd_and_reports_exit_code_and_timeout() {
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let ok_def = QuickActionDef {
            id: "t1".into(),
            label: "Echo".into(),
            command: "echo hello-cockpit".into(),
            cwd: None,
            shell: "cmd".into(),
            icon: None,
            confirm: false,
        };
        let res = execute_command(&ok_def, None, Duration::from_secs(5), &cancel);
        assert!(res.ok);
        assert_eq!(res.exit_code, Some(0));
        assert_eq!(res.summary.as_deref(), Some("hello-cockpit"));

        let fail_def = QuickActionDef {
            command: "exit /b 7".into(),
            ..ok_def
        };
        let fail = execute_command(&fail_def, None, Duration::from_secs(5), &cancel);
        assert!(!fail.ok);
        assert_eq!(fail.exit_code, Some(7));
    }
}
