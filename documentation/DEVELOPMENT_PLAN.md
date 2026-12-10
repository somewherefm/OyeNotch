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
| **Phase 5** | Developer Cockpit (`dev-cockpit` + QR Share + Quick Actions) | **Done** | `9303335`, `e34a208` |
| **Phase 6** | Desktop Pet (Custom State Machine + Selectable Coats) | **Done** | `1500c62` .. `addbb50` |
| **Phase 7** | Idle-Notch Micro-Gestures + Volume & Brightness HUD | **Done** | `8da9c6e` |
| **Phase 8** | Foreground-App Awareness | **Done** | `71fa3fd` |
| **Phase 9** | Phone Bridge (Self-Hosted LAN AirDrop-Style) | **Done** | `fed80e0` |
| **Phase 10** | Drag-to-Notch Action Zones (Extends Shelf) | **Done** | `eee969c`, `abce657` |
| **Phase 11** | Wallpaper Changer (Per-Monitor + Rim Palette + Vertical Wave Carousel) | **Done** | `077692d` .. `0312cab` |
| **Phase 12** | Antigravity Hook Approvals & Live Tool/Pet Reactions | **Done** | `215a305`, `76a142d` |
| **Phase 13** | Multi-Agent Switcher (Antigravity, Claude Code & Codex) | **Done** | `2d81c55` |
| **Phase 15** | Adaptive Weather Tab (Open-Meteo + Live Rosé Pine Weather Animations) | **Done** | `a922601` |
| **Phase 16** | Notch & Pill Size Presets (`Small` / `Medium` / `Large`) | **Done** | `a922601` |
| **Phase 17** | Settings UI Audit, Overflow & Bug-Fix Pass *(run before rebrand)* | **Done** | `b0ec6da` |
| **Phase 14** | OyeNotch v1.0 Rebrand & Oyen Default Coat *(run before v1.0 publish)* | **Done** | *(current)* |
| **Final** | Polish, Multi-Monitor Verification & Local Build | **Next** | — |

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

## Phase 5 — Developer Cockpit (`dev-cockpit` Module) (Done)

**Goal:** Give developers one compact launcher-only workspace panel combining active git status, localhost dev servers (with LAN QR sharing), lightweight build alerts, recent projects, and user-defined local Quick Actions.

**Design Summary:** Runs a non-blocking Rust `dev_cockpit` provider (`GetExtendedTcpTable` in-process, debounced `git status --porcelain=v2 --branch`, read-only Antigravity CLI workspace discovery, and sandboxed Quick Action runner) feeding a Rosé Pine panel (`<= MAX_HEIGHT = 560`). Introduces the **shared QR SVG utility** reused by Phase 9.

- [x] **Windows Port Detection (In-Process):** Enabled only the 2 approved `windows` crate features in `src-tauri/Cargo.toml` (`Win32_NetworkManagement_IpHelper`, `Win32_Networking_WinSock`) and called `GetExtendedTcpTable` (`AF_INET` + `AF_INET6`) in-process (`ports.rs`) to list listening dev ports + owning process + bind address (`127.0.0.1` vs `0.0.0.0`/LAN), click to open in browser, and two-step confirm-before-stop.
- [x] **Shared QR Share for Dev Servers:** Built zero-dependency ISO/IEC 18004 EC-M QR encoder (`src/core/qr.ts`, Versions 1–9 up to 180 UTF-8 bytes) + `<QrCode />` (`src/components/QrCode.tsx`) with decode-verification tests (`src/core/qr.test.ts`), plus inline QR Share button per port showing scannable LAN QR when exposed or an honest localhost-only hint (`127.0.0.1` / `::1`).
- [x] **Active & Recent Projects:** Read-only discovery from `~/.gemini/antigravity-cli/history.jsonl` and `trustedWorkspaces` (`projects.rs`) with manual Settings folder picker fallback (`dialog::pick_folder`).
- [x] **Git Status:** Non-blocking `git status --porcelain=v2 --branch` (`git.rs`, `CREATE_NO_WINDOW`, 4s timeout), polling every 4s while expanded and slowing to 25s while collapsed.
- [x] **Build Watcher & Alerts:** Lightweight build process watcher (`builds.rs`, 3s minimum duration, 10s dedup window) pushing completion peeks via `activities`, alongside existing `127.0.0.1:5199` HTTP API.
- [x] **Quick Actions (Inside Cockpit):** Local `settings.json`-only Quick Actions (`actions.rs`, looked up strictly by `id` from local Settings, `CREATE_NO_WINDOW`, 120s timeout, 16 KB output cap, confirm-before-run prompt, completion peek with exit code + duration, unreachable from `:5199` or network).
- [x] **Tests & CI:** 10 new Rust unit tests (`119/119` total) + QR decode-verification tests (`17/17` frontend tests total) + `bun run lint`, `bun run build`, `cargo clippy -- -D warnings`.

---

## Phase 6 — Desktop Pet (Done)

- [x] **Sprite Extraction & Rosé Pine Coat (Part A):** Copied all 24 `oneko` 256×128 sprite sheets into `src/assets/pet-skins/` (~210 KB total), generated our custom **Rosé Pine** default coat (`rosepine.png`: `#c4a7e7` Iris coat, `#ebbcba` Rose belly/paws, `#eb6f92` Love accents, `#9ccfd8` Foam sleeping `Zz`, `#f6c177` Gold alert sparks), preserved all upstream skin credits in `documentation/ABOUT.md`, and removed temporary `documentation/oneko/`.
- [x] **Design Approval Gate:** Static `<DesktopPet />` rendered in the idle notch (`data-pet-slot="idle"`, `pointer-events: none`) + 5-pose preview & 25-coat live picker in Settings → Appearance — approved by user.
- [x] **Lightweight `<DesktopPet />` State Machine (Part B):** Purpose-built stepped-frame state machine (`src/core/petState.ts` + unit tests `src/core/petState.test.ts`, zero `oneko` runtime or extra dependencies), paused automatically when fullscreen/hidden/swallowed/expanded/minimized.
- [x] **Idle Sleep, Reactions & Speech Bubbles:** Added zero-dependency `get_idle_ms` Rust command in `src-tauri/src/window.rs` (`GetLastInputInfo` + `GetTickCount` wraparound-safe + unit test). Wired awake idle (sit, groom, yawn), sleep after N idle minutes (`pet.sleepAfterMinutes`), music dance/bob, Antigravity working pose, notification/build alert bursts, unclipped `pointer-events: none` `<PetBubble />` with time-of-day pools + editable custom lines (`pet.bubbles`, `pet.customMessages`) in Settings → Appearance.
- [x] **HUD Reaction Hook (for Phase 7 Option C):** Exposed `petHudReaction` store + `triggerPetHudReaction("volume" | "mute" | "brightness")` so Phase 7's Option C HUD drives pet reactions cleanly and falls back to Option A when the pet is disabled.

---

## Phase 7 — Idle-Notch Micro-Gestures + Volume & Brightness HUD (Done)

**Goal:** Turn the collapsed notch into a zero-friction tactile controller (scroll for volume, middle-click play/pause, right-click quick menu) paired with a quirky, polished Rosé Pine Volume & Brightness HUD that works even over maximized windows.

