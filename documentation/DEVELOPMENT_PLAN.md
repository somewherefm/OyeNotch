# MyIsland Development Plan

This document tracks the roadmap for transforming upstream **MyIsland** (`HeyyCzer/windows-island` `v0.5.3`, commit `d38e846`) into a personalised Rosé Pine Windows desktop companion on the local branch `customize/rosepine`.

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
| **Phase 5** | Developer Cockpit (`dev-cockpit` + QR Share + Quick Actions) | **Next** | — |
| **Phase 6** | Desktop Pet (Custom State Machine + Selectable Coats) | **Pending** | — |
| **Phase 7** | Idle-Notch Micro-Gestures + Volume & Brightness HUD | **Pending** | — |
| **Phase 8** | Foreground-App Awareness | **Pending** | — |
| **Phase 9** | Phone Bridge (Self-Hosted LAN AirDrop-Style) | **Pending** | — |
| **Phase 10** | Drag-to-Notch Action Zones (Extends Shelf) | **Pending** | — |
| **Phase 11** | Wallpaper Changer (Per-Monitor + Rim Palette) | **Pending** | — |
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

**Goal:** Give developers one compact launcher-only workspace panel combining active git status, localhost dev servers (with LAN QR sharing), lightweight build alerts, recent projects, and user-defined local Quick Actions.

**Design Summary:** Runs a non-blocking Rust `dev_cockpit` provider (`GetExtendedTcpTable` in-process, debounced `git status --porcelain=v2 --branch`, read-only Antigravity CLI workspace discovery, and sandboxed Quick Action runner) feeding a Rosé Pine panel (`<= MAX_HEIGHT = 560`). Introduces the **shared QR SVG utility** reused by Phase 9.

- [ ] **Windows Port Detection (In-Process):** Enable only the 2 approved `windows` crate features in `src-tauri/Cargo.toml` (`Win32_NetworkManagement_IpHelper`, `Win32_Networking_WinSock`) and call `GetExtendedTcpTable` in-process (no new crates, no `netstat` subprocess) to list listening dev ports + owning process + bind address (`127.0.0.1` vs `0.0.0.0`/LAN), click to open in browser, and confirm-before-stop.
- [ ] **Shared QR Share for Dev Servers:** Add one shared zero-dependency QR component/utility (`src/components/QrCode.tsx` + `src/core/qr.ts`, reused in Phase 9) and a "Share to phone" button on each detected dev server row showing a QR for `http://<lan-ip>:<port>`. Inspect the bind address from `GetExtendedTcpTable`: if the server only listens on `127.0.0.1`, show a clear hint (`"Bound to localhost only — restart with --host to share on LAN"`) instead of a broken QR. If the self-contained encoder cannot reliably cover required URL lengths, stop and inform the user before switching to a library.
- [ ] **Active & Recent Projects:** Detect active/recent workspaces read-only from `~/.gemini/antigravity-cli/history.jsonl` and `trustedWorkspaces` (never write to `~/.gemini`), with a manual Settings fallback.
- [ ] **Git Status:** Non-blocking, debounced `git status --porcelain=v2 --branch` (`CREATE_NO_WINDOW`, strict timeout), paused or slowed while collapsed. Expose a clean snapshot shape reusable by Phase 8 foreground awareness.
- [ ] **Build Watcher & Alerts:** Lightweight build process detection + integration with the existing local HTTP API (`127.0.0.1:5199` `POST /notify`, `/activity`) with deduplicated peeks.
- [ ] **Quick Actions (Inside Cockpit):** User-defined buttons configured in Settings (`label`, `command`, `cwd`, `shell`, `icon`, `confirm`), executed through Rust with `CREATE_NO_WINDOW`, non-blocking background thread, strict timeout, output size cap, and a completion peek (exit code + duration) via `activities`. Strictly local settings only — never triggerable from `:5199` or any network listener.
- [ ] **Likely Files Touched:**
  - *Rust:* `src-tauri/Cargo.toml` (2 approved `windows` features), `src-tauri/src/providers/dev_cockpit/{mod.rs,ports.rs,git.rs,actions.rs}`, `src-tauri/src/providers/mod.rs`.
  - *Frontend:* `src/core/qr.ts`, `src/components/QrCode.tsx`, `src/modules/dev-cockpit/{index.tsx,settings.ts,types.ts,components/*}`, `src/modules/index.ts`, `src/locales/{en,pt-BR,zh-CN}.json5`, `src/dev/mock/`.
