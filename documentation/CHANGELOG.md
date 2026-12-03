# MyIsland Development Changelog

All notable customisations made to this personalised version of **MyIsland** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), anchored on the upstream release from which customisation began.

---

## [Unreleased]

### Added
- Created the `documentation/` folder to track customisation goals, instructions, changelog, and editable design/feature specs.
- **Phase 8 — Foreground-App Awareness (Option 2) + Snug Completion Peeks & `208px` Idle Notch:**
  - Widened the resting idle notch to `208×28` (`dynamic`) / `208×36` (`windows`, bare `180×34`) for smoother pet roaming and context mini-views, added optional `peek` / `peekSize` on `ModuleView`, replaced oversized completion peeks with snug `400×74–98` banners (`ai-agents` & `activities`), and tightened `ai-agents` expanded height.
  - Extended `src-tauri/src/window.rs` (`spawn_hit_test`) with a 200ms debounced `ForegroundTracker` emitting `island://foreground` (`{ process }`, lowercase executable stem only via `providers/process.rs`, zero `GetWindowTextW` / window titles) plus `get_foreground_process` command in `lib.rs`.
  - Built `src/core/foregroundContext.ts` & `useForegroundContext.ts`, added `dev` (git branch + dirty count) and `media` (track + playback dot) idle mini-views in `IdleClock.tsx`, suppressed pet bubbles in `quiet`, wired Option 2 maximized behavior (plain `150×8` sliver default + smart `dev-cockpit`/`music` tab preselect on click + opt-in `context.keepPillWhenMaximized` per-context toggles default OFF) in `useIslandController.ts`, `Island.tsx`, and `BehaviorPage.tsx`, localized `en`/`pt-BR`/`zh-CN`, and added frontend + Rust unit tests.
- **Phase 7 — Idle-Notch Micro-Gestures + Rosé Pine Volume & Brightness HUD (Option C):**
  - Enabled approved `Win32_System_Wmi` feature on existing `windows = "0.62"` crate and added `src-tauri/src/providers/activities/brightness.rs` (`ROOT\WMI` `WmiMonitorBrightness` + `WmiMonitorBrightnessEvent`, graceful no-op on desktops without internal panels).
  - Added master volume stepping (`step_system` in `src-tauri/src/providers/music/volume.rs`, `volume_step` action in `music/mod.rs`) with immediate zero-latency Rosé Pine HUD push (`activities::volume::push_level`), resettable `hud.durationMs` expiry, and Rosé Pine accents (Iris `#c4a7e7` volume, Gold `#f6c177` brightness, Love `#eb6f92` mute).
  - Wired collapsed-notch micro-gestures (`src/core/gestures.ts`, `useIslandHover.ts`, `useIslandController.ts`, `Island.tsx`): scroll-to-volume with 700ms sliding hover-open suppression (never triggers the 110ms hover-open), middle-click SMTC play/pause, and right-click Alternative B 1-item Rosé Pine `<QuickMenu />` ("Open Settings" only, synced `data-hit` + `lockHover`).
  - Built Option C Rosé Pine liquid-fill HUD (`src/modules/activities/components/LevelHud.tsx`, `hudModel.ts`) with full-bleed animated liquid fill + reacting Phase 6 pet (cleanly falling back to Option A bar-only when `pet.enabled` is false), Settings → Behavior cards (`BehaviorPage.tsx`), `en`/`pt-BR`/`zh-CN` locales, and frontend + Rust unit tests.
