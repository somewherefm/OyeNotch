# MyIsland Customisation Specification (Editable Reference)

> **How to use this file:** This file documents the **current** state of MyIsland's branding, theme, fonts, colors, borders, geometry, animations, behavior, shortcuts, and all 12 built-in modules.
> Edit any values or add notes in the `Desired / Notes` fields, then ask your AI assistant to update the app to match this specification.

---

## 1. Identity & Branding

| Property | Current Value | Source File(s) | Desired / Notes |
| --- | --- | --- | --- |
| Product Name | `Dynamic Island` | `src-tauri/tauri.conf.json` | |
| Window Title | `Island for Windows` | `src-tauri/tauri.conf.json`, `index.html`, `src/settings/pages/AboutPage.tsx` | |
| App Identifier | `com.heyyczer.dynamicisland` | `src-tauri/tauri.conf.json` | |
| Version | `0.5.3` | `package.json`, `src-tauri/Cargo.toml` | |
| HTML Lang Attribute | `pt-BR` *(runtime locale overrides UI)* | `index.html` | |

---

## 2. Typography & Fonts

Source: `src/styles.css`, `src/components/ui/card.tsx`, `src/components/IdleClock.tsx`

| Role | Current Value | Desired / Notes |
| --- | --- | --- |
| Primary UI Font Stack | `"Nunito", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif` (locally bundled variable `woff2` weights `400..800` in `src/assets/fonts/nunito-{latin,latin-ext}.woff2`, SIL OFL 1.1, offline) | |
| OpenType Font Features | `"tnum" 1` (Nunito digits `0–9` are natively fixed-width tabular at `600` units with `[0, 0]` `HVAR` deltas across all weights `400..800`; `"tnum" 1` retained for fallback fonts) | |
| Glyph / System Icon Font (`--font-glyph`) | `"Segoe Fluent Icons", "Segoe MDL2 Assets", "Segoe UI Symbol", sans-serif` | |
| Inline Code / Mono Font | `Cascadia Code, Consolas, monospace` | |
| Idle Clock Typography | `15px`, weight `600` (`font-semibold`), tracking `0.01em`, `tabular-nums`, `HH:MM` (locale formatted) | |
| Clock Panel Hero Time | Inherits `"Nunito"` (`44px`/`36px`, weight `650`, `tabular-nums`) | |
| Tab Label Typography | `13px`, `font-semibold`, `max-w-32 truncate` | |
| Launcher Tile Label | `11.5px`, `font-semibold` | |

---

## 3. Theme & Color Tokens

Source: `src/styles.css`, `src/core/useGlass.ts`, `src/settings/SettingsApp.tsx`

### Core Surface & Text Tokens (`:root` / `@theme inline`)

| Token | Current Value | Usage | Desired / Notes |
| --- | --- | --- | --- |
| `--island` (`bg-island`) | `#000` | Collapsed/idle island & resting bubble solid background (no longer overridden globally by glass) | |
| Opened Glass Tint (`OPENED_GLASS_TINT`) | `rgba(25, 23, 36, 0.65)` | Rosé Pine acrylic surface tint applied ONLY when opened (`expanded` / `peek`) with glass enabled (`src/core/appearance.ts`, `Surface.tsx`) | |
| `--text` (`text-text`) | `#e0def4` | Primary foreground text (Rosé Pine Text) | |
| `--text-dim` (`text-text-dim`) | `#908caa` | Secondary / muted text (Rosé Pine Subtle) | |
| `--text-faint` (`text-text-faint`) | `#6e6a86` | Subtle icons, placeholders, disabled hints (Rosé Pine Muted) | |
| `--hairline` (`border-hairline`) | `#26233a` | Dividers and subtle card/input outlines (Rosé Pine Overlay) | |
| `--card` (`bg-card`) | `#1f1d2e` | Elevated inner cards inside panels (Rosé Pine Surface) | |
| `--accent` (`text-accent` / `bg-accent`) | `#c4a7e7` | Global accent (Rosé Pine Iris; per-module overrides like music artwork still work) | |
| `--color-danger` | `#eb6f92` | Error / destructive states (Rosé Pine Love) | |
| `--color-ok` | `#9ccfd8` | Active indicator dots, success states (Rosé Pine Foam) | |
| `--color-warn` | `#f6c177` | Warning states (Rosé Pine Gold) | |

### Settings & Auxiliary Window Backgrounds