- [ ] **Planned Settings Keys:** `devCockpit.projectPath`, `devCockpit.quickActions`, `devCockpit.buildAlerts`, `devCockpit.portFilter`.
- [ ] **Dependencies (Approved — no new crates):**
  - `Win32_NetworkManagement_IpHelper` + `Win32_Networking_WinSock` on existing `windows = "0.62"` crate (approved).
  - Zero-dependency `src/core/qr.ts` self-contained encoder (approved; no npm package). Any other new dependency still requires explicit approval.
- [ ] **Security / Privacy Notes:** Read-only on `~/.gemini`; Quick Actions stored only in local `settings.json`, require explicit confirmation when `confirm: true`, and are completely unreachable from localhost HTTP API or Phone Bridge.
- [ ] **Tests & CI:** Rust unit tests for `git status --porcelain=v2` parsing, bind-address `is_lan_exposed` classification, port filtering, and Quick Action timeout/exit reporting; frontend unit tests that **decode-verify** typical LAN URLs produced by `src/core/qr.ts`; full CI (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] **Rust Restart Needed:** Yes (new Rust provider + `Cargo.toml` features).
- [ ] **Desktop Verification:** Start a local dev server (`127.0.0.1` vs `--host`), verify localhost warning vs LAN QR **visually scanned with a phone camera**, verify git branch/dirty counts on `MyIsland`, run a Quick Action with confirmation and verify completion peek.

---

## Phase 6 — Desktop Pet (Pending)

- [ ] **Sprite Extraction & Rosé Pine Coat:** Copy all 24 `documentation/oneko/public/skins/*.png` (256×128, 8×4 grid of 32×32 frames) into `src/assets/pet-skins/` (~180 KB total), create a custom **Rosé Pine** default coat, preserve upstream skin artwork credits in `documentation/ABOUT.md` (per `oneko/docs/skins.md`), and remove temporary `documentation/oneko/`.
- [ ] **Design Approval Gate:** Show the pixel-art sprite & coat picker in the app for user approval before wiring full behaviors.
- [ ] **Lightweight `<DesktopPet />` State Machine:** Purpose-built stepped-frame component sitting inside `data-pet-slot="idle"` (`pointer-events: none`, zero layout shift or click stealing; no `oneko` runtime or extra dependencies) with a live coat picker in Settings → Desktop Pet.
- [ ] **Idle Sleep & Reactions:** Add `get_idle_ms` Rust command using already-enabled `GetLastInputInfo` + `GetTickCount` (zero `Cargo.toml` changes). Wire awake idle (sit, groom, yawn), sleep after N idle minutes, music dance/bob, Antigravity working pose, notification/build alert reaction, editable time-aware speech bubbles, and pause when fullscreen/hidden.
- [ ] **HUD Reaction Hook (for Phase 7 Option C):** Expose a lightweight event/state hook on the pet state machine so the Phase 7 Volume/Brightness liquid-fill HUD drives pet reactions (perked ears on volume up, covered ears on mute, squint/blink on brightness) and falls back cleanly to bar-only when the pet is disabled.

---

## Phase 7 — Idle-Notch Micro-Gestures + Volume & Brightness HUD (Pending)

**Goal:** Turn the collapsed notch into a zero-friction tactile controller (scroll for volume, middle-click play/pause, right-click quick menu) paired with a quirky, polished Rosé Pine Volume & Brightness HUD that works even over maximized windows.

