# MyIsland Development Plan

This document tracks the 7-phase roadmap for transforming upstream **MyIsland** (`HeyyCzer/windows-island` `v0.5.3`, commit `d38e846`) into a personalised Rosé Pine Windows desktop companion on the local branch `customize/rosepine`.

> **Tip:** Pair concrete design and feature details with [CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md) (single source of truth) and [CHANGELOG.md](./CHANGELOG.md).

---

## Current Status Summary

| Phase | Title | Status | Commit(s) |
| --- | --- | --- | --- |
| **Phase 0** | Audit, Branch Setup & Documentation | **Done** | `bd64a37` |
| **Phase 1** | Rosé Pine Theme, Glass Split, Animated Outline & Idle Shell | **Done** | `c26c12c` .. `3fc4885` |
| **Phase 2** | Typography (Local Variable Nunito) | **Done** | `da058a4` |
| **Phase 3** | Module Layout Cleanup, Shortcut Gating & Settings Migration v2 | **Done** | `340bbdc` |
| **Phase 4** | AI Agents — Antigravity CLI (`agy`) Only | **Done** | `e635a97`, `07dd103` |
| **Phase 5** | Developer Cockpit (`dev-cockpit` Module) | **Next** | — |
| **Phase 6** | Desktop Pet (Custom State Machine + Selectable Coats) | **Pending** | — |
| **Final** | Polish, Multi-Monitor Verification & Local Build | **Pending** | — |

---

## Guiding Goals & Guardrails

1. **Cohesive Visual Identity:** Rosé Pine dark/glass aesthetic, local Nunito typography, and smooth spring micro-interactions.
2. **Everyday Utility:** Calm at rest, immediately useful on glance, hover, or click without noise or bloat.
3. **Zero Regressions:** Preserve click-through hit-testing (`data-hit`), fullscreen auto-hide (`hideInFullscreen`), native Win11 frosted glass (`data-glass` + `<GlassProbes />`), `MAX_HEIGHT = 560`, and personal saved settings (`settings.json.bak` backup preserved).
4. **Honest Telemetry & Clean CI:** Never fabricate data, never write to `~/.claude` or `~/.gemini`, and pass all CI checks before every commit (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).

---

## Phase 0 — Audit, Branch Setup & Documentation (Done)

- [x] Inspected upstream architecture (Tauri v2 backend, React 19 frontend, Tailwind v4 tokens, Motion v14 springs, 12 built-in modules, plugin SDK).
- [x] Created `customize/rosepine` branch and committed `documentation/` (`ABOUT.md`, `CHANGELOG.md`, `CUSTOMIZATION_SPEC.md`, `DEVELOPMENT_PLAN.md`, `INSTRUCTIONS.md`, `prompt.txt`, `inspo/cat-poses.jpg`).
- [x] Audited local Antigravity data sources, Windows APIs, `~/.claude/settings.json`, and cross-module coupling risks.

---

## Phase 1 — Rosé Pine Theme, Glass Split, Animated Outline & Idle Shell (Done)