| Surface | Current Value | Source File | Desired / Notes |
| --- | --- | --- | --- |
| Settings Window Base / Sidebar / TitleBar | `#191724` (`Color(25, 23, 36, 255)`) | `src/styles.css`, `src/settings/components/TitleBar.tsx`, `src-tauri/src/settings.rs` | |
| Settings Main Content Area | `#1f1d2e` | `src/settings/SettingsApp.tsx` | |
| Settings Card Surface | `bg-white/3.5` + `1px` `--hairline` inset | `src/components/ui/card.tsx` | |
| Form Focus Ring & Primary Button | `#c4a7e7` (`--accent`) | `src/components/ui/form.tsx`, `src/components/ui/button.tsx` | |
| PiP Window Background | `#000` | `src/styles.css` | |
| Browser Preview Wallpaper | `radial-gradient(120% 90% at 80% 100%, #403d52 0%, #1f1d2e 55%, #191724 100%)` | `src/styles.css` | |

### Shadows & Glow

| Element | Current Value | Source File | Desired / Notes |
| --- | --- | --- | --- |
| Resting Surface Shadow | `0 10px 24px -12px rgba(25,23,36,0.55)` | `src/components/island/Surface.tsx` | |
| Expanded Surface Shadow | `0 24px 56px -16px rgba(25,23,36,0.88), 0 8px 24px -10px rgba(25,23,36,0.65), inset 0 -1px 0 rgba(224,222,244,0.08)` | `src/components/island/Surface.tsx` | |
| Bubble Shadow | `0 10px 24px -12px rgba(25,23,36,0.55)` | `src/components/island/Bubbles.tsx` | |
| Rim Glow (Both Styles) | Opened: `0 0 22px -4px <midRimColor>88, 0 24px 56px -16px rgba(25, 23, 36, 0.88), inset 0 -1px 0 rgba(224, 222, 244, 0.08)` \| Resting: `0 0 14px -4px <midRimColor>77, 0 10px 24px -12px rgba(25, 23, 36, 0.55)` | `src/components/island/Rim.tsx` | |

---

## 4. Appearance Defaults & Border Presets

Source: `src/core/settings.ts` (`appearanceSettings`), `src/core/appearance.ts`

### Default Appearance Settings

| Setting Key | Current Default | Available Options | Desired / Notes |
| --- | --- | --- | --- |
| `appearance.style` | `"dynamic"` | `"dynamic"` (top notch with ears + rim) \| `"windows"` (floating pill + rim) | |
| `appearance.tabsPosition` | `"bottom"` *(windows style; user saved `"top"` preserved)* | `"top"` \| `"bottom"` | |
| `appearance.border` | `"rosepine"` | Preset ID below or `"custom"` | |
| `appearance.customColors` | `["#BF5AF2", "#64D2FF"]` | Any 2 hex colors | |
| `appearance.borderThickness` | `1` | `1` (thin) \| `2` (medium) \| `3` (thick) | |
| `appearance.animateBorder` | `true` | `true` \| `false` (spins conic gradient over `7s` linear) | |
| `appearance.glow` | `true` | `true` \| `false` | |
| `appearance.glass` | `"moderate"` | `"off"` \| `"subtle"` (`0px` extra blur) \| `"moderate"` (`10px`) \| `"strong"` (`24px`) — applies to opened state only | |
| `appearance.idleClock` | `true` *(unlocked for both styles; user saved `false` preserved)* | `true` \| `false` | |

### Built-in Border Presets (`BORDER_PRESETS`)

| Preset ID | Label | Gradient Stops | Desired / Notes |
| --- | --- | --- | --- |
| `none` | Classic (Hairline) | `[]` (`bg-white/9`, `1px`) | |
| `rosepine` | Rosé Pine *(default)* | `#c4a7e7`, `#ebbcba`, `#9ccfd8` | |
| `intelligence` | Apple Intelligence | `#0894FF`, `#C959DD`, `#FF2E54`, `#FF9004` | |
| `aurora` | Aurora | `#7F5AF0`, `#2CB1FF`, `#2CFF9E` | |
| `sunset` | Sunset | `#FF5F6D`, `#FFC371` | |
| `ocean` | Ocean | `#00C6FF`, `#0072FF` | |
| `claude` | Claude | `#D97757`, `#F2B880` | |
| `neon` | Neon | `#FF00CC`, `#3333FF` | |
| `mono` | Mono | `#FFFFFF`, `#6E6E73` | |