- **Phase 6 — Desktop Pet Animations, Expressive Moods & Notch Roaming Refinement:**
  - Expanded the autonomous pet choreography (`src/core/petState.ts`, `src/core/petConfig.ts`, `src/components/DesktopPet.tsx`) to cycle through all animations with smooth squash-and-stretch settles and `yawn` sleep/wake transitions: `sit` (10s), `curious`, `groom` (5s), `yawn`, 1-minute `sleep`, wake `yawn`, `shocked`, `angry`, `sad`, and `happy`.
  - Added expressive Rosé Pine micro-emblems (`?`, `!?`, anger mark, teardrop, heart, `♪`) tucked beside the cat's ears inside the 28px notch, plus alert classification (`angry` for failed builds/errors, `shocked` for general notifications).
  - Enabled horizontal notch roaming (`walk-left`/`walk-right` + playful `scratch-left`/`scratch-right` edge scratches) when the idle clock is OFF (`appearance.idleClock = false`), while keeping the pet anchored in place when the idle clock is ON (`appearance.idleClock = true`).
  - Refined `curious`, `angry`, `sad`, and `happy`/`music` to use strictly horizontal/front-facing sprites and left/right motion (zero up/down frames or jumps): `curious` looks left & right with a Gold `?`, `angry` swipes horizontally with a Love anger vein, `sad` hunches with a gloomy raincloud + Foam teardrops, and `happy` wiggles side-to-side with a Rose heart.
  - Added live `typing` pet reaction (`island://typing`, privacy-safe boolean typing-key detector in `src-tauri/src/window.rs` with 900ms debounce, zero key logging or hooks) where the cat taps its paws rapidly beside a tiny Rosé Pine keyboard SVG while you type.
  - Upgraded the Settings → Appearance Desktop Pet card into an interactive live animation previewer with clickable mood pills (`Sit`, `Groom`, `Yawn`, `Sleep`, `Walk`, `Typing`, `Curious`, `Shocked`, `Angry`, `Sad`, `Happy`).
- **Phase 6 Part B — Desktop Pet State Machine, Sleep, Reactions & Speech Bubbles:**
  - Added zero-dependency `get_idle_ms` Rust command in `src-tauri/src/window.rs` (`GetLastInputInfo` + wraparound-safe `GetTickCount`, backed by unit test) with zero `Cargo.toml` changes.
  - Built lightweight stepped-frame pet state machine (`src/core/petState.ts`, `src/core/petState.test.ts`) supporting awake idle (sit, groom, yawn), idle sleep (`pet.sleepAfterMinutes`), music dance/bob, Antigravity working pose, notification/build alert bursts, automatic pause on fullscreen/hidden/swallowed/minimized, and `triggerPetHudReaction()` hook for Phase 7 Option C HUD.
  - Added unclipped, `pointer-events: none` `<PetBubble />` in `Island.tsx` with time-of-day pools + editable custom lines (`pet.bubbles`, `pet.customMessages`) in `AppearancePage.tsx`.
- **Phase 6 Part A — Desktop Pet Sprites & Coat Picker (Design Approval Gate):**
  - Bundled all 24 `oneko` 256×128 pixel-art sprite sheets plus a custom **Rosé Pine** default coat (`src/assets/pet-skins/rosepine.png`, Iris `#c4a7e7` coat, Rose `#ebbcba` paws/chest, Love `#eb6f92` accents, Foam `#9ccfd8` sleeping `Zz`, Gold `#f6c177` alert sparks), documented full upstream artwork credits in `documentation/ABOUT.md`, and removed the temporary `documentation/oneko/` clone.
  - Added `<PetSprite />` / `<DesktopPet />` (`src/components/DesktopPet.tsx`, `src/core/petSkins.ts`) inside `IdleClock.tsx`'s `data-pet-slot="idle"` (`pointer-events: none`, centered when idle clock is off) and added a **Desktop Pet** card in `AppearancePage.tsx` with toggle, 5-pose preview on `#000`, and 25-coat live picker.
