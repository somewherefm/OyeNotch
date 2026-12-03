//! Lightweight build process watcher: tracks builds that run for at least 3 s
//! and emits a deduplicated completion peek via `activities` when they finish.

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use serde::Serialize;

use crate::providers::activities::{self, Activity};
use crate::providers::{now_ms, process};

/// Minimum build duration before a completion alert fires (skips instant sub-second runs).
const MIN_BUILD_MS: u64 = 3_000;
/// Suppress duplicate alerts for the same tool within this window.
const DEDUP_WINDOW_MS: u64 = 10_000;
const PEEK_DURATION: Duration = Duration::from_secs(4);
/// Rosé Pine Foam (`#9ccfd8`) for build completion peeks.
const FOAM: &str = "#9ccfd8";

const BUILD_TOOLS: &[(&str, &str)] = &[
    ("cargo", "Cargo"),
    ("rustc", "Rustc"),
    ("tsc", "TypeScript"),
    ("vite", "Vite"),
    ("esbuild", "esbuild"),
    ("webpack", "Webpack"),
    ("msbuild", "MSBuild"),
    ("gradle", "Gradle"),
    ("mvn", "Maven"),
    ("dotnet", ".NET"),
    ("go", "Go"),
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveBuild {
    pub tool: String,
    pub started_at: u64,
}

#[derive(Default)]
pub struct BuildWatcher {
    /// tool stem -> first-seen timestamp (unix ms)
    active: HashMap<&'static str, u64>,
    /// tool stem -> last alert timestamp (unix ms)
    last_alert: HashMap<&'static str, u64>,
}

impl BuildWatcher {
/// Scans running build processes (excluding our own process tree, e.g. `tauri dev`'s
    /// parent `cargo run`), updates state, and emits deduplicated peeks.
    pub fn poll(&mut self, alerts_enabled: bool) -> Vec<ActiveBuild> {
        let excluded = ancestor_pids();
        let mut seen = HashSet::new();
        for &(stem, _) in BUILD_TOOLS {
            if process::processes_named(stem)
                .into_iter()
                .any(|(pid, _)| !excluded.contains(&pid))
            {
                seen.insert(stem);
            }
        }
        let now = now_ms();
        let finished = self.step(&seen, now);
        if alerts_enabled && let Some(act) = activities::handle() {
            for (label, elapsed_ms) in finished {
                let mut alert =
                    Activity::alert(format!("dev-build-{}", label.to_lowercase()), "api", PEEK_DURATION);
                alert.title = format!("{label} build finished");
                alert.subtitle = Some(format!("Completed in {:.1}s", elapsed_ms as f64 / 1000.0));
                alert.icon = Some("check".into());
                alert.color = Some(FOAM.into());
                alert.expand = true;
                alert.priority = 55;
                act.upsert(alert);
            }
        }
        self.snapshot()
    }

    fn step(&mut self, running: &HashSet<&'static str>, now: u64) -> Vec<(&'static str, u64)> {
        for &stem in running {
            self.active.entry(stem).or_insert(now);
        }

        let ended: Vec<(&'static str, u64)> = self
            .active
            .iter()
            .filter(|(stem, _)| !running.contains(*stem))
            .map(|(&stem, &started)| (stem, started))
            .collect();

        let mut finished = Vec::new();
        for (stem, started) in ended {
            self.active.remove(stem);
            let elapsed = now.saturating_sub(started);
            if elapsed < MIN_BUILD_MS {
                continue;
            }
            let deduped = self
                .last_alert
                .get(stem)
                .is_some_and(|&prev| now.saturating_sub(prev) < DEDUP_WINDOW_MS);
            if !deduped {
                self.last_alert.insert(stem, now);
                let label = BUILD_TOOLS
                    .iter()
                    .find(|(s, _)| *s == stem)
                    .map(|(_, l)| *l)
                    .unwrap_or(stem);
                finished.push((label, elapsed));
            }
        }
        finished
    }

    fn snapshot(&self) -> Vec<ActiveBuild> {
        let mut out: Vec<ActiveBuild> = self
            .active
            .iter()
            .map(|(&stem, &started_at)| {
                let tool = BUILD_TOOLS
                    .iter()
                    .find(|(s, _)| *s == stem)
                    .map(|(_, l)| (*l).to_string())
                    .unwrap_or_else(|| stem.to_string());
                ActiveBuild { tool, started_at }
            })
            .collect();
        out.sort_by_key(|b| b.started_at);
        out
    }
}

/// Returns our own PID and every ancestor PID up the parent chain so `tauri dev`'s
/// host `cargo run` / `bun` processes are never mistaken for an active user build.
#[cfg(windows)]
fn ancestor_pids() -> HashSet<u32> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };

    let mut parents: HashMap<u32, u32> = HashMap::new();
    unsafe {
        if let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
            let mut entry = PROCESSENTRY32W {
                dwSize: size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
            while more {
                parents.insert(entry.th32ProcessID, entry.th32ParentProcessID);
                more = Process32NextW(snapshot, &mut entry).is_ok();
            }
            let _ = CloseHandle(snapshot);
        }
    }
    collect_ancestors(std::process::id(), &parents)
}

#[cfg(not(windows))]
fn ancestor_pids() -> HashSet<u32> {
    HashSet::from([std::process::id()])
}

fn collect_ancestors(start: u32, parents: &HashMap<u32, u32>) -> HashSet<u32> {
    let mut chain = HashSet::new();
    let mut cur = start;
    for _ in 0..16 {
        if cur == 0 || !chain.insert(cur) {
            break;
        }
        let Some(&parent) = parents.get(&cur) else {
            break;
        };
        cur = parent;
    }
    chain
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn walks_ancestor_chain_without_looping() {
        // Matches `cargo (4948) -> cargo (20740) -> dynamic-island (16580)`.
        let parents = HashMap::from([(16580, 20740), (20740, 4948), (4948, 28164), (28164, 0)]);
        let chain = collect_ancestors(16580, &parents);
        assert!(chain.contains(&16580));
        assert!(chain.contains(&20740));
        assert!(chain.contains(&4948));
        assert!(chain.contains(&28164));
        assert!(!chain.contains(&9999));
    }

    #[test]
    fn ignores_short_runs_and_deduplicates_completions() {
        let mut watcher = BuildWatcher::default();
        let cargo_on = HashSet::from(["cargo"]);
        let empty = HashSet::new();

        // 1s run: too short, no alert.
        assert!(watcher.step(&cargo_on, 1_000).is_empty());
        assert!(watcher.step(&empty, 2_000).is_empty());

        // 5s run: alerts once.
        assert!(watcher.step(&cargo_on, 10_000).is_empty());
        let done = watcher.step(&empty, 15_000);
        assert_eq!(done, vec![("Cargo", 5_000)]);

        // Another 4s run ending within 10s dedup window: suppressed.
        assert!(watcher.step(&cargo_on, 16_000).is_empty());
        assert!(watcher.step(&empty, 20_000).is_empty());

        // After dedup window passes: alerts again.
        assert!(watcher.step(&cargo_on, 26_000).is_empty());
        let done2 = watcher.step(&empty, 30_000);
        assert_eq!(done2, vec![("Cargo", 4_000)]);
    }
}