### Custom Rim Palette (`PALETTE`)
`#FF453A`, `#FF9F0A`, `#FFD60A`, `#30D158`, `#64D2FF`, `#0A84FF`, `#5E5CE6`, `#BF5AF2`, `#FF375F`, `#FFFFFF`

---

## 5. Shell Geometry & Animations

Source: `src/components/island/geometry.ts`, `src/components/island/Surface.tsx`, `src/core/useIslandDrag.ts`, `src/core/useIslandHover.ts`, `src/core/usePeek.ts`

### Variant Dimensions (px)

| Mode / Property | `dynamic` (Notch) | `windows` (Floating Pill) | Desired / Notes |
| --- | --- | --- | --- |
| Top Gap (`top`) | `0` | `8` | |
| Idle (`w × h`, radius, ear) | `176 × 28`, `r: 14`, `ear: 8` (24×24 left pet slot); auto-minimizes to plain solid `#000` `150 × 8`, `r: 8`, `ear: 6` (no gradient outline or glow) when any maximized window is open on the monitor | `176 × 36`, `r: 18`, `ear: 0` (bare without clock: `148 × 34`, `r: 17`; 24×24 left pet slot) | |
| Compact Default (`w × h`, radius, ear) | `265 × 38`, `r: 19`, `ear: 10` | `265 × 38`, `r: 19`, `ear: 0` | |
| Expanded Default (`w × h`, radius, ear) | `560 × 190`, `r: 32`, `ear: 14` | `560 × 190`, `r: 34`, `ear: 0` | |
| Tab Bar Extra Height | `46` | `44` | |
| Max Expanded Height (`MAX_HEIGHT`) | `560` *(window `STRIP_HEIGHT` is `640`)* | `560` | |
| Side Bubbles (`BUBBLE` / `BUBBLE_GAP` / `AMBIENT_GAP`) | `38` / `10` / `8` | `38` / `10` / `8` | |
| Launcher Grid (`COLS` / `TILE_H` / `TILE_GAP`) | `4` cols / `62px` / `8px` (`width: 560`) | Same | |

### Motion Springs & Timings

| Animation | Current Value | Desired / Notes |
| --- | --- | --- |
| `dynamic.shellSpring` | `{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }` | |
| `dynamic.expandSpring` | `{ type: "spring", stiffness: 330, damping: 27, mass: 0.9 }` | |
| `windows.shellSpring` | `{ type: "spring", stiffness: 380, damping: 29, mass: 0.9 }` | |
| `windows.expandSpring` | `{ type: "spring", stiffness: 300, damping: 20, mass: 0.9 }` | |
| Content Enter (`Surface.tsx`) | `opacity: 0→1`, `scale: 0.9→1`, `blur(10px→0px)`, `0.32s`, delay `0.06s`, ease `[0.2, 0.9, 0.3, 1]` | |
| Content Exit (`Surface.tsx`) | `opacity: 0`, `scale: 0.94`, `blur(8px)`, `0.16s`, `easeIn` | |
| Black Hole Hide (`swallowed`) | `scale: 0`, `rotate: -200`, `0.46s` hide / `0.56s` restore | |
| Drag Follow Spring | `stiffness: 480, damping: 30, mass: 0.85` (rubber `0.22`, center snap `28px`, fling `0.1s`) | |
| Drag Squash/Stretch (`wobble`) | `stiffness: 520, damping: 16, mass: 0.6` | |
| Hover In / Out Delay | `110ms` in (click-only to open while any maximized window is open; hover-out still closes) / `380ms` out (`1200ms` grace after tab resize) | |
| Auto-Expand Peek Duration | `3800ms` | |
| Wheel Tab Switch Throttle | `260ms` | |
| Rim Spin Animation | `7s linear infinite` (`--animate-rim-spin`) | |

---

## 6. Behavior & Window Defaults

Source: `src/core/settings.ts`

| Setting Key | Current Default | Options | Desired / Notes |
| --- | --- | --- | --- |
| `island.openOn` | `"hover"` | `"hover"` \| `"click"` | |
| `island.closeOn` | `"leave"` | `"leave"` \| `"clickOutside"` | |
| `island.hideInFullscreen` | `true` | `true` \| `false` | |
| `island.returnToCenter` | `true` | `true` \| `false` | |
| `island.returnDelay` | `5` (seconds) | Number (seconds) | |
| `island.monitor` | `"primary"` | `"primary"` or monitor ID | |
| `island.avoidMaximized` | `false` | `true` \| `false` | |

---

## 7. Built-in Modules Inventory (All 13)