- **Phase 5 — Developer Cockpit (`dev-cockpit` Module, Shared Zero-Dep QR & Local Quick Actions):**
  - Enabled the 2 approved `windows = "0.62"` features (`Win32_NetworkManagement_IpHelper`, `Win32_Networking_WinSock`) in `src-tauri/Cargo.toml` and built `src-tauri/src/providers/dev_cockpit/` (`ports.rs`, `git.rs`, `projects.rs`, `builds.rs`, `actions.rs`, `mod.rs`) plus `dialog::pick_folder()`.
  - Added in-process `GetExtendedTcpTable` (`AF_INET` + `AF_INET6`) listening dev port detection with LAN vs localhost bind classification, click-to-open in browser, and two-step confirm-before-stop.
  - Built shared zero-dependency ISO/IEC 18004 EC-M QR Code encoder (`src/core/qr.ts`, Versions 1–9 up to 180 UTF-8 bytes) and `<QrCode />` (`src/components/QrCode.tsx`) with full independent decode-verification tests (`src/core/qr.test.ts`), showing a scannable LAN QR when a dev server is exposed to LAN or an honest localhost-only warning when bound to `127.0.0.1`/`::1`.
  - Added read-only active/recent project discovery from `~/.gemini/antigravity-cli/{history.jsonl,settings.json}`, non-blocking `git status --porcelain=v2 --branch` (4s open / 25s collapsed), lightweight build completion watcher (`>= 3s`, 10s dedup), and local-only Quick Actions (resolved strictly by `id` from `settings.json`, `CREATE_NO_WINDOW`, 120s timeout, confirm prompt, completion peeks).
  - Registered `dev-cockpit` as a launcher-only module (`src/modules/dev-cockpit/`, `src/dev/mock/devCockpit.ts`, `src/locales/{en,pt-BR,zh-CN}.json5`).
- **Roadmap & Spec Expansion (Docs Only):** Audited feasibility against the codebase and expanded `documentation/DEVELOPMENT_PLAN.md` and `documentation/CUSTOMIZATION_SPEC.md` ("Planned" section) with Phase 5 additions (dev server LAN QR share + local Quick Actions), Phase 6 HUD reaction hook, and Phases 7–11 (Idle-Notch Micro-Gestures + Volume/Brightness HUD, Foreground-App Awareness, LAN Phone Bridge, Drag-to-Notch Action Zones, and Per-Monitor Wallpaper Changer) plus the unscheduled Backlog.
- **Phase 4 — AI Agents: Antigravity CLI (`agy`) Only (Live Quota + Telemetry):**
  - Switched Antigravity quota reading to the first-party `agy usage --json` CLI subcommand on a dedicated background thread (`CREATE_NO_WINDOW`, closed stdin, `25s` timeout, no Desktop app or PowerShell scraping required) with `5h`-before-`weekly` ordering, epoch `1970-01-01` reset filtering, quota-reset detection (`peekOnLimitsReset`), and `antigravity-quota.json` persistence so cached readings display with an explicit `"as of HH:MM"` badge while fetching or offline.
  - Added read-only Antigravity CLI (`agy`) telemetry in `src-tauri/src/providers/antigravity.rs` reading `~/.gemini/antigravity-cli/` (`history.jsonl`, `settings.json`, `brain/<id>/.system_generated/logs/transcript.jsonl`, and `conversations/<id>.db-wal`) plus `processes_named("agy")` to publish live sessions (`working`/`done`/`idle`), tool activities, active model, today's token totals (`input`, `output`, `cacheRead`, `messages`), and `openProject` folder launching (never writes to `~/.gemini`), backed by Rust unit tests.
  - Updated `AntigravitySettings.tsx` to configure `agy.exe` and display live CLI and Quota status chips.
- **Phase 3 — Module Layout Cleanup & Settings Migration v2:**
  - Added `backgroundOnly` support on `IslandModule` (`src/core/types.ts`, `useIslandController.ts`, `Island.tsx`, `content.tsx`, `ModulesPage.tsx`, `ModulePage.tsx`, `ShortcutsPage.tsx`) so `activities` stays active as the background alert/peek engine for notifications, monitor alerts, and local HTTP API (`127.0.0.1:5199`) while never appearing in the tab bar or launcher grid.
  - Added Settings Migration v2 (`rosepine.migrationVersion = 2`) in `src-tauri/src/settings.rs` applying the Phase 3 module layout, disabled defaults, and `activities` OS watcher defaults while preserving `settings.json.bak` and all personal keys (`shortcut.module.clipboard`, `appearance.tabsPosition`, `appearance.idleClock`, etc.), backed by unit tests.
  - Gated global shortcut registration in `src-tauri/src/providers/shortcuts.rs` on module enabled flags (so `Ctrl+Alt+Space` is not registered when `ask` is disabled) and unregistered shortcuts when modules are toggled off at runtime, backed by unit tests.
