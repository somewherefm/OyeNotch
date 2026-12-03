# MyIsland Development Changelog

All notable customisations made to this personalised version of **MyIsland** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), anchored on the upstream release from which customisation began.

---

## [Unreleased]

### Added
- Created the `documentation/` folder to track customisation goals, instructions, changelog, and editable design/feature specs.
- **Phase 2 — Typography (Local Nunito):**
  - Bundled variable **Nunito** (`wght 400..800`, SIL OFL 1.1) locally as `woff2` (`src/assets/fonts/nunito-latin.woff2` and `src/assets/fonts/nunito-latin-ext.woff2`, ~75 KB total, fully offline with no CDN).
  - Verified Nunito's OpenType `hmtx` & `HVAR` tables: all digits `0–9` share an identical `600`-unit advance width with zero variation delta across weights `400..800` (naturally tabular; no Quicksand fallback needed).
- **Phase 1 — Rosé Pine Theme, Glass Split, Outline & Shell Rework:**
  - Added the `"rosepine"` border preset (`#c4a7e7`, `#ebbcba`, `#9ccfd8`) in `src/core/appearance.ts` and localized it across `src/locales/{en,pt-BR,zh-CN}.json5`.
  - Added a one-time, versioned settings migration (`rosepine.migrationVersion = 1`) in `src-tauri/src/settings.rs` that backs up `settings.json` to `settings.json.bak` before updating the 5 Phase 1 appearance keys while preserving personal settings (`shortcut.module.clipboard`, `appearance.tabsPosition`, `appearance.idleClock`, etc.), backed by unit tests.
  - Added a reserved `24×24` idle pet slot (`data-pet-slot="idle"`) inside `src/components/IdleClock.tsx` alongside optional clock display for both styles.

### Changed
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