Registry order: `src/modules/index.ts`. Default pinned tab bar (`layoutSettings.pinned` in `src/core/settings.ts`):
`["ai-agents", "clipboard", "clock", "music", "monitor"]` (`pinnedAlways: ["clipboard"]`)

| # | Module ID | Enabled by Default | Default Placement | Accent Color | Priority (Active) | Expanded Size (`w × h`) | Key Features & Ambient/Peek Behavior | Desired Action (`Keep` / `Customise` / `Disable`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `ai-agents` | Yes | Tab bar | Antigravity `#c4a7e7` (Rosé Pine Iris) | `90` waiting, `80` limitsReset, `70` done, `60` working | `600 × dynamic` | Antigravity CLI (`agy`) only: live plan quota via `agy usage --json` (persisted to `antigravity-quota.json` with `"as of HH:MM"` stale badge while fetching/offline), plus live sessions, workspaces, model, and today's tokens (read-only from `~/.gemini/antigravity-cli`); no Desktop app needed; Claude Code & Codex removed | |
| 2 | `clipboard` | Yes | Tab bar (always) | `#FFD60A` | `75` (3s copy flash) | `560 × dynamic` | Last 20 text/image/file items, screenshot hero peek (`20s`), drag out, save to shelf, ignores password managers | |
| 3 | `clock` | Yes | Tab bar | `#FF453A` | `55` (due event) | `560 × 214–236` | Clock + month calendar + Google Calendar & iCal feed sync, meeting reminders with optional chime & join links | |
| 4 | `music` | Yes | Tab bar | Dynamic (artwork) | `50` playing / `10` paused | `560 × 176` | SMTC + Spotify/browsers, artwork, seek bar, visualizer, YouTube mirror & PiP pin, peeks on track change | |
| 5 | `monitor` | Yes | Tab bar | `#30D158` (net `#0A84FF`, warn `#FF9F0A`, crit `#FF453A`) | `0` | `560 × 132` | Live CPU, RAM, GPU, Network sparklines (1 min), optional left `ambient` CPU/RAM bubble, high-usage alerts | |
| 6 | `dev-cockpit` | Yes | Launcher | `#c4a7e7` (Rosé Pine Iris) | `52` action, `42` build | `600 × 270–460` | Active & recent projects (read-only `~/.gemini/antigravity-cli`), `git status --porcelain=v2 --branch`, in-process `GetExtendedTcpTable` dev ports + LAN QR share (`src/core/qr.ts`) + confirm-before-stop, build watcher alerts, local-only Quick Actions | |
| 7 | `notifications` | Yes | Launcher | `#0A84FF` | `30` (unread `< 5m`) | `560 × dynamic` | Windows notification mirror (sparse package registration), history list, click to open app | |
| 8 | `find` | Yes | Launcher | `#FFD60A` | `0` | `540 × 108` | Offline Windows OCR screen search across monitors, highlights & moves mouse to matches, global shortcut `Ctrl+Alt+F` | |
| 9 | `shelf` | Yes | Launcher | `#64D2FF` | `0` | `560 × 154–254` | Drag-and-drop file/folder staging shelf (by reference), drag out via OLE, double-click open | |
| 10 | `github` | Yes | Launcher | Default (`#fff`) | `0` | `560 × dynamic` | Followed repos (issues, PRs, commits, releases), optional left `ambient` counter bubble, GH CLI or Credential Manager auth | |
| 11 | `activities` | Yes *(backgroundOnly engine)* | Hidden from tab bar & launcher | Per-activity color | Per-activity (`0–99`) | `560 × 104–272` | Background alert/peek engine for notifications, monitor alerts, and localhost `:5199` HTTP API (`volume`/`battery`/`bluetooth` default `false`) | |
| 12 | `ask` | **No** (`false`) | Disabled (source preserved) | `#D97757` | `60` while running | `560 × 150–340` | Headless `claude -p` chat; `Ctrl+Alt+Space` registration gated on `module.ask.enabled`; Ask buttons hidden on Shelf/Clipboard | |
| 13 | `hydration` | **No** (`false`) | Disabled (source preserved) | `#45c4e6` | `65` when due | `560 × 128` | Interval water reminder timer, optional left `ambient` countdown bubble, forces expansion (`forceExpanded`) when due | |

---

## 8. Global Shortcuts, Plugins & Local API