**Design Summary:**
- **Micro-Gestures:** Handle `onWheel`, middle-click (`onAuxClick` / `button === 1`), and right-click (`onContextMenu`) on the collapsed shell (`resting` mode). Scrolling on the collapsed notch calls a short sliding hover-open suppression window (~700ms) in `useIslandHover` so scrolling never accidentally opens the full island, while leaving `useWheelTabs` (260ms throttle in `expanded` mode) and left-button drag (`e.button === 0` in `useIslandDrag`) untouched. Each gesture has an independent on/off toggle in Settings.
- **Volume & Brightness HUD (Approved: Option C — Liquid-Fill Bar + Phase 6 Pet Reaction):** Evolve the existing `activities` `Style::Level` compact alert pipeline (`priority: 100`, `~1.5s` resettable expiry) with a liquid-fill Rosé Pine HUD renderer (Iris `#c4a7e7` for volume, Gold `#f6c177` for brightness, Love `#eb6f92` for mute) paired with Phase 6 pet reactions, falling back cleanly to Option A (liquid-fill bar only) when the pet is disabled. Expands temporarily out of the `150×8` maximized sliver without stealing focus (`WS_EX_NOACTIVATE`) and hides automatically in fullscreen (`hideInFullscreen`). Volume reuses existing Core Audio `IAudioEndpointVolume` (`music/volume.rs` + `activities/volume.rs`). Brightness reads & subscribes to internal display `WmiMonitorBrightness` / `WmiMonitorBrightnessEvent` via approved `Win32_System_Wmi` feature (verified live on this laptop's `DISPLAY\CMN1618` panel); external DDC/CI monitors stay in the Backlog. Native Windows flyout is left untouched (Option 1; experimental suppression stays in Backlog only; notch scroll changes volume silently without triggering the native flyout).

- [ ] **Collapsed Scroll → Volume:** Wire collapsed-state `onWheel` to adjust system master volume via existing `music/volume.rs` (`IAudioEndpointVolume::SetMasterVolumeLevelScalar`), push immediate HUD update, and enforce a sliding hover-open suppression window so scrolling never triggers the 110ms hover-open.
- [ ] **Collapsed Middle-Click → Play/Pause:** Wire `button === 1` on collapsed notch to `providerAction("music", "toggle")` (SMTC) without expanding or dragging.
- [ ] **Collapsed Right-Click → Settings:** Wire collapsed right-click to offer **ONLY "Open Settings"** (single-item Rosé Pine quick menu with its own `data-hit` rect synced with `useHitRects`, dismissing on `island://press-outside` / Esc — or direct right-click open if preferred by user; no Hide/Show, Toggle Pet, Recenter, Phone Bridge, or Quit entries).
- [ ] **Volume + Brightness HUD (Option C):** Implement the liquid-fill notch bar (Iris volume / Gold brightness / Love mute) + Phase 6 pet reaction hook with clean fallback to Option A (liquid-fill bar only) when pet is disabled, ~1.5s resettable auto-dismiss, pop-out from the `150×8` maximized sliver, and strict `hideInFullscreen` compliance.
- [ ] **Internal Brightness Watcher:** Add `src-tauri/src/providers/activities/brightness.rs` using `ROOT\WMI` (`WmiMonitorBrightness` + `WmiMonitorBrightnessEvent`) with graceful no-op on desktops without an internal panel.
- [ ] **Likely Files Touched:**
  - *Rust:* `src-tauri/Cargo.toml` (`Win32_System_Wmi` feature on existing `windows` crate — approved), `src-tauri/src/providers/activities/{mod.rs,volume.rs,brightness.rs}`, `src-tauri/src/providers/music/volume.rs`, `src-tauri/src/lib.rs`.
  - *Frontend:* `src/core/useIslandHover.ts`, `src/core/useIslandController.ts`, `src/components/Island.tsx`, `src/components/island/QuickMenu.tsx`, `src/modules/activities/{index.tsx,settings.ts,components/LevelHud.tsx}`, `src/settings/pages/BehaviorPage.tsx`, `src/locales/{en,pt-BR,zh-CN}.json5`.
- [ ] **Planned Settings Keys:** `gestures.scrollVolume`, `gestures.scrollVolumeStep`, `gestures.middleClickMedia`, `gestures.rightClickSettings`, `hud.volume`, `hud.brightness`, `hud.durationMs`.
- [ ] **Dependencies (Approved — features only, no new crates):** `Win32_System_Wmi` feature on existing `windows = "0.62"` crate for event-driven internal display brightness (approved). External DDC/CI stays in Backlog.
- [ ] **Security / Privacy Notes:** Pure local OS audio/display APIs; no keyboard hooks or process injection; native Windows flyout untouched.
- [ ] **Tests & CI:** Frontend unit tests verifying collapsed wheel scroll suppresses the 110ms hover-open timer and clamps volume steps, plus Option C → Option A fallback when pet is disabled; Rust unit tests for brightness normalization and HUD alert expiry reset; full CI (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] **Rust Restart Needed:** Yes.
- [ ] **Desktop Verification:**
  - Scroll over collapsed notch (both normal idle and maximized `150×8` sliver) → confirm volume changes smoothly, liquid-fill HUD + pet reaction appear (and fall back cleanly to bar-only when pet is off), HUD auto-dismisses after ~1.5s, and **explicitly verify scrolling NEVER triggers the 110ms hover-open**.
  - Middle-click toggles music; right-click opens Settings (and if using the single-item menu popover, **explicitly verify its hit rects stay in sync with `useHitRects`** so clicking "Open Settings" never falls through or mis-triggers `press-outside`).
  - Hardware volume & brightness keys trigger the HUD (Iris / Gold / Love); fullscreen video keeps HUD hidden.

---

## Phase 8 — Foreground-App Awareness (Pending)

**Goal:** Extend Phase 1's maximized-window detection with a lightweight, privacy-safe foreground process watcher that adapts the idle notch / default panel to what you're doing (coding, media, or quiet focus).

**Design Summary:** Extends the existing `fg_changed` check in `src-tauri/src/window.rs` (zero duplicate polling loops) using `providers/process.rs` (`window_pid` → `exe_path` → `exe_stem`) to emit `island://foreground` (`{ process }`) debounced by ~200ms. Maps process stems to editable contexts (`dev`, `media`, `quiet`, `default`) in Settings: `dev` surfaces Phase 5's active git branch + dirty count, `media` surfaces compact playback controls, and `quiet` (lectures, video players, presentations, fullscreen) stays silent. **Maximized-window resolution (Approved: Option 2):** keep the `150×8` sliver plain `#000` by default, preselect the matching tab (`dev-cockpit` / `music`) on click-open, show the full mini-view when unmaximized, and include an opt-in per-context toggle to keep the `28px` mini-view pill visible over maximized apps (default OFF).

- [ ] **Foreground Watcher (Extend `window.rs`):** On `fg_changed` (debounced ~200ms, ignoring our own windows), resolve lowercase process stem via `providers/process.rs` and emit `island://foreground` (plus `get_foreground_process` command for initial state). Never read, store, or log window titles.
- [ ] **Context Mapping & Editable Rules:** Add default ruleset (e.g. `dev`: `code`, `agy`, `windowsterminal`, `wt`, `cursor`, `idea64`, `pwsh`; `media`: `spotify`, `vlc`, `mpv`; `quiet`: `powerpnt`, `obs64`, `zoom`, `teams`) editable in Settings → Behavior / Contexts.
- [ ] **Idle Mini-View & Maximized Behavior (Option 2):** Render the full context mini-view in the unmaximized idle notch (reusing Phase 5 git state and existing music state). When maximized: keep the `150×8` sliver pure plain `#000` by default and preselect the matching tab (`dev-cockpit` / `music`) on click-open; add opt-in per-context toggles (`context.keepPillWhenMaximized`, default OFF) to show the `28px` mini-view pill over maximized apps for user-selected contexts only.
- [ ] **Likely Files Touched:**
  - *Rust:* `src-tauri/src/window.rs`, `src-tauri/src/lib.rs`.
  - *Frontend:* `src/core/useForegroundContext.ts`, `src/core/useIslandController.ts`, `src/components/IdleClock.tsx`, `src/components/Island.tsx`, `src/settings/pages/BehaviorPage.tsx`, `src/locales/{en,pt-BR,zh-CN}.json5`.
- [ ] **Planned Settings Keys:** `context.enabled`, `context.rules`, `context.keepPillWhenMaximized`.
- [ ] **Dependencies:** None (reuses existing `window.rs` + `providers/process.rs`).
- [ ] **Security / Privacy Notes:** Process exe stem ONLY — no `GetWindowTextW` calls, no titles stored or logged, no screenshots, 100% local in memory.
- [ ] **Tests & CI:** Frontend unit tests for process-to-context resolution, custom rule overrides, and `quiet`/fullscreen precedence; full CI (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] **Rust Restart Needed:** Yes.
- [ ] **Desktop Verification:** Switch between Windows Terminal / VS Code (`dev`), Spotify (`media`), and PowerPoint / fullscreen video (`quiet`), verifying expected mini-view/default tab behavior and confirming maximized sliver behaves per chosen option.

---

## Phase 9 — Phone Bridge (Self-Hosted LAN AirDrop-Style) (Pending)

**Goal:** Let you pair your phone over local Wi-Fi with one QR scan and send links, text, and files bidirectionally (Phone → PC into Shelf/Clipboard with peek; PC → Phone via a clean mobile web page), with strong LAN-only security guardrails.

**Design Summary:** Runs a **separate, opt-in `tiny_http` listener** (disabled by default; existing `127.0.0.1:5199` API remains strictly loopback-only) bound to `0.0.0.0:<port>` only while active, with an auto-stop inactivity timer and a persistent `"Bridge ON"` badge + one-click kill switch in the island. Reuses Phase 5's shared QR component for pairing and serves a mobile-friendly HTML/JS page directly from Rust (using a `<textarea>` form for Phone → PC text because mobile browsers gate `navigator.clipboard` behind HTTPS).

- [ ] **Opt-In LAN Listener (`tiny_http`):** Separate `src-tauri/src/providers/bridge/` provider, disabled by default, manual Start/Stop toggle + auto-stop after configurable idle duration (default 15 min).
- [ ] **Pairing & Auth Flow (QR + PIN Only):** Generate a cryptographically random 6-digit PIN (`getrandom`) and QR URL (`http://<lan-ip>:<port>/?pair`) using Phase 5's shared zero-dependency QR component. **No manual "type the PC's IP" path is advertised in the UI.** Submitting the PIN issues a 256-bit `HttpOnly; SameSite=Strict` session token; direct URL access still validates `remote_addr`, `Host`, and `Origin` and can never bypass PIN auth.
- [ ] **Mandatory Security Checklist:**
  - [ ] Reject non-private source IPs (`req.remote_addr()` must be RFC 1918 `10/8`, `172.16/12`, `192.168/16`, or loopback `127/8`).
  - [ ] Validate `Host` header against local IP/port and reject cross-origin `Origin` headers (no wildcard CORS — blocks DNS rebinding / drive-by POSTs).
  - [ ] Rate-limit PIN attempts (e.g. 5 failures → 5-minute lockout + island warning).
  - [ ] Enforce per-file size limit (default 50 MB), total upload count/session quota, and streaming writes to disk (never buffer entire uploads in RAM).
  - [ ] Sanitize filenames strictly (strip path separators, `..`, control chars, Windows reserved names `CON`/`NUL`/`PRN`/`COM1`–`COM9`, deduplicate collisions).
  - [ ] Save uploads into one dedicated folder (`Downloads\MyIsland Bridge\` by default) and **NEVER** auto-open or auto-execute them.
  - [ ] Serve PC → Phone downloads with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
  - [ ] Persistent `"Bridge ON"` indicator + one-click kill switch in the island.
  - [ ] Strictly isolated from command execution and Phase 5 Quick Actions (zero hooks or endpoints to run commands).
- [ ] **Incoming & Outgoing UX:**
  - Phone → PC files land in the dedicated folder, get staged onto the existing **Shelf** (`shelf.rs`), and fire a peek via `activities`.
  - Phone → PC links/text land in **Clipboard** history (`clipboard`) with a peek and one-click Copy / Open Link (explicit user click only).
  - PC → Phone list lets the user pick/push files or clipboard items from the island so the paired phone page can download/copy them.
- [ ] **Honest Limitations & Firewall Handling:** Plain HTTP on LAN is **not encrypted** (PIN = pairing auth, not transport encryption; intended for trusted private Wi-Fi only). Document Windows Defender Firewall's one-time Private Network prompt on first enable (never silently alter firewall rules).
- [ ] **Likely Files Touched:**
  - *Rust:* `src-tauri/src/providers/bridge/{mod.rs,auth.rs,http.rs,files.rs,ui.html}`, `src-tauri/src/providers/mod.rs`, `src-tauri/src/providers/shelf.rs` (helper to stage paths), `src-tauri/src/providers/clipboard/mod.rs` (helper to push text item).
  - *Frontend:* `src/modules/phone-bridge/{index.tsx,settings.ts,types.ts,components/*}`, `src/modules/index.ts`, `src/locales/{en,pt-BR,zh-CN}.json5`.
- [ ] **Planned Settings Keys:** `bridge.enabled`, `bridge.port`, `bridge.autoStopMinutes`, `bridge.downloadDir`, `bridge.maxFileMb`.
- [ ] **Dependencies:** None (reuses existing `tiny_http`, `getrandom`, `sha2`, `base64`, and Phase 5's zero-dep `src/core/qr.ts`).
- [ ] **Tests & CI:** Rust unit tests for private-IP allowlist, `Host`/`Origin` validation, PIN rate-limit & lockout, filename sanitization (traversal + Windows reserved names), size-limit rejection, and auto-stop expiry; full CI (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] **Pre-Enable Security Self-Review Gate:** Before the user turns the bridge on for the first time, run a short security self-review covering (1) DNS rebinding (`Host` header mismatch rejected), (2) cross-origin POST (`Origin` mismatch rejected, no wildcard CORS), (3) oversized uploads (streamed abort at `maxFileMb` cap without RAM bloat), and (4) path traversal / Windows reserved filenames (`../`, `..\\`, `CON`, `NUL`, etc.).
- [ ] **Rust Restart Needed:** Yes.
- [ ] **Desktop Verification:** Enable Bridge, allow Windows Firewall on Private networks, scan QR from phone on same Wi-Fi, enter PIN, send text + link + image from phone (verify Shelf/Clipboard + peek, verify file NOT auto-opened), push a PC file and download on phone, verify wrong PIN locks out after 5 tries, verify auto-stop & kill switch immediately close the socket.

---

## Phase 10 — Drag-to-Notch Action Zones (Extends Shelf) (Pending)

**Goal:** Upgrade external file drags toward the notch so the island expands into file-type-aware action drop zones alongside the existing Shelf, without breaking any existing Shelf behavior.

**Design Summary:** Extends the existing Win32 OLE `IDropTarget` (`src-tauri/src/file_drop.rs`) and `useIslandFileDrop.ts` so `DragEnter` sends file metadata (count + extensions), `DragOver` emits throttled window-local CSS `(x, y)` coordinates to highlight the hovered zone, and `Drop` emits `(paths, x, y)` to dispatch the targeted action. Dropping on the Shelf zone (or outside specific action tiles) behaves 100% identically to today (staging by reference, OLE drag-out, double-click open). Originals are **never** deleted or modified; outputs are written beside the source with non-clashing names (`photo (1).webp`, `archive (1).zip`).

- [ ] **Coordinate-Aware OLE Drop Target (`file_drop.rs`):** Extend `DropEvent` with `Enter { paths }` (or metadata summary), throttled `Hover { x, y }`, and `Drop { paths, x, y }` using `ScreenToClient` / window origin + scale factor; ensure `WS_EX_NOACTIVATE` is always restored cleanly on `DragLeave`, `Drop`, and drag cancel.
- [ ] **Action Zones UI (Extends `ShelfPanel` / Drag Overlay):** Keep total height `<= MAX_HEIGHT (560)`. Show zones dynamically by dragged file type:
  - **Shelf** (always shown — exact existing behavior).
  - **Convert Image** (`PNG` / `WebP` / `JPG` — shown when all dragged files are supported images): convert via frontend `<canvas>` (`createImageBitmap` + `canvas.toBlob`), write non-clashing output next to source via Rust command (zero new dependencies!).
  - **Zip** (shown for multiple files or folders): create `.zip` next to source using the **`zip = "9"` crate already in `Cargo.toml`** (zero new crates, no PowerShell subprocess!).
  - **Copy Path** (always shown): copies quoted/newline-separated paths to clipboard with brief confirmation peek.
  - **Send to Phone** (shown **only** when Phase 9 Phone Bridge is ON): pushes paths to the Phone Bridge PC → Phone list.
  - **Open With** (shown for single file): invokes Windows `"openas"` dialog via already-enabled `Win32_UI_Shell` (`ShellExecuteW`).
- [ ] **Likely Files Touched:**
  - *Rust:* `src-tauri/src/file_drop.rs`, `src-tauri/src/providers/shelf.rs` (zip, non-clashing image write, open-with actions), `src-tauri/src/window.rs` (verify drag-cancel focus restore).
  - *Frontend:* `src/core/useFileDrop.ts`, `src/components/island/useIslandFileDrop.ts`, `src/modules/shelf/{index.tsx,actions.ts,components/DropZones.tsx,components/ShelfPanel.tsx}`, `src/locales/{en,pt-BR,zh-CN}.json5`.
- [ ] **Planned Settings Keys:** `shelf.actionZones`, `shelf.imageConvertQuality`.
- [ ] **Dependencies (Approved — zero new deps):** Reuses existing `zip = "9"` (`deflate`) and `Win32_UI_Shell`; image convert uses frontend WebView2 `<canvas>` (`createImageBitmap` + `toBlob`) with Rust only writing the non-clashing output file. Do **not** promote the transitive `image` crate.
- [ ] **Security / Privacy Notes:** Never overwrites or deletes originals; rejects symlinks/paths outside valid files when writing outputs; `"openas"` only runs on user-dropped local files.
- [ ] **Tests & CI:** Rust unit tests for non-clashing output filename generation (`file (1).ext`), zip creation with nested folders (excluding path traversal), and `file_drop` outgoing-drag guard; full CI (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] **Rust Restart Needed:** Yes.
- [ ] **Desktop Verification:**
  - Drag an image over the notch → zones appear & highlight accurately under cursor → test Convert to WebP/PNG (verify original untouched, new file next to it); drag multiple files → Zip; drag a file → Shelf zone (verify identical staging, OLE drag-out, double-click open).
  - **Explicit Drag-Cancel Focus & Click-Through Verification:** Drag a file in from Explorer until the notch expands into drop zones, then drag back outside the window and release to cancel — confirm `WS_EX_NOACTIVATE` is cleanly restored, the island does not steal focus, and click-through never stays stuck off.

---

## Phase 11 — Wallpaper Changer (Per-Monitor + Rim Palette) (Pending)

**Goal:** Browse a local wallpaper folder as a thumbnail grid inside a scrollable panel, click to apply per-monitor Windows wallpapers, and optionally extract a contrast-safe palette from the chosen image to drive **only** the animated outline gradient (keeping the island Rosé Pine and leaving Windows accent/dark mode untouched).

**Design Summary:** Rust scans a configured local folder for image files and sets wallpapers via the already-available Win32 `IDesktopWallpaper` COM interface (`Win32_UI_Shell`, supports per-monitor targeting) with `SystemParametersInfoW(SPI_SETDESKWALLPAPER)` fallback. Frontend renders a `[data-scroll]` thumbnail grid (`<= MAX_HEIGHT = 560`) and extracts 2–3 vibrant stops via `<canvas>` downsampling + HSL contrast/luminance clamping to feed the animated `Rim` gradient when the user enables wallpaper-synced rim colors.

- [ ] **Wallpaper Provider (Rust):** Scan chosen local folder (cached thumbnails, safe extensions `.jpg`/`.jpeg`/`.png`/`.webp`/`.bmp`), list connected monitors via `IDesktopWallpaper::GetMonitorDevicePathCount` / `GetMonitorDevicePathAt` (fallback: all monitors via `SystemParametersInfoW`), and apply wallpaper per monitor or to all monitors.
- [ ] **Thumbnail Grid Module:** Launcher-only `wallpaper` module with folder picker, monitor selector (when multi-monitor), lazy thumbnail grid inside `[data-scroll]` container (`expandedSize.height <= 460`, well under `MAX_HEIGHT = 560`).
- [ ] **Contrast-Safe Rim Palette Extraction (Frontend `<canvas>`):** Extract 2–3 dominant vibrant colors from the selected wallpaper, enforce HSL saturation/luminance bounds (e.g. lightness `48%–82%` so stops stay legible on `#000` and `#191724` without turning washed-out or invisible), and drive ONLY the animated rim stops when `wallpaper.syncRim` is enabled. Island UI tokens stay Rosé Pine; never touches Windows accent color or dark mode.
- [ ] **Likely Files Touched:**
  - *Rust:* `src-tauri/src/providers/wallpaper.rs`, `src-tauri/src/providers/mod.rs`.
  - *Frontend:* `src/core/appearance.ts` (support optional dynamic wallpaper rim stops), `src/core/palette.ts` (canvas extractor + contrast safety clamp), `src/modules/wallpaper/{index.tsx,settings.ts,components/*}`, `src/modules/index.ts`, `src/locales/{en,pt-BR,zh-CN}.json5`.
- [ ] **Planned Settings Keys:** `wallpaper.folder`, `wallpaper.syncRim`, `wallpaper.extractedColors`, `wallpaper.targetMonitor`.
- [ ] **Dependencies:** None (`Win32_UI_Shell` with `IDesktopWallpaper` and `Win32_UI_WindowsAndMessaging` with `SystemParametersInfoW` are already enabled in `Cargo.toml`; palette extraction uses `<canvas>` with zero new deps).
- [ ] **Security / Privacy Notes:** Reads only user-selected local folder; never modifies Windows theme/accent/registry keys outside the standard wallpaper API.
- [ ] **Tests & CI:** Frontend unit tests for palette contrast clamping (pure black/white/muddy images still produce legible rim stops); Rust unit tests for image-extension filtering and path validation; full CI (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] **Rust Restart Needed:** Yes.
- [ ] **Desktop Verification:** Pick a local folder of wallpapers, verify smooth scrolling thumbnails, click a wallpaper to apply on target monitor, toggle `Sync outline to wallpaper` and verify ONLY the animated rim updates while the island remains Rosé Pine and Windows theme/accent stays unchanged.

---

## Final — Verification, Polish & Local Packaging (Pending)

- [ ] Verify multi-monitor placement, DPI scaling, maximized/fullscreen behavior, click-through hit rects, drag-and-drop, and frosted glass across all modules.
- [ ] Confirm all CI checks pass (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] Build local installer (`bun run app:build:local`) when ready for daily use.

---

## Backlog (Unscheduled)

- **Mic / Camera In-Use Indicator (Low Priority):** Read-only Windows `CapabilityAccessManager\ConsentStore\{microphone,webcam}` registry check (`LastUsedTimeStop == 0`) to show a tiny privacy dot on the notch when an app uses the mic or webcam. Feasible with zero new crates (Win32 Registry API), kept unscheduled until core phases finish.
- **External Monitor DDC/CI Brightness (Low Priority):** Optional opt-in polling/control for external displays via `Win32_Devices_Display` (`dxva2` `GetMonitorBrightness` / `SetMonitorBrightness`), deferred from Phase 7 v1 because DDC/CI is slow over I2C, adapter-dependent, and has no push change events.
- **Native Windows Flyout Suppression Toggle (Recorded Idea Only):** Optional experimental toggle to suppress the native Windows volume/brightness flyout. Not scheduled because Windows 10/11 has no supported public API and HWND/XAML-Island hiding hacks risk breaking across OS updates; Phase 7 leaves the native flyout untouched.
