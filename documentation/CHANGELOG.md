# MyIsland Development Changelog

All notable customisations made to this personalised version of **MyIsland** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), anchored on the upstream release from which customisation began.

---

## [Unreleased]

### Added
- Created the `documentation/` folder to track customisation goals, instructions, changelog, and editable design/feature specs:
  - `documentation/ABOUT.md`
  - `documentation/DEVELOPMENT_PLAN.md`
  - `documentation/CHANGELOG.md`
  - `documentation/INSTRUCTIONS.md`
  - `documentation/CUSTOMIZATION_SPEC.md`

### Changed
- *(No application code modified yet.)*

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