- **Phase 2 — Typography (Local Nunito):**
  - Bundled variable **Nunito** (`wght 400..800`, SIL OFL 1.1) locally as `woff2` (`src/assets/fonts/nunito-latin.woff2` and `src/assets/fonts/nunito-latin-ext.woff2`, ~75 KB total, fully offline with no CDN).
  - Verified Nunito's OpenType `hmtx` & `HVAR` tables: all digits `0–9` share an identical `600`-unit advance width with zero variation delta across weights `400..800` (naturally tabular; no Quicksand fallback needed).
- **Phase 1 — Rosé Pine Theme, Glass Split, Outline & Shell Rework:**
  - Added the `"rosepine"` border preset (`#c4a7e7`, `#ebbcba`, `#9ccfd8`) in `src/core/appearance.ts` and localized it across `src/locales/{en,pt-BR,zh-CN}.json5`.
  - Added a one-time, versioned settings migration (`rosepine.migrationVersion = 1`) in `src-tauri/src/settings.rs` that backs up `settings.json` to `settings.json.bak` before updating the 5 Phase 1 appearance keys while preserving personal settings (`shortcut.module.clipboard`, `appearance.tabsPosition`, `appearance.idleClock`, etc.), backed by unit tests.
  - Added a reserved `24×24` idle pet slot (`data-pet-slot="idle"`) inside `src/components/IdleClock.tsx` alongside optional clock display for both styles.

### Changed
- **AI Agents Single-Provider Rosé Pine Rework (Phase 4):**
  - Removed Claude Code and OpenAI Codex providers, UI, settings, mocks, locales, and bundled Claude alert sounds (`src/modules/ai-agents/{claude,codex}/`, `PermissionPrompt.tsx`, `UsageChart.tsx`, `primary.ts`, `AgentsSettings.tsx`, `src-tauri/src/providers/{claude,codex}/`, `src-tauri/sounds/`).
  - Decoupled `ask` by moving `ClaudeIcon` into `src/modules/ask/components/ClaudeIcon.tsx` while keeping `src/modules/ai-agents/common/format.ts` intact for shared consumers (`IdleClock`, `clock`, `clipboard`, `notifications`, `github`).
  - Removed `STATUSLINE_BRIDGE_FLAG` / `run_statusline_bridge` (`src-tauri/src/{main,lib}.rs`), trimmed unused Claude audio helpers in `src-tauri/src/sound.rs` and `store::launch_path` in `src-tauri/src/store.rs`, and changed `POST /claude/hook` in `src-tauri/src/providers/activities/api.rs` to return `410 Gone` gracefully.
  - Restyled the single-provider Antigravity panel (`AgentCard.tsx`, `AgentsPanel.tsx`, `LimitBar.tsx`) to Rosé Pine (`#c4a7e7` Iris accent, `--color-warn` `#f6c177`, `--color-danger` `#eb6f92`, dark `#191724` text on primary CTA buttons) and updated `src/dev/mock/{agents,index,demo}.ts` and `src/locales/{en,pt-BR,zh-CN}.json5`.