- [x] **Rosé Pine Tokens & Settings Theme:** Updated `src/styles.css`, `SettingsApp.tsx`, `TitleBar.tsx`, `form.tsx`, `button.tsx`, `card.tsx`, and `src-tauri/src/settings.rs` window background (`#191724` base, `#1f1d2e` surface, `#26233a` hairline, `#e0def4` text, `#c4a7e7` Iris accent, `#eb6f92` Love, `#f6c177` Gold, `#9ccfd8` Foam).
- [x] **Animated Border & Presets:** Added `"rosepine"` border preset (`#c4a7e7`, `#ebbcba`, `#9ccfd8`), defaulted `borderThickness: 1`, `animateBorder: true`, `glass: "moderate"`, enabled `Rim` on both `dynamic` notch (top-open contour with ear fade) and `windows` pill, and unlocked Appearance controls for both styles.
- [x] **Idle vs. Opened Glass Split:** Idle/collapsed states stay crisp solid `#000` (omitting `data-glass` so the native Win11 glass backdrop hides completely); opened states (`expanded` / `peek`) apply Rosé Pine acrylic tint `rgba(25, 23, 36, 0.65)` and Rosé Pine shadows.
- [x] **Idle Shell & Reserved Pet Slot:** Thickened idle shapes (`dynamic: 176×28, r: 14, ear: 8`; `windows: 176×36, r: 18`, bare `148×34, r: 17`) with a reserved `24×24` left pet slot (`data-pet-slot="idle"`).
- [x] **Maximized-Window Ergonomics:** Added `is_maximized_active` / `island://maximized` (`src-tauri/src/window.rs`) so `dynamic` idle auto-minimizes to a plain solid `#000` `150×8` sliver (no gradient outline or glow) and switches to click-only open (hover-out still closes) whenever any maximized window is open on the monitor.
- [x] **Settings Migration v1:** One-time versioned migration backing up `settings.json` to `settings.json.bak` while preserving personal keys (`shortcut.module.clipboard`, `appearance.tabsPosition`, `appearance.idleClock`).

---

## Phase 2 — Typography (Done)

- [x] Verified OpenType `hmtx`/`HVAR` tables: variable **Nunito (`400..800`)** has natively tabular `600`-unit digits (`[0, 0]` variation delta across weights).
- [x] Bundled `src/assets/fonts/nunito-latin.woff2` and `nunito-latin-ext.woff2` locally (offline, no CDN, no new dependencies).
- [x] Replaced `"Inter"` with `"Nunito"` in `src/styles.css`, tuned `IdleClock` to `15px` / weight `600`, and aligned `ClockPanel` hero time to Nunito.

---

## Phase 3 — Module Layout Cleanup & Shortcut Gating (Done)

- [x] **Pinned Tab Bar (order):** `ai-agents`, `clipboard` (`pinnedAlways`), `clock`, `music`, `monitor`.
- [x] **Launcher-Only:** `notifications`, `find`, `shelf`, `github`.
- [x] **Disabled by Default (source preserved):** `ask` and `hydration` (including fixing `useAskEnabled()` to default `false`).
- [x] **`activities` Option A (`backgroundOnly: true`):** Hidden from tab bar, launcher, placement selector, and shortcuts page; `activities.volume`, `battery`, and `bluetooth` default to `false` while keeping notification, monitor, and local HTTP API (`127.0.0.1:5199`) popups active (verified live via `POST /notify`).
- [x] **Shortcut Gating:** Gated global shortcut registration in `src-tauri/src/providers/shortcuts.rs` on `module.<id>.enabled` (so `Ctrl+Alt+Space` is not registered when `ask` is disabled) and unregistered shortcuts when modules turn off.
- [x] **Settings Migration v2:** Updated saved layout and module defaults while preserving `settings.json.bak` and all personal keys.

---

## Phase 4 — AI Agents: Antigravity CLI (`agy`) Only (Done)

- [x] **Claude Code & Codex Removal:** Deleted Claude and Codex frontend modules, Rust providers (`src-tauri/src/providers/{claude,codex}/`), bundled Claude sounds, `STATUSLINE_BRIDGE_FLAG` / `run_statusline_bridge`, and multi-agent/permission/chart UI; changed `POST /claude/hook` to return `410 Gone`; confirmed `~/.claude/settings.json` was clean (no hooks/statusLine pointing at MyIsland).
- [x] **Shared Coupling Preserved:** Moved `ClaudeIcon` into `src/modules/ask/components/ClaudeIcon.tsx` and kept `src/modules/ai-agents/common/format.ts` intact for shared consumers.
- [x] **CLI-Only Live Quota (`agy usage --json`):** Dedicated background thread polls `agy.exe usage --json` (`CREATE_NO_WINDOW`, closed stdin, 25s timeout; no Desktop app or PowerShell scraping required), orders `5h` ahead of `weekly`, filters epoch `1970-01-01` resets, detects quota resets for `peekOnLimitsReset`, and persists readings to `antigravity-quota.json` with a mandatory `"as of HH:MM"` stale badge while fetching or offline.
- [x] **Live CLI Telemetry (Read-Only):** Reads `~/.gemini/antigravity-cli/` (`history.jsonl`, `settings.json`, `brain/<id>/.system_generated/logs/transcript.jsonl`, `conversations/<id>.db-wal`) plus `processes_named("agy")` every 3s while active to show live sessions (`working`/`done`/`idle`), tool activities, model, today's token totals, and `openProject` folder launching.
- [x] **Rosé Pine Single-Provider UI:** Restyled `AgentCard`, `LimitBar`, `AgentsPanel`, `AntigravitySettings`, mocks, and all 3 locales (`en`, `pt-BR`, `zh-CN`) to Rosé Pine (`#c4a7e7` Iris, `#f6c177` Gold, `#eb6f92` Love).

