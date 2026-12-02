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
| Primary UI Font Stack | `"Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif` | |
| OpenType Font Features | `"tnum" 1, "cv11" 1` (tabular numbers, single-story `a`) | |
| Glyph / System Icon Font (`--font-glyph`) | `"Segoe Fluent Icons", "Segoe MDL2 Assets", "Segoe UI Symbol", sans-serif` | |
| Inline Code / Mono Font | `Cascadia Code, Consolas, monospace` | |
| Idle Clock Typography | `14px`, weight `650`, tracking `0.01em`, `tabular-nums`, `HH:MM` (locale formatted) | |
| Tab Label Typography | `13px`, `font-semibold`, `max-w-32 truncate` | |
| Launcher Tile Label | `11.5px`, `font-semibold` | |

---

## 3. Theme & Color Tokens

Source: `src/styles.css`, `src/core/useGlass.ts`, `src/settings/SettingsApp.tsx`

### Core Surface & Text Tokens (`:root` / `@theme inline`)

| Token | Current Value | Usage | Desired / Notes |
| --- | --- | --- | --- |
| `--island` (`bg-island`) | `#000` | Main island & bubble solid background | |
| Glass Tint (`GLASS_TINT`) | `rgb(0 0 0 / 0.55)` | Overrides `--island` when Windows 11 frosted glass is enabled (`src/core/useGlass.ts`) | |
| `--text` (`text-text`) | `#f5f5f7` | Primary foreground text | |
| `--text-dim` (`text-text-dim`) | `rgba(245, 245, 247, 0.56)` | Secondary / muted text | |
| `--text-faint` (`text-text-faint`) | `rgba(245, 245, 247, 0.32)` | Subtle icons, placeholders, disabled hints | |
| `--hairline` (`border-hairline`) | `rgba(255, 255, 255, 0.07)` | Dividers and subtle card/input outlines | |
| `--card` (`bg-card`) | `rgba(255, 255, 255, 0.055)` | Elevated inner cards inside panels | |
| `--accent` (`text-accent` / `bg-accent`) | `#a0a4ff` | Global accent (locally overridden by music artwork color, etc.) | |
| `--color-danger` | `#ff6b63` | Error / destructive states | |
| `--color-ok` | `#34c759` | Active indicator dots, success states | |
| `--color-warn` | `#ffbd2e` | Warning states | |

### Settings & Auxiliary Window Backgrounds

| Surface | Current Value | Source File | Desired / Notes |
| --- | --- | --- | --- |
| Settings Window Base / Sidebar | `#0c0c10` (`Color(12, 12, 16, 255)`) | `src/styles.css`, `src-tauri/src/settings.rs` | |
| Settings Main Content Area | `#121217` | `src/settings/SettingsApp.tsx` | |
| Settings Card Surface | `bg-white/3.5` + `1px` `--hairline` inset | `src/components/ui/card.tsx` | |
| Form Focus Ring | `#d97757` | `src/components/ui/form.tsx` | |
| PiP Window Background | `#000` | `src/styles.css` | |
| Browser Preview Wallpaper | `radial-gradient(120% 90% at 80% 100%, #3b3a6b 0%, #16162a 55%, #0d0d17 100%)` | `src/styles.css` | |

### Shadows & Glow

| Element | Current Value | Source File | Desired / Notes |
| --- | --- | --- | --- |
| Resting Surface Shadow | `0 14px 34px -14px rgba(0,0,0,0.7)` | `src/components/island/Surface.tsx` | |
| Expanded Surface Shadow | `0 26px 60px -18px rgba(0,0,0,0.85), inset 0 -1px 0 rgba(255,255,255,0.06)` | `src/components/island/Surface.tsx` | |
| Bubble Shadow | `0 10px 24px -12px rgba(0,0,0,0.7)` | `src/components/island/Bubbles.tsx` | |
| Windows Rim Glow | `0 0 20px -2px <midRimColor>bb, 0 14px 34px -14px rgba(0,0,0,0.7)` | `src/components/island/Rim.tsx` | |

---

## 4. Appearance Defaults & Border Presets

Source: `src/core/settings.ts` (`appearanceSettings`), `src/core/appearance.ts`

### Default Appearance Settings

| Setting Key | Current Default | Available Options | Desired / Notes |
| --- | --- | --- | --- |
| `appearance.style` | `"dynamic"` | `"dynamic"` (top notch with ears) \| `"windows"` (floating pill) | |
| `appearance.tabsPosition` | `"bottom"` *(windows style)* | `"top"` \| `"bottom"` | |
| `appearance.border` | `"none"` | Preset ID below or `"custom"` | |
| `appearance.customColors` | `["#BF5AF2", "#64D2FF"]` | Any 2 hex colors | |
| `appearance.borderThickness` | `2` | `1` (thin) \| `2` (medium) \| `3` (thick) | |
| `appearance.animateBorder` | `false` | `true` \| `false` (spins conic gradient over `7s` linear) | |
| `appearance.glow` | `true` | `true` \| `false` | |
| `appearance.glass` | `"off"` | `"off"` \| `"subtle"` (`0px` extra blur) \| `"moderate"` (`10px`) \| `"strong"` (`24px`) | |
| `appearance.idleClock` | `true` | `true` \| `false` (floating pill resting clock) | |

### Built-in Border Presets (`BORDER_PRESETS`)