- **Module Registry & Defaults (Phase 3):** Reordered `src/modules/index.ts` and updated defaults in `src/core/settings.ts` so the tab bar pins `ai-agents`, `clipboard`, `clock`, `music`, `monitor` (with `clipboard` in `pinnedAlways`), launcher holds `notifications`, `find`, `shelf`, `github`, `ask` & `hydration` default to disabled (`enabledByDefault: false`, including fixing `useAskEnabled()` in `src/modules/ask/store.ts`), and `activities.volume` / `battery` / `bluetooth` default to `false` (`activities.api` stays `true`).
- **Typography Stack & Clock Sizing (Phase 2):** Replaced `"Inter"` with `"Nunito"` in `src/styles.css` (keeping `Segoe Fluent Icons` for glyphs and `Cascadia Code, Consolas, monospace` for code; simplified `font-feature-settings` to `"tnum" 1`), adjusted `IdleClock` to `15px` / weight `600` (`font-semibold`), and removed the hardcoded `Segoe UI Variable Display` override on `ClockPanel`'s hero time so it renders in Nunito.
- **Rosé Pine Color System:** Updated semantic CSS tokens in `src/styles.css` (`--text #e0def4`, `--text-dim #908caa`, `--text-faint #6e6a86`, `--card #1f1d2e`, `--hairline #26233a`, `--accent #c4a7e7`, `--color-danger #eb6f92`, `--color-warn #f6c177`, `--color-ok #9ccfd8`) and themed the Settings window (`#191724` sidebar/titlebar/window background, `#1f1d2e` main content, `#c4a7e7` focus rings and primary buttons).
- **Idle vs. Opened Glass Split:** Removed the global `--island` override in `src/core/useGlass.ts`. Idle/collapsed states stay solid `#000` with `data-glass` omitted (hiding the native Windows 11 backdrop window completely); opened states (`expanded`/`peek`) apply `rgba(25, 23, 36, 0.65)` acrylic tint, `moderate` blur, and Rosé Pine base shadows (`rgba(25, 23, 36, ...)`) in `Surface.tsx` and concave ears.
- **Animated Gradient Outline for Both Styles:** Extended `Rim.tsx` to render on both `dynamic` notch (top edge excluded via `pt-0` and top ear fade mask) and `windows` pill, and unlocked border, glow, glass, and idle-clock controls for both styles in `AppearancePage.tsx`.
- **Defaults & Thicker Idle Shapes:** Set new-install defaults to `border: "rosepine"`, `borderThickness: 1`, `animateBorder: true`, `glass: "moderate"`. Updated idle geometry in `geometry.ts` to `176×28` (`r: 14`, `ear: 8`) for `dynamic` notch and `176×36` (`r: 18`, bare `148×34`, `r: 17`) for `windows` pill.
- **Notch Auto-Minimize & Click-to-Open Over Maximized Windows:** Added `is_maximized_active` / `island://maximized` detection in `src-tauri/src/window.rs` so the `dynamic` idle notch shrinks back to the original plain `#000` `150×8` (`r: 8`, `ear: 6`) thin sliver with no gradient outline or glow whenever any visible maximized window is open on its monitor, and switches open trigger to click-only while still collapsing on mouse-leave (true fullscreen apps still hide it completely via `hideInFullscreen`).

### Fixed
- *(None yet.)*

---

## [Upstream Base — v0.5.3] — 2026-12-02

Starting baseline from [`HeyyCzer/windows-island`](https://github.com/HeyyCzer/windows-island) at commit `d38e846` (`v0.5.3`).

### Included Upstream Capabilities
- Tauri v2 + React 19 + Tailwind CSS v4 + Motion v14 overlay shell (`dynamic` notch and `windows` floating pill styles).
- Windows 11 native Direct2D/Composition frosted glass (`off`, `subtle`, `moderate`, `strong`).
- 12 built-in modules: `music`, `ai-agents` (Claude Code, Codex, Antigravity), `ask`, `find`, `notifications`, `activities` (volume, battery, Bluetooth, local HTTP API `:5199`), `shelf`, `clipboard`, `github`, `hydration`, `monitor`, and `clock` (Google/iCal calendar).
- Sandboxed plugin runtime (`plugin://` protocol + `packages/plugin-sdk`).
- Multi-window architecture (`island`, `settings`, `pip`), global shortcuts, tray black-hole hide, and i18n (`en`, `pt-BR`, `zh-CN`).