---

## Phase 5 — Developer Cockpit (`dev-cockpit` Module) (Next)

Build a dedicated `dev-cockpit` module (default placement: launcher-only, optional user-remappable shortcut):

- [ ] **Windows Port Detection (In-Process):** Enable only the 2 approved `windows` crate features in `src-tauri/Cargo.toml` (`Win32_NetworkManagement_IpHelper`, `Win32_Networking_WinSock`) and call `GetExtendedTcpTable` in-process (no new crates, no `netstat` subprocess) to list localhost listening dev ports + owning process, click to open in browser, and confirm-before-stop.
- [ ] **Active & Recent Projects:** Detect active/recent workspaces read-only from `~/.gemini/antigravity-cli/history.jsonl` and `trustedWorkspaces` (never write to `~/.gemini`), with a manual Settings fallback.
- [ ] **Git Status:** Non-blocking, debounced `git status --porcelain=v2 --branch` (`CREATE_NO_WINDOW`, strict timeout), paused or slowed while collapsed.
- [ ] **Build Watcher & Alerts:** Lightweight build process detection + integration with the existing local HTTP API (`127.0.0.1:5199` `POST /notify`, `/activity`) with deduplicated peeks.
- [ ] **Tests & Verification:** Rust unit tests for git porcelain parsing, port filtering, and project resolution + full CI checks.

---

## Phase 6 — Desktop Pet (Pending)

- [ ] **Sprite Extraction & Rosé Pine Coat:** Copy all 24 `documentation/oneko/public/skins/*.png` (256×128, 8×4 grid of 32×32 frames) into `src/assets/pet-skins/` (~180 KB total), create a custom **Rosé Pine** default coat, preserve upstream skin artwork credits in `documentation/ABOUT.md` (per `oneko/docs/skins.md`), and remove temporary `documentation/oneko/`.
- [ ] **Design Approval Gate:** Show the pixel-art sprite & coat picker in the app for user approval before wiring full behaviors.
- [ ] **Lightweight `<DesktopPet />` State Machine:** Purpose-built stepped-frame component sitting inside `data-pet-slot="idle"` (`pointer-events: none`, zero layout shift or click stealing; no `oneko` runtime or extra dependencies) with a live coat picker in Settings → Desktop Pet.
- [ ] **Idle Sleep & Reactions:** Add `get_idle_ms` Rust command using already-enabled `GetLastInputInfo` + `GetTickCount` (zero `Cargo.toml` changes). Wire awake idle (sit, groom, yawn), sleep after N idle minutes, music dance/bob, Antigravity working pose, notification/build alert reaction, editable time-aware speech bubbles, and pause when fullscreen/hidden.

---

## Final — Verification, Polish & Local Packaging (Pending)

- [ ] Verify multi-monitor placement, DPI scaling, maximized/fullscreen behavior, drag-and-drop, and frosted glass across all modules.
- [ ] Confirm all CI checks pass (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] Build local installer (`bun run app:build:local`) when ready for daily use.