| Preset ID | Label | Gradient Stops | Desired / Notes |
| --- | --- | --- | --- |
| `none` | Classic (Hairline) | `[]` (`bg-white/9`, `1px`) | |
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
| Idle (`w × h`, radius, ear) | `150 × 8`, `r: 8`, `ear: 6` | `140 × 34`, `r: 17`, `ear: 0` (bare without clock: `110 × 30`, `r: 15`) | |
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
| Hover In / Out Delay | `110ms` in / `380ms` out (`1200ms` grace after tab resize) | |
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

## 7. Built-in Modules Inventory (All 12)

Registry order: `src/modules/index.ts`. Default pinned tab bar (`layoutSettings.pinned` in `src/core/settings.ts`):
`["music", "ai-agents", "ask", "notifications", "clipboard", "monitor", "clock"]`

| # | Module ID | Enabled by Default | Default Placement | Accent Color | Priority (Active) | Expanded Size (`w × h`) | Key Features & Ambient/Peek Behavior | Desired Action (`Keep` / `Customise` / `Disable`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `music` | Yes | Tab bar | Dynamic (artwork) | `50` playing / `10` paused | `560 × 176` | SMTC + Spotify/browsers, artwork, seek bar, visualizer, YouTube mirror & PiP pin, peeks on track change | |
| 2 | `ai-agents` | Yes | Tab bar | Claude `#D97757`, Codex `#8B9CFF`, Antigravity `#388BFD` | `90` waiting, `80` limitsReset, `70` done, `60` working | `620 × dynamic` | Live Claude Code / Codex / Antigravity sessions, usage limits, 7-day chart, inline permission prompts, peeks on events | |
| 3 | `ask` | Yes | Tab bar | `#D97757` | `60` while running | `560 × 150–340` | Headless `claude -p` chat, window screenshot capture, file/shelf attachments, global shortcut `Ctrl+Alt+Space` | |
| 4 | `find` | Yes | Launcher | `#FFD60A` | `0` | `540 × 108` | Offline Windows OCR screen search across monitors, highlights & moves mouse to matches, global shortcut `Ctrl+Alt+F` | |
| 5 | `notifications` | Yes | Tab bar (auto-hides if empty) | `#0A84FF` | `30` (unread `< 5m`) | `560 × dynamic` | Windows notification mirror (sparse package registration), history list, click to open app | |
| 6 | `activities` | Yes | Launcher (auto-hides if empty) | Per-activity color | Per-activity (`0–99`) | `560 × 104–272` | Volume level bar, battery/charger, Bluetooth headphones, localhost `:5199` HTTP API alerts & ongoing progress bars | |
| 7 | `shelf` | Yes | Launcher (auto-hides if empty) | `#64D2FF` | `0` | `560 × 154–254` | Drag-and-drop file/folder staging shelf (by reference), drag out via OLE, double-click open, send to Ask Claude | |
| 8 | `clipboard` | Yes | Tab bar (auto-hides if empty) | `#FFD60A` | `75` (3s copy flash) | `560 × dynamic` | Last 20 text/image/file items, screenshot hero peek (`20s`), drag out, save to shelf, ignores password managers | |
| 9 | `github` | Yes | Launcher | Default (`#fff`) | `0` | `560 × dynamic` | Followed repos (issues, PRs, commits, releases), optional left `ambient` counter bubble, GH CLI or Credential Manager auth | |
| 10 | `hydration` | **No** (`false`) | Launcher | `#45c4e6` | `65` when due | `560 × 128` | Interval water reminder timer, optional left `ambient` countdown bubble, forces expansion (`forceExpanded`) when due | |
| 11 | `monitor` | Yes | Tab bar | `#30D158` (net `#0A84FF`, warn `#FF9F0A`, crit `#FF453A`) | `0` | `560 × 132` | Live CPU, RAM, GPU, Network sparklines (1 min), optional left `ambient` CPU/RAM bubble, high-usage alerts | |
| 12 | `clock` | Yes | Tab bar | `#FF453A` | `55` (due event) | `560 × 214–236` | Clock + month calendar + Google Calendar & iCal feed sync, meeting reminders with optional chime & join links | |

---

## 8. Global Shortcuts, Plugins & Local API

- **Built-in Global Shortcuts (`src/core/shortcuts.ts`):**
  - `ask`: `Ctrl+Alt+Space` *(user-remappable)*
  - `find`: `Ctrl+Alt+F` *(user-remappable)*
  - Any module can also be bound via `module:<id>` in Settings → Shortcuts.
- **Sandboxed Plugins (`src/core/plugins/`, `packages/plugin-sdk/`):**
  - Supports external/dev plugins loaded via `plugin://` custom protocol with scoped permissions and SDK v1.
- **Local HTTP API (`src-tauri/src/providers/activities/api.rs`):**
  - `http://127.0.0.1:5199` (override via `DYNAMIC_ISLAND_PORT`): `POST /notify`, `POST /activity`, `DELETE /activity/{id}`, `GET /status`, `POST /claude/hook`.
- **Supported Locales (`src/locales/`):**
  - `en.json5` (reference — auto-generates `keys.gen.ts`), `pt-BR.json5`, `zh-CN.json5`.

---

## 9. My Customisation Requests (Edit Below)

Write your desired changes here and tell the assistant to apply them:

### Visual & Theme Changes
- 

### Font & Typography Changes
- 

### Idle / Compact / Expanded Layout & Animation Changes
- 

### Existing Module Tweaks
- 

### New Companion Features / Widgets to Build
- 