**Design Summary:**
- **Micro-Gestures:** Handle `onWheel`, middle-click (`onAuxClick` / `button === 1`), and right-click (`onContextMenu`) on the collapsed shell (`resting` mode). Scrolling on the collapsed notch calls a short sliding hover-open suppression window (~700ms) in `useIslandHover` so scrolling never accidentally opens the full island, while leaving `useWheelTabs` (260ms throttle in `expanded` mode) and left-button drag (`e.button === 0` in `useIslandDrag`) untouched. Each gesture has an independent on/off toggle in Settings.
- **Volume & Brightness HUD (Approved: Option C — Liquid-Fill Bar + Phase 6 Pet Reaction):** Evolve the existing `activities` `Style::Level` compact alert pipeline (`priority: 100`, `~1.5s` resettable expiry) with a liquid-fill Rosé Pine HUD renderer (Iris `#c4a7e7` for volume, Gold `#f6c177` for brightness, Love `#eb6f92` for mute) paired with Phase 6 pet reactions, falling back cleanly to Option A (liquid-fill bar only) when the pet is disabled. Expands temporarily out of the `150×8` maximized sliver without stealing focus (`WS_EX_NOACTIVATE`) and hides automatically in fullscreen (`hideInFullscreen`). Volume reuses existing Core Audio `IAudioEndpointVolume` (`music/volume.rs` + `activities/volume.rs`). Brightness reads & subscribes to internal display `WmiMonitorBrightness` / `WmiMonitorBrightnessEvent` via approved `Win32_System_Wmi` feature (verified live on this laptop's `DISPLAY\CMN1618` panel); external DDC/CI monitors stay in the Backlog. Native Windows flyout is left untouched (Option 1; experimental suppression stays in Backlog only; notch scroll changes volume silently without triggering the native flyout).

- [x] **Collapsed Scroll → Volume:** Wired collapsed-state `onWheel` (`useIslandController.ts`, `src/core/gestures.ts`) to step system master volume via `music/volume.rs` (`step_system` + `IAudioEndpointVolume::SetMasterVolumeLevelScalar`), push immediate HUD update via `activities::volume::push_level`, and enforce a 700ms sliding hover-open suppression window in `useIslandHover.ts` so scrolling never triggers the 110ms hover-open.
- [x] **Collapsed Middle-Click → Play/Pause:** Wired `button === 1` (`onMouseDown` autoscroll prevent + `onAuxClick`) on the collapsed notch in `Island.tsx` to `providerAction("music", "toggle")` (SMTC) without expanding or dragging.
- [x] **Collapsed Right-Click → Settings (Approved: Alternative B):** Wired collapsed `onContextMenu` in `Island.tsx` to open `<QuickMenu />` (`src/components/island/QuickMenu.tsx`), a tiny 1-item Rosé Pine popover containing **ONLY "Open Settings"** with its own `data-hit` rect synced via `useHitRects`, `lockHover(true)` while open, and clean dismissal on `island://press-outside` / Esc / click.
- [x] **Volume + Brightness HUD (Option C):** Built `src/modules/activities/components/LevelHud.tsx` & `hudModel.ts` with edge-to-edge Rosé Pine liquid-fill wash (Iris volume / Gold brightness / Love mute) + Phase 6 pet reaction (`triggerPetHudReaction` + inline reacting `<DesktopPet />`) with clean fallback to Option A (bar-only) when `pet.enabled` is false, resettable `hud.durationMs` expiry, pop-out from the `150×8` maximized sliver, and strict `hideInFullscreen` compliance.
- [x] **Internal Brightness Watcher:** Added `src-tauri/src/providers/activities/brightness.rs` using approved `Win32_System_Wmi` (`ROOT\WMI`, `WmiMonitorBrightness` + `WmiMonitorBrightnessEvent`, polling fallback only if panel exists and event query fails, graceful no-op on desktops).
- [x] **Settings & Locales:** Added `gestures.*` and `hud.*` cards in `src/settings/pages/BehaviorPage.tsx` and localized `en`, `pt-BR`, and `zh-CN` (`system.brightness.title`, `gestures.*`, `hud.*`).
- [x] **Tests & CI:** Added frontend unit tests in `src/core/gestures.test.ts` (wheel volume clamping, 110ms hover-open suppression sliding window, Option C → Option A fallback) and Rust unit tests (`music::volume::tests`, `activities::brightness::tests`, `activities::tests`); full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:**
  - Scroll over collapsed notch (both normal idle and maximized `150×8` sliver) → confirm volume changes smoothly, liquid-fill HUD + pet reaction appear (and fall back cleanly to bar-only when pet is off), HUD auto-dismisses after ~1.5s, and **explicitly verify scrolling NEVER triggers the 110ms hover-open**.
  - Middle-click toggles music; right-click opens Settings (and if using the single-item menu popover, **explicitly verify its hit rects stay in sync with `useHitRects`** so clicking "Open Settings" never falls through or mis-triggers `press-outside`).
  - Hardware volume & brightness keys trigger the HUD (Iris / Gold / Love); fullscreen video keeps HUD hidden.

---

## Phase 8 — Foreground-App Awareness (Done)

**Goal:** Extend Phase 1's maximized-window detection with a lightweight, privacy-safe foreground process watcher that adapts the idle notch / default panel to what you're doing (coding, media, or quiet focus).

**Design Summary:** Extends the existing `fg_changed` check in `src-tauri/src/window.rs` (zero duplicate polling loops) using `providers/process.rs` (`window_pid` → `exe_path` → `exe_stem`) to emit `island://foreground` (`{ process }`) debounced by ~200ms. Maps process stems to editable contexts (`dev`, `media`, `quiet`, `default`) in Settings: `dev` surfaces Phase 5's active git branch + dirty count, `media` surfaces compact playback controls, and `quiet` (lectures, video players, presentations, fullscreen) stays silent. **Maximized-window resolution (Approved: Option 2):** keep the `150×8` sliver plain `#000` by default, preselect the matching tab (`dev-cockpit` / `music`) on click-open, show the full mini-view when unmaximized, and include an opt-in per-context toggle to keep the `28px` mini-view pill visible over maximized apps (default OFF).

- [x] **Snug Completion Peeks & Wider Idle Notch:** Widened resting idle notch to `208×28` (`dynamic`) / `208×36` (`windows`, bare `180×34`) for roaming pet + context mini-view room; added optional `peek` / `peekSize` on `ModuleView` so `ai-agents` and `activities` completion alerts peek snugly (`400×74–98`) instead of opening oversized empty boxes, and tightened `ai-agents` expanded height.
- [x] **Foreground Watcher (Extended `window.rs`):** Reused `fg_changed` in `spawn_hit_test` with a 200ms `ForegroundTracker` debounce (ignoring our own windows), resolving lowercase executable stem only via `providers/process.rs` (zero `GetWindowTextW` calls), emitting `island://foreground`, and registering `get_foreground_process` in `lib.rs`.
- [x] **Context Mapping & Editable Rules:** Built `src/core/foregroundContext.ts` & `src/core/useForegroundContext.ts` with default rules (`dev`, `media`, `quiet`) editable in `BehaviorPage.tsx` and localized across `en`, `pt-BR`, and `zh-CN`.
- [x] **Idle Mini-View & Maximized Behavior (Option 2):** Added `dev` (git branch + dirty count) and `media` (compact track + playback dot) mini-views in `IdleClock.tsx`, suppressed pet bubbles in `quiet`, preselected `dev-cockpit` / `music` on click-open in `useIslandController.ts`, kept maximized `150×8` plain `#000` by default, and added opt-in per-context `context.keepPillWhenMaximized` toggles (default OFF).
- [x] **Tests & CI:** Added `src/core/foregroundContext.test.ts` + Rust `window::tests::foreground_tracker_debounces_rapid_switches` + updated `geometry.test.ts`; full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:** Switch between Windows Terminal / VS Code (`dev`), Spotify (`media`), and PowerPoint / fullscreen video (`quiet`), verifying expected mini-view/default tab behavior and confirming maximized sliver behaves per chosen option.

---

## Phase 9 — Phone Bridge (Self-Hosted LAN AirDrop-Style) (Done)

**Goal:** Let you pair your phone over local Wi-Fi with one QR scan and send links, text, and files bidirectionally (Phone → PC into Shelf/Clipboard with peek; PC → Phone via a clean mobile web page), with strong LAN-only security guardrails.

**Design Summary:** Runs a **separate, opt-in `tiny_http` listener** (disabled by default; existing `127.0.0.1:5199` API remains strictly loopback-only) bound to `0.0.0.0:<port>` only while active, with an auto-stop inactivity timer and a persistent `"Bridge ON"` badge + one-click kill switch in the island. Reuses Phase 5's shared QR component for pairing and serves a mobile-friendly HTML/JS page directly from Rust (using a `<textarea>` form for Phone → PC text because mobile browsers gate `navigator.clipboard` behind HTTPS).

- [x] **Opt-In LAN Listener (`tiny_http`):** Built `src-tauri/src/providers/bridge/` (`auth.rs`, `files.rs`, `http.rs`, `ui.html`, `mod.rs`), disabled by default, manual Start/Stop toggle + auto-stop after configurable idle duration (`5–60` min, default `15` min).
- [x] **Pairing & Auth Flow (QR + PIN Only):** Generates a cryptographically random 6-digit PIN (`getrandom`, rejection-sampled) and QR URL (`http://<lan-ip>:<port>/?pair`) rendered with Phase 5's zero-dep `<QrCode />`. **No manual-IP entry path is advertised in the UI.** Valid PIN issues a 256-bit `HttpOnly; SameSite=Strict` session cookie; direct URL access still passes `remote_addr`, `Host`, and `Origin` checks and requires PIN auth.
- [x] **Mandatory Security Checklist:**
  - [x] Reject non-private source IPs (`is_allowed_remote_ip`: RFC 1918 + loopback only).
  - [x] Validate `Host` header against local IP/port and reject cross-origin `Origin` / cross-site `Sec-Fetch-Site` headers (zero wildcard CORS).
  - [x] Rate-limit PIN attempts (5 failures → 5-minute lockout + island warning peek).
  - [x] Enforce per-file size limit (`bridge.maxFileMb`, default 50 MB), per-session upload count cap (`50`), and 64 KB constant-RAM streaming writes to `.part` files (immediate abort + cleanup on overflow).
  - [x] Sanitize filenames strictly (`sanitize_filename`: strips path separators, `..`, control chars, Windows forbidden chars & reserved device names `CON`/`NUL`/`PRN`/`COM1`–`COM9`/`LPT1`–`LPT9`, deduplicates collisions).
  - [x] Save uploads into dedicated folder (`Downloads\MyIsland Bridge\` by default) and **NEVER** auto-open or auto-execute them.
  - [x] Serve PC → Phone downloads by opaque ID with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
  - [x] Persistent `"Bridge ON"` ambient indicator + top status bar + one-click kill switch in `phone-bridge`.
  - [x] Strictly isolated from command execution and Phase 5 Quick Actions (zero command routes).
- [x] **Incoming & Outgoing UX:**
  - Phone → PC files save to `downloadDir`, stage onto Shelf (`shelf::stage_paths`), and fire a snug peek via `activities`.
  - Phone → PC links/text push into Clipboard history (`clipboard::push_text`), fire a snug peek, and offer explicit one-click Copy / Open Link (`http://`/`https://` only).
  - PC → Phone lets the user share files (native picker) or current clipboard text, downloadable/copyable from the paired mobile web UI (`ui.html`).
- [x] **Tests, Security Self-Review & CI:** Verified all 4 security review vectors (DNS rebinding, cross-origin POST, oversized streamed uploads, path traversal / reserved Windows names) with Rust unit tests (`auth::tests`, `files::tests`, `bridge::tests`); full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:** Enable Bridge, allow Windows Firewall on Private networks, scan QR from phone on same Wi-Fi, enter PIN, send text + link + image from phone (verify Shelf/Clipboard + peek, verify file NOT auto-opened), push a PC file and download on phone, verify wrong PIN locks out after 5 tries, verify auto-stop & kill switch immediately close the socket.

---

## Phase 10 — Drag-to-Notch Action Zones (Extends Shelf) (Done)

**Goal:** Upgrade external file drags toward the notch so the island expands into file-type-aware action drop zones alongside the existing Shelf, without breaking any existing Shelf behavior.

**Design Summary:** Extends the existing Win32 OLE `IDropTarget` (`src-tauri/src/file_drop.rs`) and `useIslandFileDrop.ts` so `DragEnter` sends file metadata (paths + `hasDir` + initial CSS `(x, y)`), `DragOver` emits throttled window-local CSS `(x, y)` coordinates to highlight the hovered zone, and `Drop` emits `(paths, x, y)` to dispatch the targeted action. Dropping on the Shelf zone (or outside specific action tiles) behaves 100% identically to today (staging by reference, OLE drag-out, double-click open). Originals are **never** deleted or modified; outputs are written beside the source with non-clashing names (`photo (1).webp`, `archive (1).zip`).

- [x] **Coordinate-Aware OLE Drop Target (`file_drop.rs` & `window.rs`):** Extended `DropEvent` with `Enter { paths, hasDir, x, y }`, throttled `Hover { x, y }` (32ms / 2px), and `Drop { paths, x, y }` mapped to window-local CSS pixels; hardened `set_file_drag` + added `window::end_file_drag` called immediately on `DragLeave` and `Drop` so `WS_EX_NOACTIVATE` and click-through are always cleanly restored on cancel.
- [x] **Action Zones UI (`DropZones.tsx`, `dropModel.ts`, `ShelfPanel.tsx`, `ShelfSettings.tsx`):** Dynamic Rosé Pine drop-zone grid (`244px` tall, well within `MAX_HEIGHT = 560`) with live cursor hover highlighting:
  - **Keep on Shelf** (always first & safe fallback).
  - **Convert → WebP / PNG / JPG** (frontend WebView2 `<canvas>` `createImageBitmap` + `toBlob` in `imageConvert.ts` with Rust writing non-clashing sibling files; zero new crates, never promoted `image`).
  - **Create Zip** (existing `zip = "9"` `deflate` in `shelf.rs`, handles nested folders & skips symlinks with zero traversal).
  - **Copy Path** (writes newline-separated paths to clipboard + snug peek).
  - **Open With…** (Windows `"openas"` via existing `Win32_UI_Shell` `ShellExecuteW` for single regular files).
  - **Send to Phone** (shown only when Phase 9 Phone Bridge is actively running; pushes files straight to PC → Phone list).
- [x] **Tests & CI:** Added frontend unit tests (`src/modules/shelf/dropModel.test.ts`) and Rust unit tests (`shelf::tests::generates_non_clashing_output_paths`, `validates_convert_format_allowlist`, `zips_files_and_nested_folders_without_path_traversal`, plus `file_drop::tests::own_drag_is_not_taken_as_incoming`); full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:**
  - Drag an image over the notch → zones appear & highlight accurately under cursor → test Convert to WebP/PNG (verify original untouched, new file next to it); drag multiple files → Zip; drag a file → Shelf zone (verify identical staging, OLE drag-out, double-click open).
  - **Explicit Drag-Cancel Focus & Click-Through Verification:** Drag a file in from Explorer until the notch expands into drop zones, then drag back outside the window and release to cancel — confirm `WS_EX_NOACTIVATE` is cleanly restored, the island does not steal focus, and click-through never stays stuck off.

---

## Phase 11 — Wallpaper Changer (Per-Monitor + Rim Palette) (Done)

**Goal:** Browse a local wallpaper folder as a thumbnail grid inside a scrollable panel, click to apply per-monitor Windows wallpapers, and optionally extract a contrast-safe palette from the chosen image to drive **only** the animated outline gradient (keeping the island Rosé Pine and leaving Windows accent/dark mode untouched).

**Design Summary:** Rust scans a configured local folder for image files and sets wallpapers via the already-available Win32 `IDesktopWallpaper` COM interface (`Win32_UI_Shell`, supports per-monitor targeting) with `SystemParametersInfoW(SPI_SETDESKWALLPAPER)` fallback. Frontend renders a `[data-scroll]` thumbnail grid (`<= MAX_HEIGHT = 560`) and extracts 2–3 vibrant stops via `<canvas>` downsampling + HSL contrast/luminance clamping to feed the animated `Rim` gradient when the user enables wallpaper-synced rim colors.

- [x] **Wallpaper Provider (Rust):** Built `src-tauri/src/providers/wallpaper.rs` (registered in `providers/mod.rs`, zero new crates/features) scanning user-selected local folder (`wallpaper.folder`, safe `.jpg`/`.jpeg`/`.png`/`.webp`/`.bmp` allowlist, symlink & path-traversal rejection), generating on-demand cached thumbnails via `IShellItemImageFactory` + `png` (with safe raw fallback), enumerating active displays via `IDesktopWallpaper` paired with EDID friendly names (`display::friendly_monitor_names`), and applying wallpapers per-monitor or across all monitors with `SystemParametersInfoW` fallback.
- [x] **Vertical Wave Carousel Module:** Built launcher-only `src/modules/wallpaper/` (`index.tsx`, `types.ts`, `settings.ts`, `thumbs.ts`, `carouselModel.ts`, `components/WallpaperPanel.tsx`, `components/WallpaperSettings.tsx`) + browser mock (`src/dev/mock/wallpaper.ts`) with folder picker, multi-monitor selector, MicroSwap/Carousel-inspired 3D vertical wave carousel inside `[data-scroll]` (`expandedSize.height <= 426`, well under `MAX_HEIGHT = 560`), thumbnail-only cards, and wheel / `↑↓` / `1–9` / `Enter` scrubbing.
- [x] **Contrast-Safe Rim Palette Extraction (Frontend `<canvas>`):** Built `src/core/palette.ts` extracting 2–3 well-separated vibrant stops via `<canvas>` downsampling with strict HSL bounds (lightness `48%–82%`, saturation `36%–86%`) and wired `resolveWallpaperRim` into `src/core/appearance.ts` and `AppearancePage.tsx` so `wallpaper.syncRim` drives **ONLY** the animated rim gradient while island tokens remain Rosé Pine and Windows theme/accent stay untouched.
- [x] **Settings & Locales:** Implemented `wallpaper.folder`, `wallpaper.syncRim`, `wallpaper.extractedColors`, and `wallpaper.targetMonitor` across `en`, `pt-BR`, and `zh-CN`.
- [x] **Tests & CI:** Added `src/core/palette.test.ts` (pure black/white/muddy clamping, multi-hue extraction, monochromatic trio, rim sync resolver) and Rust unit tests (`providers::wallpaper::tests`); full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:** Pick a local folder of wallpapers, verify smooth scrolling thumbnails, click a wallpaper to apply on target monitor, toggle `Sync outline to wallpaper` and verify ONLY the animated rim updates while the island remains Rosé Pine and Windows theme/accent stays unchanged.

---

## Phase 12 — Antigravity Hook Approvals & Live Tool/Pet Reactions (Done)

**Goal:** Replicate the best of Coucou (`Louis-CFM/coucou`) and TwoCode (`twocode.nl`) natively for Antigravity (`agy`) — allowing real-time tool/turn telemetry, interactive **Allow / Deny** tool approval cards right inside the notch (and optionally on Phone Bridge), and contextual Desktop Pet reactions while Antigravity reads, edits, runs commands, or waits for approval.

**Design Summary:** Uses Antigravity's native lifecycle hooks (`~/.gemini/config/hooks.json`: `SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) with a fail-safe `curl.exe` command pointing at our local loopback API (`127.0.0.1:5199/agy/hook`, handled off-thread so long-poll approvals never block `/notify` or `/status`). Installing/uninstalling hooks is strictly **opt-in** with one-time backup (`hooks.json.myisland.bak`) and clean merge/removal preserving all other hooks; if MyIsland is closed or times out (45s server / 50s curl / 55s hook), the hook immediately returns `{ "decision": "ask" }` so `agy` falls back to its normal terminal prompt and never hangs.

- [x] **Opt-In Loopback Hook Endpoint & Broker (`src-tauri/src/providers/agy_hooks.rs`, `activities/api.rs`, `antigravity.rs`):** Added `POST 127.0.0.1:5199/agy/hook` (spawned per request so long-polling never blocks the API loop), `HookBroker` with immediate Hub republish callback, configurable approval gate (`commands` / `writes_and_commands` / `all` / `telemetry_only`), safe non-executing `testApproval` trigger, and fail-safe 45s timeout fallback to `"ask"`.
- [x] **Notch Approval Card, Live Tool Pill & Phone Bridge Mirror (`ApprovalCard.tsx`, `AgentCompact.tsx`, `AgentsPanel.tsx`, `ai-agents/index.tsx`, `usePeek.ts`, `bridge/{http.rs,ui.html}`):** Added `peekSticky` on `ModuleView` so snug `440×126` Rosé Pine Allow / Deny / CLI approval cards stay visible until answered (or mirrored to authenticated Phone Bridge sessions when `agents.hooks.mirrorToPhone` is enabled), plus live tool compact labels.
- [x] **Desktop Pet Agent Reactions (TwoCode Style — `petState.ts`):** Added `classifyAgentToolMood` mapping live Antigravity tool categories to `curious` (reading/searching), `typing` (editing/writing), `working` (commands), and `alert` (pending approval, taking priority over music/sleep).
- [x] **Opt-In Hook Installer (`AntigravitySettings.tsx`):** Explicit **Install hooks** / **Uninstall hooks** buttons, JSON preview drawer, backup status chip, **Test card** button, approval scope `<Segmented />`, and Phone Bridge mirror toggle (default OFF; never silently edits `~/.gemini`).
- [x] **Tests & CI:** Added 5 Rust unit tests (`providers::agy_hooks::tests`) and TwoCode pet reaction tests (`src/core/petState.test.ts`); full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:**
  - Open Settings → AI Agents → click **Test card** to verify the snug Rosé Pine Allow / Reject card peeks cleanly from the notch (and reveals the full command preview when opened, mirroring to Phone Bridge if enabled) and drives the cat's `alert` reaction.
  - Optionally click **Preview JSON** → **Install hooks**, run a command in `agy` CLI, and confirm real-time pet reactions (`curious` / `typing` / `working` / `alert`) + instant notch Allow / Reject resolution.
  - Close MyIsland while hooks are installed and confirm `agy` falls back cleanly to its terminal prompt with zero hang, then test **Uninstall hooks** cleanly removes only the `"myisland"` entry.

---

## Phase 13 — Multi-Agent Switcher: Antigravity, Claude Code & Codex (App + CLI) (Done)

**Goal:** Support all three coding-agent ecosystems — **Antigravity (App & CLI)**, **Claude Code (App & CLI)**, and **Codex (App & CLI)** — while keeping the exact clean single-provider Rosé Pine UI and single AI Agents tab bar slot.

**Design Summary:** Only **one active provider** is tracked at a time (chosen in **Settings → AI Agents**, default `"antigravity"`), with unselected providers sleeping on a shared `Condvar` (`agy_hooks::wait_until_active`) for 0% background CPU/RAM. Restored and modernized Claude Code (`src-tauri/src/providers/claude_code.rs`) and Codex (`src-tauri/src/providers/codex.rs`) with stale-timestamp quota persistence (`claude-quota.json`, `codex-quota.json`) and extended Antigravity (`antigravity.rs`) across CLI, App, and IDE folders (`~/.gemini/antigravity-{cli,,ide}`). Kept hooks strictly opt-in (adding `POST /claude/hook` + opt-in `~/.claude/settings.json` installer with backup/uninstall) and kept the exact single-slot Rosé Pine UI.

- [x] **Active Provider & Surface Selector (`agents.activeProvider`, `agents.surface`):** Added `AgentsSettings.tsx`, `useActiveAgent.ts`, and `settings.rs` config-change broadcast so switching between `antigravity` | `claude` | `codex` (and `auto` | `cli` | `app` surface filter) immediately wakes only the selected backend provider and keeps unselected providers asleep.
- [x] **Antigravity (CLI + App/IDE):** Extended `providers/antigravity.rs` to scan `~/.gemini/antigravity-cli/`, `~/.gemini/antigravity/`, and `~/.gemini/antigravity-ide/` (filtered by `agents.surface`) and detect both `agy` and `antigravity` processes while sharing `agy usage --json` + cached fallback.
- [x] **Claude Code (CLI + App/IDE):** Built `providers/claude_code.rs` + `ClaudeSettings.tsx` watching `~/.claude/projects/**/*.jsonl`, OAuth quota via `~/.claude/.credentials.json` with `claude-quota.json` stale persistence, and strictly opt-in `~/.claude/settings.json` hooks (`POST /claude/hook` sharing Phase 12's Allow/Reject notch card, Phone Bridge mirror, and TwoCode pet reactions).
- [x] **Codex (CLI + App/IDE):** Built strictly read-only `providers/codex.rs` + `CodexSettings.tsx` + `CodexIcon.tsx` scanning `$CODEX_HOME/sessions/**/rollout-*.jsonl` with surface filtering, subagent exclusion, `codex-quota.json` stale persistence, `codex://` launcher, and TwoCode pet tool reactions.
- [x] **Single-Slot UI & Desktop Pet Integration:** Preserved the single AI Agents tab bar slot (`ai-agents/index.tsx`), `AgentCard`, `AgentsPanel`, snug completion & approval peeks, and updated `src/core/petState.ts` to follow whichever provider is active.
- [x] **Tests & CI:** Added Rust unit tests across `claude_code::tests`, `codex::tests`, and `agy_hooks::tests::installs_and_uninstalls_claude_hooks_preserving_existing_settings`; full CI passed.
- [x] **Rust Restart Needed:** Yes.
- [ ] **Desktop Verification:** Switch **Active AI Agent** in Settings → Modules → AI Agents between **Antigravity**, **Claude Code**, and **Codex** (and toggle **Tracked surface** between `App + CLI`, `CLI only`, and `App / IDE`), confirming the single AI Agents tab bar slot updates immediately with matching Rosé Pine accent/icon, quota/sessions/tokens, and optional Claude hook Test card.

---

## Phase 17 — Settings UI Audit, Overflow & Bug-Fix Pass (Done)

**Goal:** Systematically audit every page and module settings card in the Settings window (`General`, `Appearance`, `Behavior`, `Modules` + every module subpage, `Shortcuts`, `Plugins`, `About`) to eliminate horizontal/vertical overflows, clipped buttons, awkward wrapping, contrast issues, broken focus/inputs, or stale copy before the v1.0 OyeNotch rebrand.

- [x] **Core Settings Primitives (`button.tsx`, `form.tsx`, `card.tsx`, `text.tsx`, `Toggle.tsx`):** Fixed primary/danger `<Button>` icon+label flex alignment (`inline-flex items-center gap-1.75 whitespace-nowrap`), changed `<Segmented />` from full-width `flex` to `inline-flex flex-wrap` so stacked controls never stretch an empty gray bar, added `[data-block]+[data-block]` / `[data-row]+[data-block]` hairline dividers and `overflow-x-clip` on `<Card>` + `min-w-0` on `<Block>`, added `wrapperClassName` on `<Select>`, and aligned `<Chip ok>` tint to Rosé Pine Foam (`bg-ok/14`).
- [x] **Page & Module Settings Fixes:** Fixed `DevCockpitSettings` Quick Action Shell+Icon select overflow (`305px` inside a `266px` column → clean full-width 3-control row + danger `IconButton`), fixed `AppearancePage` pet sleep `NumberField` draft/commit editing + `min-w-0` coat cards + `shrink-0` Turn off button, replaced raw `<button>`/`<select>` in `WallpaperSettings` & `PhoneBridgeSettings` with shared `<Button>`/`<Select>` + Enter-to-commit on numeric fields, fixed `ShortcutRow` recording highlight from stale `#d97757` to Rosé Pine Iris (`--accent`), fixed `TitleBar` duplicate hover class to Rosé Pine Love (`hover:bg-danger`), added `truncate` on `ModulesPage` titles, `overflow-x-hidden` on `SettingsApp` `<main>`, and `flex-wrap` on `PluginsPage` header.
- [x] **Maximized-Window Live Compact Pill Suppression:** Updated `geometry.ts`, `content.tsx`, `Island.tsx`, and `geometry.test.ts` so live compact pills (Music playing, AI Agents working, secondary/ambient bubbles) stay minimized to the plain `#000` `150×8` sliver whenever a maximized window is open (unless opted into `keepPillWhenMaximized`), while explicit peeks (HUD, approvals, notifications) and click-to-expand stay unaffected.
- [x] **Rust Restart Needed:** No (frontend-only).
- [ ] **Desktop Verification:** Verify live music / AI agent pills hide cleanly over maximized windows and reappear on unmaximized screens, and click through Settings → Appearance, Behavior, Modules (AI Agents, Dev Cockpit, Phone Bridge, Wallpaper, Weather), Shortcuts, and Plugins to confirm zero clipped controls or overflows.

---

## Phase 14 — OyeNotch v1.0 Rebrand & Oyen Default Coat (Done)

**Goal:** Rebrand the finished app to **OyeNotch** (`oyen` + `notch`) with a custom orange tabby **Oyen** cat as the default desktop pet, right before packaging and publishing **v1.0** once Phase 17 is complete.

- [x] **Oyen Default Coat (`oyen.png`):** Created a crisp, high-contrast warm orange tabby coat (`src/assets/pet-skins/oyen.png`: `#ff9f45` orange coat, `#c95c16` tabby stripes, `#ffe5bd` cream belly/paws, `#eb6f92` Love nose, `#9ccfd8` Foam `Zz`, `#f6c177` Gold sparks) and set `DEFAULT_PET_SKIN = "oyen"` in `petConfig.ts` (keeping `rosepine` right beside it as #2) with Settings Migration v3.
- [x] **OyeNotch Branding & Icons (App, Tray & Settings Window):** Designed custom minimalist peeking-Oyen vector logo (`src-tauri/app-icon.svg` + `<AppLogo />` in `src/components/icons.tsx` with organic curved ears, sparkling eyes, whiskers, little nose, 3-toe paws, and S-curved tail), regenerated all Tauri/Windows/tray/Settings/MSIX/sparse-package icons (`src-tauri/icons/*`), bumped version to `1.0.0`, and renamed every window title, Settings TitleBar/About/Win32 icon, tray tooltip, Phone Bridge web UI & default folder (`OyeNotch Bridge`), hooks copy, manifests, and all 3 locales (`en`/`pt-BR`/`zh-CN`) while preserving GPL-3.0-or-later license and full upstream credits (`HeyyCzer/windows-island` + `oneko` artists).
- [x] **Safe App-Data Migration:** Updated `tauri.conf.json` identifier to `com.oyenotch.app` and added one-time non-destructive `settings::migrate_legacy_app_data` on startup (unit-tested) to carry over `settings.json`, `shelf.json`, and cached quota/weather files from legacy `com.heyyczer.dynamicisland`.
- [x] **Rust Restart Needed:** Yes (new crate/identifier/icons/tray/migration).
- [ ] **Desktop Verification:** Restart `bun run app:dev` (or run `bun run app:build:local`), confirm the peeking-Oyen icon on the taskbar, system tray, and Settings window titlebar + About page (`OyeNotch v1.0.0`), confirm **Oyen** orange tabby cat is active on the notch, and confirm all personal settings & shortcuts migrated intact.

---

## Phase 15 — Adaptive Weather Tab (Open-Meteo + Live Rosé Pine Animations) (Done)

**Goal:** Add a launcher-only Rosé Pine `weather` module showing local temperature, condition, hourly/daily outlook, and subtle live ambient weather animations matching current conditions — with zero new dependencies and privacy-first manual city/coordinate selection.

**Design Summary:** Rust fetches free, keyless **Open-Meteo** JSON over the existing `ureq = "3"` crate on a calm 20-minute cadence with local disk caching (`weather-cache.json`, so startup/offline renders immediately with a timestamp) and manual city search (`weather.location`, no forced GPS or IP geolocation). Frontend renders Rosé Pine ambient CSS/SVG effects inside the expanded weather panel that pause automatically whenever the panel is closed or hidden (`prefers-reduced-motion` respected).

- [x] **Weather Provider (Rust — `src-tauri/src/providers/weather.rs`):** Queried Open-Meteo geocoding (on user search only) and forecast APIs via existing `ureq = "3"` + `url::Url::parse_with_params`, persisted last reading to `weather-cache.json` with timestamp, mapped WMO weather codes + day/night flag into semantic scenes (`clear-day`, `clear-night`, `partly-cloudy`, `cloudy`, `fog`, `rain`, `snow`, `storm`), and wired `searchCity`, `setLocation`, and `refresh` actions (`weather.location`, `weather.unit`, `weather.animations`).
- [x] **Live Rosé Pine Ambient Scene (`src/modules/weather/`):** Built `WeatherScene.tsx`, `WeatherPanel.tsx`, `WeatherSettings.tsx`, `sceneModel.ts`, `sceneModel.test.ts`, and GPU-light CSS animations in `src/styles.css` (slanted Foam `#9ccfd8` rain streaks, gentle snowflakes, warm Gold `#f6c177` sun glow, muted storm lightning flashes, drifting clouds/mist, and Iris `#c4a7e7` twinkling stars, all respecting `prefers-reduced-motion`).
- [x] **Browser Mock, Locales & Tests:** Added `src/dev/mock/weather.ts`, full `en`/`pt-BR`/`zh-CN` strings, Rust `weather::tests` unit tests, and frontend `sceneModel.test.ts`.
- [x] **Dependencies:** None (reused existing `ureq = "3"` and `serde_json`).
- [x] **Rust Restart Needed:** Yes.
- [x] **Desktop Verification:** Open Launcher → **Weather**, search & pick a city (e.g., Kuala Lumpur), confirm live temperature, 6-hour strip, 4-day range bars, Rosé Pine ambient weather animation, and `°C`/`°F` + animations toggles in Settings → Modules → Weather. *(Fixed `WS_EX_NOACTIVATE` keyboard focus in `WeatherPanel.tsx` via `focus_island` / `restore_focus` + `keepOpen`.)*

---

## Phase 16 — Notch & Pill Size Presets (`Small` / `Medium` / `Large`) (Done)

**Goal:** Let users adjust the resting notch and pill dimensions in Settings → Appearance using 3 clean presets (**Small**, **Medium**, **Large**) with the current `208×28` / `208×36` sizing preserved as **Medium**.

**Design Summary:** Pure frontend geometry update (`src/components/island/geometry.ts`, `src/core/appearance.ts`, `src/core/settings.ts`, `AppearancePage.tsx`) adding a 3-way `<Segmented />` control (`appearance.size`: `"small"` | `"medium"` | `"large"`, default `"medium"`). Scales resting idle shapes, compact pill height/width, `petRoamRangePx`, pet sprite size, and idle clock typography proportionally while leaving expanded module panels (`MAX_HEIGHT = 560`) and the maximized `150×8` sliver untouched.

- [x] **Size Preset Geometry (`geometry.ts` & `geometry.test.ts`):** Defined `Small` (`168×24` dynamic / `168×32` windows, bare `144×30`), `Medium` (current `208×28` dynamic / `208×36` windows, bare `180×34`), and `Large` (`248×34` dynamic / `248×40` windows, bare `216×38`) with proportional corner radii, ear sizes, and `petRoamRangePx`, keeping `DYNAMIC_MINIMIZED_IDLE` (`150×8`) and expanded/peek panels unchanged.
- [x] **Proportional Pet & Idle Clock Scaling (`IdleClock.tsx`, `content.tsx`, `Island.tsx`):** Scaled resting pet sprite (`20px` / `24px` / `28px`) and idle clock font (`13px` / `15px` / `17px`) cleanly via `sizeMetrics(size, windows)`.
- [x] **Appearance Settings & Locales (`AppearancePage.tsx`, `en`/`pt-BR`/`zh-CN`):** Added 3-way **Notch & pill size** segmented control (`Small` / `Medium` / `Large`) and expanded unit tests covering all 3 presets across both `dynamic` and `windows` styles.
- [x] **Dependencies:** None (frontend-only).
- [x] **Desktop Verification:** In Settings → Appearance, switch **Notch & pill size** between `Small`, `Medium`, and `Large` across both Notch and Windows Island styles; confirm proportional pet & clock scaling while expanded panels and the `150×8` maximized sliver stay unchanged.

---

## Final — Verification, Polish & Local Packaging (Pending)

- [ ] Verify multi-monitor placement, DPI scaling, maximized/fullscreen behavior, click-through hit rects, drag-and-drop, and frosted glass across all modules.
- [ ] Confirm all CI checks pass (`bun run lint`, `bun run build`, `bun test src`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] Build local installer (`bun run app:build:local`) when ready for daily use.
- [ ] **Reminder — Post-Build Performance & RAM Test:** Immediately after compiling the new release build (`bun run app:build:local` / `tauri build`), benchmark idle vs expanded RAM (`WorkingSet` / `PrivateWorkingSet` / GPU Commit across `oyenotch.exe` + its `msedgewebview2.exe` tree), CPU%, and startup time against the `bun run app:dev` baseline (`595 MB WS` / `203.7 MB Private WS` / `304.2 MB GPU Commit`).

---

## Completed After v1.0 (Done)

- [x] **Core App vs. Plugin Architecture Split (`1999a7f` + follow-up):** Established the three-tier split (`[Core]`, `[Free Official Plugin]`, `[Future Pro Pack]`), migrated `ask`, `github`, `hydration`, and `weather` out of core into `somewherefm/oyenotch-plugins`, added the Windhawk Explore-style Plugin Store + `.zip` installer + Rosé Pine theme sync, exposed sanitized `provider:agents` host access alongside `provider:music` / `provider:monitor`, and tagged all remaining backlog items with their target tier *(while keeping `provider:downloads` and `fs:convert` scoped directly to the Downloads and Offline File Converter features when built)*.
- [x] **Review & Refine UI Across All Modules (`acfa0de`):** Completed the full UI/UX audit and remediation across all core modules and Settings (`focus-visible`, ARIA/Dialog focus trap, frosted-glass contrast at 25%/50%/75%, legacy color cleanup, overflow/clipping fixes, error/loading states, and i18n parity).
- [x] **Per-Session AI Context Watcher & Antigravity Quota Fix (`d774e9c`):** Added per-session context window tracking (`input + cache_read` / compaction detection / pinned session / high-context ≥85% warning peek & Oyen reaction) across Antigravity, Claude Code, and Codex, plus fixed stale Antigravity quota polling caused by `.old` auto-updater paths.
- [x] **Full-Notch Theme Presets (25 Dark Themes):** Added 25 contrast-verified dark notch themes (`Rosé Pine`, `Rosé Pine Moon`, `Obsidian`, `Kanagawa`, `Everforest Dark`, `Solarized Dark`, plus the top 20 VS Code dark themes), a searchable/categorized mini-notch Theme Picker in Settings → Appearance, optional rim synchronization, live frosted-glass tinting (`25%/50%/75%`), and live plugin SDK theme syncing.

---

## Backlog (Unscheduled)

Tiers: **`[Core]`** = needs native Win32/OS APIs, overlays, or deep host hooks · **`[Free Official Plugin]`** = sandboxed SDK plugin in `somewherefm/oyenotch-plugins` · **`[Future Pro Pack]`** = heavy/high-craft pack (all free for now).

- **`[Core]` Post-Build Performance & RAM Benchmark (Run After Compiling Next Build):** Measure the compiled release executable (`oyenotch.exe` + its `com.oyenotch.app\EBWebView` `msedgewebview2.exe` tree) at idle, expanded, and under frosted glass (`25%/50%/75%`) — comparing Working Set, Private Working Set, GPU Commit, CPU%, and cold-start timing against the debug/Vite-dev baseline (`595 MB WS` / `203.7 MB Private WS`), and evaluate low-memory idle triggers (`memory.rs`), idle `requestAnimationFrame` pausing (`useGlass.ts` / `useHitRects.ts`), and window surface sizing if still heavy.

- **`[Core]` Privacy Watcher Color Dots (Camera & Mic):** Read-only Windows `CapabilityAccessManager\ConsentStore\{microphone,webcam}` watcher (`LastUsedTimeStop == 0`) displaying live color-coded privacy dots directly on the notch (green dot when camera is active, amber/orange dot when microphone is active) with active-app hover tooltip. Zero new crates (Win32 Registry API).
- **`[Core]` External Monitor DDC/CI Brightness (Low Priority):** Optional opt-in polling/control for external displays via `Win32_Devices_Display` (`dxva2` `GetMonitorBrightness` / `SetMonitorBrightness`), deferred from Phase 7 v1 because DDC/CI is slow over I2C, adapter-dependent, and has no push change events.
- **`[Core]` Native Windows Flyout Suppression Toggle (Recorded Idea Only):** Optional experimental toggle to suppress the native Windows volume/brightness flyout. Not scheduled because Windows 10/11 has no supported public API and HWND/XAML-Island hiding hacks risk breaking across OS updates; Phase 7 leaves the native flyout untouched.
- **`[Core]` Multi-Pet Species (Dogs, Penguins, etc.) (Backlog / Future Updates):** Extend `petConfig.ts` with a species descriptor (`species`, `gridCols`, `gridRows`, per-species horizontal `poses` map, and coats) so **Dogs**, **Penguins**, and other 32×32 pixel-art companions plug cleanly into the existing Phase 6 state machine (`petState.ts` & `DesktopPet.tsx`) with proper CC0/MIT/custom-art credits in `ABOUT.md`.
- **`[Core + Free Official Plugin]` Downloads — Tier 1 (Live Browser Downloads Watcher Pill):** Zero-extension `%USERPROFILE%\Downloads` watcher (`ReadDirectoryChangesW` + `provider:downloads` host permission) tracking active `.crdownload`/`.part`/`.tmp` growth into a live speed/size notch pill, with completion peeks offering Open, Show in Folder, Drag to Shelf, and Send to Phone.
- **`[Core / Free Official Plugin]` Downloads — Tier 2 (Built-in Turbo Link Downloader):** Compact paste/drop HTTP(S) direct-URL downloader using OyeNotch's existing `ureq` + `std::thread` + `sha2` + `windows`, adapting key ideas from `misterdownloadmanager` (dynamic work-stealing segment planner, probe-as-first-connection, NTFS `FSCTL_SET_SPARSE` part files, crash-safe sidecar `.part.json` resume state, safe `Content-Disposition` filename resolution, and bounded `GetDiskFreeSpaceExW` disk preflight).
- **`[Core]` Global Mic Mute + Call Timer:** User-configurable global hotkey (default `Ctrl+Alt+M`) muting the system microphone across all apps via WASAPI (`Win32_Media_Audio`), paired with a live active call/meeting duration pill in the island.
- **`[Free Official Plugin]` Reminders & Focus / Pomodoro Timer + To-Do:** Expand the official `pomodoro` plugin (or pair with a sandboxed productivity plugin) for quick in-island reminders with Snooze/Done, repeat, natural-language parsing (`"call mom fri 3:30pm"`), Focus/Pomodoro timer with stopwatch & ambient focus sounds, and a lightweight To-Do checklist.
- **`[Free Official Plugin]` Synced Music Lyrics:** Real-time scrolling synced lyrics powered by LRCLIB + `provider:music` SMTC playback position.
- **`[Core]` Control Center Additions (Night Light, Audio Output Switcher & Quick App Launcher):** Add Windows Night Light toggle, one-click Audio Output Device switcher, and a Quick App Launcher section/tab.
- **`[Core]` PC Deck (Phone Bridge Remote Controls):** Extend the existing authenticated LAN Phone Bridge web UI (`ui.html`) into a Wi-Fi trackpad, media remote, and PC app launcher without requiring a separate mobile app install.
- **`[Core]` Phone Mirroring (`scrcpy` + Wireless ADB Controller):** Extend `phone-bridge` to auto-detect `adb.exe` / `scrcpy.exe` (including nested `Downloads\scrcpy*` folders, `PATH`, or a custom picker), list connected USB/Wi-Fi Android devices (`adb devices -l`), offer 1-click USB → Wi-Fi ADB (`adb tcpip 5555` + `adb connect`), and launch native hardware-decoded `scrcpy.exe` floating windows on the desktop (with `--always-on-top`, `--window-borderless`, `--turn-screen-off`, `--stay-awake`, audio toggle, corner snapping, USB 120fps / Wi-Fi H.265 presets) plus a live **Mirroring** notch pill with 1-click Stop.
- **`[Core]` Multi-Monitor & Side-Edge Placement:** Support docking the island along left/right screen edges and running separate per-monitor islands.
- **`[Core]` Fullscreen Game Strip (FPS + Hardware Temps):** Slim unobtrusive FPS, CPU, GPU, RAM, and temperature strip over fullscreen games.
- **`[Core]` Web Drawer (Mini Browser Drawer):** Pin websites to open in a rounded WebView2 drawer beneath the island (even over apps/games).
- **`[Core]` Live Video Wallpapers:** Support looping `.mp4`/`.m4v`/`.mov`/`.webm` video wallpapers behind desktop icons with automatic pause when covered, fullscreen, locked, or on battery.
- **`[Core]` Expanded UI Localization (21+ Languages):** Expand `src/locales/` beyond `en`, `pt-BR`, and `zh-CN` once core UI polish settles.
- **`[Free Official Plugin]` Twitch/YouTube Stream Chat + OBS REC Pill:** Live Twitch and YouTube stream chat drawer plus an active OBS `REC` timer pill.
- **`[Core]` Upgraded Wallpaper Transitions & Cutouts (Fast Wallpaper Switcher-Inspired):** Upgrade `wallpaper_transition.rs` from GDI `SetWindowRgn` to a premultiplied-alpha Direct2D/WIC `UpdateLayeredWindow` canvas supporting anti-aliased Ink, Burn, Freeze, Dust, Glitch, Slash, Whip, Hyperspace, Zoom, Circle, Fade, and Slide transitions (bucketed reveal-time wavefront), optional per-wallpaper subject PNG cutouts, saved folders, next/prev/random hotkeys, and Named Events (`Local\OyeNotch.Wallpaper.*`).
- **`[Core]` YASB Integration (Native Poni-Style Visual Fusion, Live Palette Sync & `:5199` Bridge):** Make OyeNotch look 100% native inside a YASB environment (like Poni's Menu Bar + Notch fusion): YASB-Aware positioning modes (seamless Center-Notch Fusion melting into YASB's center gap with matched bar height, top-edge ear curve, frosted backdrop, and theme tokens, or Below-AppBar docking at `rcWork.top`), YASB-aware transition Z-order, live wallpaper-extracted CSS variable export (`~/.config/yasb/oyenotch-palette.css` hot-reloaded by YASB `watch_stylesheet: true`), and `:5199` HTTP/Named-Event endpoints + drop-in `CustomWidget` bridge.
- **`[Core + fs:convert]` Expanded Offline File Converter (Filee-Inspired Drag-to-Notch):** Expand Phase 10's drag-to-notch converter beyond WebP/PNG/JPG into a context-aware multi-category offline converter inspired by `KnifeLemon/Filee` (images incl. AVIF/HEIC/ICO/SVG, PDF merge/split/render, data/markup JSON↔YAML↔CSV↔MD, archives, and optional on-demand local FFmpeg/Pandoc engines for audio, video, subtitles, and documents — 100% local, zero cloud uploads, optionally exposed via `fs:convert`).
- **`[Free Official Plugin]` Notch Teleprompter:** Scrolling script strip positioned directly beneath the webcam lens with active-line highlight, speed control, and `[bracket note]` filtering for calls and recordings.
- **`[Core]` Snap Zones (Drag Window → Notch to Tile):** Dragging any window titlebar toward the notch opens layout snap targets (halves, quarters, center, maximize) to move and resize the window on drop.
- **`[Core]` Inline Wi-Fi Network Picker & Bluetooth Device Battery %:** Expand Control Center Wi-Fi and Bluetooth tiles to scan/connect nearby Wi-Fi networks and display connected Bluetooth peripheral battery levels.
- **`[Free Official Plugin]` Prayer Times, Qibla, Hijri Date & Adhan (Opt-In Module):** Regional official prayer schedules (JAKIM / Kemenag / Aladhan), Hijri date with moon-sighting offset, Qibla direction, Adhan alert, and a quiet next-prayer countdown pill on the closed notch.
- **`[Core]` Beat-Reactive Animated Rim:** Optional WASAPI loopback audio-beat modulation gently pulsing the animated notch outline while music plays.
- **`[Core]` Shrink / Compress Drop Zone:** One-drop file compression target (photos, PDFs, videos) alongside the drag-to-notch converter to output a smaller copy beside the original.
- **`[Free Official Plugin / Core]` Quick Productivity Utilities (World Clock Slider & Flashcards):** Standalone World Clock panel with an interactive meeting-time scrubber across cities (`[Free Official Plugin]`), plus `question :: answer` flashcard syntax inside Core Quick Notes.
- **`[Core]` Idle Away Action ("When You Leave the PC"):** Auto sleep, hibernate, or shut down after configurable inactivity (reusing existing `GetLastInputInfo`) with a cancellable/snoozable notch countdown.
- **`[Core]` Screen Time Tracker:** Local-only foreground-app usage stats, category breakdown, and busiest hours built directly on Phase 8's existing `window.rs` foreground process watcher.
- **`[Free Official Plugin]` Offline Currency Converter:** Instant shorthand currency conversion (e.g., `"50k MYR to USD"`) backed by daily cached exchange rates for offline use.
- **`[Free Official Plugin]` Internet Radio (Radio Browser):** Stream stations from the free open Radio Browser directory with search, genre filters, favorites, and recents.
- **`[Core]` Quick Search (Spotlight Launcher):** Instant notch search for installed apps, local files, and inline math evaluation.
- **`[Core]` Empty Recycle Bin Quick Action:** Recycle Bin item/size indicator with one-click (confirm-guarded) empty action via Win32 `SHQueryRecycleBinW` / `SHEmptyRecycleBinW`.
- **`[Core]` Dev Cockpit One-Click Dev Server Shortcuts (Auto-Preview Launcher):** Pin project/website dev shortcuts (`cwd` + `npm run dev` / `bun run dev` / `pnpm dev` / auto-detected `package.json` scripts) launched as managed background daemons (no 120s timeout, clean Windows Job Object tree stop), auto-detecting `localhost:<port>` with one-click Start/Stop, Auto-Open Browser, and LAN QR preview.
- **`[Future Pro Pack]` Oyen Room (Interactive Illustrated Desktop Room — Poni Room-Inspired):** Illustrated interactive desktop room (Bedroom / Rainy Café / Library) adapting to time of day & live weather where drawn objects act as clickable widgets (sky window, wall clock, calendar, prayer plaque, to-do notepad, Pomodoro tomato, plant, daily gratitude journal) and Oyen lives in the room or roams the taskbar/windows (with a flat colored Board mode too).
- **`[Future Pro Pack]` Shrink Pro (Target-Size & Batch File Compressor):** Upgrade Shrink Drop Zone with exact target file size (`max 200 KB` or `%`) across images, videos, and PDFs, multi-file batch drops, and unlimited video size support.
- **`[Future Pro Pack]` Desktop Widgets Pro (Photo, Screen Time & Liquid Glass Cards):** Desktop-pinned widgets adding a Photo widget (local copy + caption), Screen Time widget (category color bar + hourly chart), and Liquid Glass refraction card look across plain desktop, Board, and Oyen Room.
- **`[Free Official Plugin]` Bookmarks Module:** Categorized quick-saved links with one-click save from clipboard, auto-fetched page titles/favicons, and instant search/filter.
- **`[Future Pro Pack]` Premium Shader & Cutout Packs + Settings/Cross-Device Sync:** Curated wallpaper transition shader/subject-cutout packs and optional encrypted settings/notes/bookmarks sync across devices.
- **`[Core]` Oyen Kitty Animations & Behavior Upgrade:** Richer sprite/animation frames, smoother transitions, cursor-glancing/tracking, playful idle behaviors (stretch, pounce, yarn/chase), deeper reactions to music beats, downloads, Pomodoro, high AI context, and weather, plus optional taskbar/window-edge desktop roaming.
- **`[Core + Free Official Plugin]` Google Ecosystem Suite (Shared Incremental OAuth + Zero-Audit Integrations):** Refactor existing `calendar/google.rs` PKCE auth into a shared `google_auth` provider with incremental opt-in scopes to power **Google Tasks** & **Google Drive Quick Drop** (`drive.file` drag-to-notch upload) + **Google Classroom** & **Gmail Unread Peek** in Core, and **Google News** (RSS headlines) + **Market / Finance Watchlist Ticker** as sandboxed `[Free Official Plugin]` modules. *(Google Password Manager and Google Wallet intentionally excluded as unsupported/security-blocked.)*
- **`[Core]` Copy Text from Screen (Drag-Box OCR Grabber):** Trigger via configurable hotkey or notch button to drag a selection rectangle anywhere on screen (images, videos, unselectable UI) using our existing Win32 virtual-desktop overlay + WinRT `Media_Ocr` engine, copying the recognized text straight to clipboard with a confirmation peek.
- **`[Core]` Auto-Updater Activation & Controls (Settings):** Enable OyeNotch's existing Tauri updater ([updater.rs](../src-tauri/src/updater.rs) & [AboutPage.tsx](../src/settings/pages/AboutPage.tsx)) by configuring a Tauri Ed25519 signing keypair + GitHub Releases `latest.json` endpoint in `tauri.conf.json` and `.github/workflows/release.yml`, adding an Update Mode setting (`Auto-install` / `Notify only` / `Manual only`), and surfacing download progress & release notes in Settings.
- **`[Core]` Power Popover (Lock, Sleep, Restart & Shutdown):** Compact Power menu inside Control Center using Win32 (`LockWorkStation`, `SetSuspendState`, `ExitWindowsEx`) with 1-click Lock and 2-step inline confirmation / cancellable countdown for Sleep, Restart, and Shutdown.
- **`[Core]` Clean Desk / Boss Key (Guarded Window Closer):** Optional Control Center action providing a 1-click Boss Key (minimize all windows) and a 2-step confirmed Clean Desk action that sends graceful `WM_CLOSE` to open user windows while respecting a user-editable Keep-Open Allowlist (never force-killing processes).
- **`[Free Official Plugin]` Steam Analytics & Wishlist Sales Alerts:** Official Steam Web API + local `appmanifest_*.acf` playtime/recently-played/achievement analytics paired with wishlist discount & historical-low notch alerts via IsThereAnyDeal API / Steam Storefront JSON (no SteamDB scraping).