- **Built-in Global Shortcuts (`src/core/shortcuts.ts`, `src-tauri/src/providers/shortcuts.rs`):**
  - `ask`: `Ctrl+Alt+Space` *(gated on `module.ask.enabled`; not registered when disabled)*
  - `find`: `Ctrl+Alt+F` *(user-remappable; gated on `module.find.enabled`)*
  - Any enabled module can also be bound via `module:<id>` in Settings → Shortcuts (`ShortcutsPage` hides disabled and background-only modules).
- **Sandboxed Plugins (`src/core/plugins/`, `packages/plugin-sdk/`):**
  - Supports external/dev plugins loaded via `plugin://` custom protocol with scoped permissions and SDK v1.
- **Local HTTP API (`src-tauri/src/providers/activities/api.rs`):**
  - `http://127.0.0.1:5199` (override via `DYNAMIC_ISLAND_PORT`): `POST /notify`, `POST /activity`, `DELETE /activity/{id}`, `GET /status` (`POST /claude/hook` removed, returns `410 Gone`).
- **Supported Locales (`src/locales/`):**
  - `en.json5` (reference — auto-generates `keys.gen.ts`), `pt-BR.json5`, `zh-CN.json5`.

---

## 9. My Customisation Requests (Edit Below)

Write your desired changes here and tell the assistant to apply them:

### Visual & Theme Changes
- [x] Phase 1 complete: Rosé Pine token palette across island & settings, `rosepine` animated 1px rim default on both styles (notch top-open contour with ear fade), solid `#000` idle vs Rosé Pine `rgba(25, 23, 36, 0.65)` opened acrylic glass split, thicker idle shapes (`176×28` notch / `176×36` pill) with reserved 24×24 pet slot, and one-time `settings.json` v1 migration with `settings.json.bak` backup.

### Font & Typography Changes
- [x] Phase 2 complete: Bundled local Nunito variable `woff2` (`400..800`, `latin` + `latin-ext`) in `src/assets/fonts/`, replaced `"Inter"` with `"Nunito"` in `src/styles.css`, verified naturally tabular digits (`600` units, `0` HVAR delta across weights), updated `IdleClock` to `15px` / weight `600`, and aligned `ClockPanel` hero time to Nunito.

### Idle / Compact / Expanded Layout & Animation Changes
- [x] Phase 1 idle geometry updated; springs preserved and verified smooth.

### Existing Module Tweaks
- [x] Phase 3 complete: Module layout cleanup (`ai-agents`, `clipboard`, `clock`, `music`, `monitor` pinned in order; `notifications`, `find`, `shelf`, `github` launcher-only; `ask` and `hydration` disabled by default with `Ctrl+Alt+Space` gated on `module.ask.enabled`; `activities` set to `backgroundOnly` with `volume`/`battery`/`bluetooth` off by default while keeping notification, monitor, and local HTTP API `:5199` popups working; Settings Migration v2 preserving `.bak` and personal keys).
- [x] Phase 4 complete: AI Agents refactored to Antigravity CLI (`agy`) only (Claude Code & Codex removed across Rust and frontend; `ClaudeIcon` moved into `ask/`; `POST /claude/hook` returns `410 Gone`; `STATUSLINE_BRIDGE_FLAG` removed; `~/.claude/settings.json` confirmed clean; live plan quota read directly from `agy usage --json` on a dedicated background thread with `antigravity-quota.json` persistence and explicit `"as of HH:MM"` stale badge while fetching/offline — no Desktop app needed; live CLI sessions, workspaces, model, and today's token counts read-only from `~/.gemini/antigravity-cli`).

### New Companion Features / Widgets to Build
- [x] Phase 5 complete: `dev-cockpit` module (default launcher-only) with read-only Antigravity CLI project discovery + folder picker fallback, non-blocking `git status --porcelain=v2 --branch`, in-process `GetExtendedTcpTable` listening dev ports + confirm-before-stop, zero-dependency ISO/IEC 18004 QR Share (`src/core/qr.ts` + `<QrCode />`) with localhost-only bind detection, lightweight build watcher alerts, and local-only Quick Actions with confirmation & completion peeks.
- [x] Phase 6 complete: Pixel-art Desktop Pet cat — autonomous choreography & roaming state machine (`src/core/petState.ts`, `src/core/petConfig.ts`, `DesktopPet.tsx`, `<PetBubble />`) with 25 local coats (`rosepine` default + 24 adapted `oneko` skins, credits in `ABOUT.md`), smooth horizontal-only animations (`sit` 10s, `groom` 5s, `yawn` bridges, 1-min `sleep`, `curious` left/right look, `shocked`, horizontal `angry`, gloomy-cloud `sad`, side-wiggle `happy`, plus live `typing` paw-tap reaction via privacy-safe boolean `island://typing` debounce in `window.rs`), horizontal roaming + edge scratches when idle clock is OFF (anchored in one spot when idle clock is ON), zero-dep `get_idle_ms` Rust sleep detector (`GetLastInputInfo`), live animation previewer in Settings, editable time-aware speech bubbles, and Phase 7 Option C HUD reaction hook.
- [x] Phase 7 complete: Idle-notch micro-gestures (collapsed scroll for volume with 700ms sliding hover-open suppression, middle-click SMTC play/pause, right-click Alternative B 1-item "Open Settings" `<QuickMenu />` with synced `data-hit`) + Option C Rosé Pine Volume & Brightness HUD (edge-to-edge liquid-fill bar in Iris/Gold/Love + Phase 6 pet reaction with clean Option A bar-only fallback when pet is off; internal display WMI brightness via approved `Win32_System_Wmi` feature; native Windows flyout untouched).
- [x] Phase 8 complete: Foreground-app awareness (process-stem-only 200ms debounced `island://foreground` watcher extending `window.rs`, zero window titles; Option 2: plain `150×8` sliver by default + smart `dev-cockpit`/`music` tab preselection on click-open + unmaximized `dev`/`media` mini-views + `quiet` bubble suppression + opt-in per-context `28px` pill toggle default OFF), plus snug completion peeks (`400×74–98`) and wider `208px` idle notch.
- [x] Phase 9 complete: Self-hosted LAN Phone Bridge (`src-tauri/src/providers/bridge/`, `src/modules/phone-bridge/`, launcher-only, zero new dependencies) — opt-in separate `tiny_http` listener (disabled by default, `127.0.0.1:5199` strictly loopback-only), QR + 6-digit PIN pairing only (no manual IP advertised), 256-bit `HttpOnly; SameSite=Strict` cookie auth, RFC 1918 IP allowlist, strict `Host`/`Origin`/`Sec-Fetch-Site` validation, 5-attempt PIN lockout, 64 KB streaming uploads capped at `bridge.maxFileMb` with strict filename sanitization, dedicated folder + Shelf/Clipboard integration, persistent `"Bridge ON"` indicator + one-click kill switch + auto-stop timer, and completed pre-enable security self-review.
- [x] Phase 10 complete: Drag-to-notch action zones extending Shelf (`src-tauri/src/file_drop.rs`, `shelf.rs`, `window.rs`, `src/modules/shelf/{dropModel.ts,imageConvert.ts,components/DropZones.tsx,components/ShelfSettings.tsx}`) — coordinate-aware OLE `Enter`/`Hover`/`Drop` with explicit `WS_EX_NOACTIVATE` restore on `DragLeave`/`Drop`, Keep on Shelf fallback, WebView2 `<canvas>` image conversion (`WebP`/`PNG`/`JPG`, non-clashing sibling files, zero new crates), `zip = "9"` archive creation, Copy Path, Windows `"openas"` Open With, and conditional Send to Phone when Bridge is ON.
- [x] Phase 11 complete: Per-monitor Wallpaper Changer (`src-tauri/src/providers/wallpaper.rs`, `src/core/palette.ts`, `src/core/appearance.ts`, `src/modules/wallpaper/`) — local folder scan with safe extension allowlist and path/symlink validation, cached on-demand `IShellItemImageFactory` thumbnails, `IDesktopWallpaper` per-monitor/all-monitor apply (with `SystemParametersInfoW` fallback), lazy `[data-scroll]` thumbnail grid, and `<canvas>` HSL contrast-clamped rim palette sync (`wallpaper.syncRim` drives only the animated outline gradient; island stays Rosé Pine and Windows theme/accent untouched).
- [x] Phase 12 complete: Antigravity Hook Approvals & Live Tool/Pet Reactions (`src-tauri/src/providers/agy_hooks.rs`, `activities/api.rs`, `antigravity.rs`, `bridge/{http.rs,ui.html}`, `src/core/petState.ts`, `src/modules/ai-agents/`) — fail-safe off-thread `POST 127.0.0.1:5199/agy/hook`, opt-in `~/.gemini/config/hooks.json` installer/backup/uninstaller + JSON preview + safe Test Card, snug sticky Rosé Pine notch Allow/Deny/CLI approval cards, optional Phone Bridge mirroring, and TwoCode-style contextual Desktop Pet reactions (`curious`, `typing`, `working`, `alert`).
- [x] Phase 13 complete: Multi-Agent Switcher (`src-tauri/src/providers/{antigravity,claude_code,codex,agy_hooks}.rs`, `src/modules/ai-agents/{common/useActiveAgent.ts,common/components/AgentsSettings.tsx,claude/ClaudeSettings.tsx,codex/*}`, `src/core/petState.ts`) — single active provider (`agents.activeProvider`: `antigravity` | `claude` | `codex`) + surface filter (`agents.surface`: `auto` | `cli` | `app`), unselected providers sleep at 0% CPU on a shared `Condvar`, Antigravity scans CLI + App + IDE folders, Claude Code reads `~/.claude/projects/` + OAuth quota with stale cache & strictly opt-in `~/.claude/settings.json` hooks sharing Phase 12 approvals, Codex reads `~/.codex/sessions/` rollouts read-only with stale rate-limit cache, all inside the single Rosé Pine AI Agents tab bar slot.
- [x] Phase 17 complete: Settings UI Audit, Overflow & Bug-Fix Pass + Maximized Compact Pill Suppression — fixed `<Button>` primary/danger icon alignment, `<Segmented />` `inline-flex` track sizing, `<Card>` block-to-block dividers & `overflow-x-clip`, `DevCockpitSettings` select overflow, `AppearancePage` pet sleep draft input, `WallpaperSettings`/`PhoneBridgeSettings` shared controls + Enter-to-commit, Rosé Pine tokens (`ShortcutRow`, `TitleBar`, `Chip`, `GithubSettings`), and kept live compact pills (music, AI agents) minimized to the `150×8` sliver whenever a maximized window is open.
- [x] Phase 14 complete (v1.0): Rebranded to **OyeNotch** (`v1.0.0`, `com.oyenotch.app`) with custom minimalist peeking-Oyen app/tray/Settings icons (`src-tauri/app-icon.svg`, `src/components/icons.tsx`, `src-tauri/icons/*`), custom orange tabby **Oyen** default pet coat (`src/assets/pet-skins/oyen.png` + Migration v3), full Settings/tray/Phone Bridge/manifest/locale rename, GPL-3.0 + upstream credits preserved (`HeyyCzer/windows-island` & `oneko` artists), and safe one-time legacy `%APPDATA%` migration.
- [x] Phase 15 complete: Adaptive Weather Tab (`src-tauri/src/providers/weather.rs`, `src/modules/weather/`, `src/dev/mock/weather.ts`) — launcher-only Rosé Pine `weather` module powered by keyless Open-Meteo over existing `ureq` with privacy-first manual city search (`weather.location`), 20-minute poll + `weather-cache.json` local cache, `°C`/`°F` unit toggle, and GPU-light Rosé Pine ambient weather animations (rain, snow, sun glow, lightning, clouds, starry night; `prefers-reduced-motion` guarded).
- [x] Phase 16 complete: Notch & Pill Size Presets (`src/core/settings.ts`, `src/core/appearance.ts`, `src/components/island/geometry.ts`, `IdleClock.tsx`, `Island.tsx`, `AppearancePage.tsx`) — 3-way `appearance.size` preset (`small` / `medium` / `large`, current = `medium`) scaling resting notch/pill, compact pill, pet sprite (`20`/`24`/`28px`) & roam range, and idle clock font (`13`/`15`/`17px`) proportionally while keeping expanded panels and the `150×8` maximized sliver unchanged.

---

## 10. Planned (Not Yet Built) — Proposed Settings & Defaults

> Everything in this section is **planned** for Phases 5–11 and is **not yet implemented**. Current-state tables in Sections 1–8 above reflect only what exists in the codebase today.

| Phase | Setting Key | Proposed Default | Options / Description | Desired / Notes |
| --- | --- | --- | --- | --- |
| Phase 7 | `gestures.scrollVolume` | `true` | Mouse wheel over collapsed notch adjusts system volume (suppresses hover-open while scrolling) | |
| Phase 7 | `gestures.scrollVolumeStep` | `4` | Volume change percentage per scroll tick (`2`, `4`, `5`, `10`) | |
| Phase 7 | `gestures.middleClickMedia` | `true` | Middle-click collapsed notch to play/pause via SMTC | |
| Phase 7 | `gestures.rightClickSettings` | `true` | Right-click collapsed notch opens a tiny 1-item Rosé Pine popover with **Open Settings** only (Alternative B; more items TBD at end of project) | |
| Phase 7 | `hud.volume` | `true` | Show Option C liquid-fill notch HUD (Iris `#c4a7e7`, Love `#eb6f92` muted + pet reaction / Option A fallback) on volume changes | |
| Phase 7 | `hud.brightness` | `true` | Show Option C liquid-fill notch HUD (Gold `#f6c177` + pet reaction / Option A fallback) on internal WMI brightness changes | |
| Phase 7 | `hud.durationMs` | `1500` | HUD auto-dismiss duration in ms (resets on repeated changes) | |
| Phase 8 | `context.enabled` | `true` | Enable privacy-safe foreground process watcher (process stem only, no window titles) | |
| Phase 8 | `context.rules` | Built-in defaults | Editable map of lowercase exe stems → `"dev"` \| `"media"` \| `"quiet"` | |
| Phase 8 | `context.keepPillWhenMaximized` | `{}` *(all OFF)* | Opt-in per-context toggles to keep the `28px` mini-view pill visible over maximized apps (default keeps plain `#000` `150×8` sliver + smart preselected tab) | |
| Phase 9 | `bridge.enabled` | `false` | Opt-in LAN Phone Bridge listener (separate from `127.0.0.1:5199`, off by default) | |
| Phase 9 | `bridge.port` | `5201` | Local TCP port for LAN Phone Bridge when enabled | |
| Phase 9 | `bridge.autoStopMinutes` | `15` | Auto-stop bridge listener after inactivity (`5`–`60` min) | |
| Phase 9 | `bridge.downloadDir` | `Downloads\MyIsland Bridge` | Dedicated incoming folder (files are never auto-opened or auto-executed) | |
| Phase 9 | `bridge.maxFileMb` | `50` | Maximum single upload size in MB | |
| Phase 10 | `shelf.actionZones` | `true` | Expand dragged files into action zones (Shelf, Convert, Zip, Copy Path, Open With, Send to Phone) | |
| Phase 10 | `shelf.imageConvertQuality` | `92` | Output quality (`1`–`100`) for WebP / JPG conversions | |
| Phase 11 | `wallpaper.folder` | `null` | Local image folder browsed in the Wallpaper Changer grid | |
| Phase 11 | `wallpaper.syncRim` | `false` | Extract contrast-safe palette from chosen wallpaper to drive animated rim gradient only | |
| Phase 11 | `wallpaper.extractedColors` | `null` | Cached `[hex1, hex2, hex3]` rim gradient stops from active wallpaper | |
| Phase 11 | `wallpaper.targetMonitor` | `"all"` | `"all"` or specific Windows monitor device path (`IDesktopWallpaper`) | |
| Backlog | `privacy.mediaIndicator` | *(Unscheduled)* | Low-priority mic/camera in-use dot via Windows `ConsentStore` registry | |
| Backlog | `hud.externalBrightnessDdc` | *(Unscheduled)* | Optional external monitor DDC/CI brightness polling/control (`Win32_Devices_Display`) | |
| Backlog | `hud.suppressNativeFlyout` | *(Unscheduled)* | Recorded idea only: experimental native Windows volume/brightness flyout suppression (not scheduled; Phase 7 leaves native flyout untouched) | |
| Phase 13 | `agents.activeProvider` | `"antigravity"` | Single active AI agent shown in tab bar & watched in background (`"antigravity"` \| `"claude"` \| `"codex"`), supporting App & CLI | |
| Phase 14 | *(OyeNotch v1.0 Rebrand)* | `"oyen"` | Rebrand app to **OyeNotch** with custom orange tabby `oyen.png` default pet coat right before v1.0 publish (after Phases 13, 15 & 16 are done) | |
| Phase 15 | `weather.*` | `°C`, manual city | Adaptive Weather tab with live Rosé Pine weather animations (rain, snow, sun glow, lightning, clouds, starry night) via zero-key Open-Meteo + `ureq` and local disk cache | |
| Phase 16 | `appearance.size` | `"medium"` | 3-preset resting notch/pill & compact size (`"small"` \| `"medium"` \| `"large"`, current = `"medium"`) with proportional pet sprite/roam & clock scaling; expanded panels and `150×8` maximized sliver unchanged | |
| Backlog | `pet.species` | `"cat"` *(Future updates)* | Multi-pet species support (dogs, penguins, etc.) using species-scoped horizontal pose maps on top of `petState.ts` | |
