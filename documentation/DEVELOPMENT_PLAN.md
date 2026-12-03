# MyIsland Development Plan

This document tracks the roadmap for transforming the upstream `windows-island` (`v0.5.3`) into a personalised Windows desktop companion.

> **Tip:** Edit this file freely to reprioritise phases, check off items, or add new ideas. Pair concrete design/feature choices with [CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md).

---

## Guiding Goals

1. **Cohesive Visual Identity:** Tailored dark/glass aesthetic, custom theme tokens, typography, and refined micro-interactions.
2. **Everyday Utility:** Streamline existing modules so the island stays calm at rest and immediately useful on glance or hover.
3. **Zero Regressions:** Maintain click-through reliability, fullscreen auto-hide, frosted glass tracking, and all upstream CI checks (`bun run lint`, `bun run build`, `cargo clippy`, `cargo test --lib`).

---

## Phase 0 — Baseline & Documentation

- [x] Inspect upstream architecture (Tauri v2 backend, React 19 frontend, Tailwind v4 tokens, Motion springs, 12 built-in modules, plugin SDK).
- [x] Create `documentation/` folder with project overview, plan, changelog, instructions, and editable specification (`CUSTOMIZATION_SPEC.md`).
- [x] Audit Antigravity local data, Windows APIs, and cross-module risks (`prompt.txt` Phase 0).

---

## Phase 1 — Visual Identity, Theme & Idle Experience (Completed)

- [x] **Rosé Pine Tokens & Settings Theme:** Updated `src/styles.css`, `SettingsApp.tsx`, `TitleBar.tsx`, `form.tsx`, `button.tsx`, `card.tsx`, and `settings.rs` background.
- [x] **Appearance Presets & Rims:** Added `"rosepine"` border preset (`#c4a7e7`, `#ebbcba`, `#9ccfd8`), defaulted `borderThickness: 1`, `animateBorder: true`, `glass: "moderate"`, and enabled the animated outline on both `dynamic` notch (no top edge line, ear-faded) and `windows` pill.
- [x] **Idle vs. Opened Glass Split:** Solid `#000` when collapsed/idle (native glass window hidden) and Rosé Pine `rgba(25, 23, 36, 0.65)` acrylic glass + Rosé Pine shadows when opened.
- [x] **Idle Shape & Reserved Pet Slot:** Thickened idle shapes (`dynamic: 176×28, r: 14, ear: 8`; `windows: 176×36, r: 18`) with a reserved `24×24` left pet container alongside `IdleClock`; auto-minimizes `dynamic` notch to plain `#000` `150×8` (no rim/glow) and uses click-only open (hover-out still closes) whenever any maximized window is open.
- [x] **One-Time Settings Migration:** Added versioned migration (`v1`) with `settings.json.bak` backup preserving user personal keys.

---

## Next Session Handoff Notes

- **Phase 2 (Typography — Completed):** Bundled local Nunito variable `woff2` (`latin` + `latin-ext`, `400..800`), verified naturally tabular numerals (`600` units across `0–9` with zero HVAR delta), replaced `"Inter"` in `src/styles.css`, tuned `IdleClock` to `15px` / `600`, and updated `ClockPanel` hero time to Nunito.
- **Phase 3 (Module Layout Cleanup — Completed):** Pinned tabs `ai-agents`, `clipboard`, `clock`, `music`, `monitor`; launcher-only `notifications`, `find`, `shelf`, `github`; `ask` & `hydration` disabled (source preserved); `activities` set to `backgroundOnly` (Option A: `volume`/`battery`/`bluetooth` default `false`, notification/monitor/HTTP API `:5199` popups active); `shortcuts.rs` gated on module enabled flags; Settings Migration v2 added.
- **Phase 4 (AI Agents — Antigravity CLI Only — Completed):** Removed Claude Code & Codex across frontend and Rust (verified `~/.claude/settings.json` clean with no hooks/statusLine pointing at MyIsland), decoupled `ClaudeIcon` into `src/modules/ask/`, removed `STATUSLINE_BRIDGE_FLAG` and returned `410 Gone` on `POST /claude/hook`, switched quota directly to `agy usage --json` (no Desktop app needed!) with `antigravity-quota.json` persistence and mandatory `"as of HH:MM"` stale badge while fetching/offline, added read-only Antigravity CLI (`agy`) live sessions/workspaces/model/tokens today, and reworked the single-provider panel to Rosé Pine.
- **Phase 5 (Developer Cockpit):** New `dev-cockpit` module using `GetExtendedTcpTable` (`Win32_NetworkManagement_IpHelper` + `Win32_Networking_WinSock`), `git status --porcelain=v2 --branch`, build watcher + HTTP API, and recent projects from `~/.gemini/antigravity-cli/history.jsonl` + `trustedWorkspaces`.
- **Phase 6 (Desktop Pet — Updated Plan):**
  - Build a lightweight, purpose-built `<DesktopPet />` stepped-frame state machine (do **not** import `oneko`'s cursor-chasing runtime or extra dependencies).
  - Adapt **all 24 `oneko` 256×128 sprite sheets** (8×4 grid of 32×32 frames) + create a **Rosé Pine** default coat, bundled locally in `src/assets/pet-skins/` (~180 KB total), with a coat/skin selector in Settings → Desktop Pet so users can switch coats live.
  - Preserve upstream skin artwork credits in `documentation/ABOUT.md` (crediting `0xdhrv/oneko`, `adryd325/oneko.js`, `oneko-swift`, and individual creators per `oneko/docs/skins.md`).
  - Once the 24 PNGs are extracted into `src/assets/pet-skins/`, remove the temporary `documentation/oneko/` clone so the workspace and `bun test` stay clean.
  - Behaviors: awake idle (sit, groom, yawn), Windows `GetLastInputInfo` idle sleep (`get_idle_ms` Rust command), music dance/bob, Antigravity working pose, notification/build alert reaction, editable time-aware speech bubbles, pause on fullscreen/hidden, `pointer-events: none` (zero layout shift or click stealing).

---

## Phase 2 — Existing Module Refinements

Refine the 12 built-in modules to match personal daily workflows:

- [ ] **Tab Bar & Launcher Defaults:** Customise default module ordering, pinned tabs, and which modules stay enabled by default (`src/core/settings.ts`, `src/modules/index.ts`).
- [ ] **Music & Media:** Refine compact pill layout, visualizer style, or expanded player controls (`src/modules/music/`).
- [ ] **AI Agents & Ask:** Tailor agent status display, compact indicators, or quick-ask ergonomics (`src/modules/ai-agents/`, `src/modules/ask/`).
- [ ] **Productivity Modules:** Tune Clock/Calendar, Clipboard, Shelf, Notifications, Monitor, GitHub, and Hydration panels as needed.

---

## Phase 3 — Custom Companion Features & Widgets

Add new personalised desktop companion capabilities (built-in modules in `src/modules/<name>/` or sandboxed plugins via `packages/plugin-sdk/`):

- [ ] *(Placeholder)* Define custom companion widgets (e.g., quick notes/scratchpad, focus/Pomodoro timer, weather glance, quick app/URL launcher, media/audio device switcher).
- [ ] Ensure any new feature with a global keybind exposes a user-configurable shortcut in `src/core/shortcuts.ts` and `src/settings/pages/ShortcutsPage.tsx`.
- [ ] Add Rust OS providers (`src-tauri/src/providers/`) only when native Windows APIs are required.

---

## Phase 4 — Verification, Polish & Packaging

- [ ] Run full frontend & backend verification (`bun run lint`, `bun run build`, `cargo clippy -- -D warnings`, `cargo test --lib`).
- [ ] Test multi-monitor placement, DPI scaling, fullscreen auto-hide, drag-and-drop, and frosted glass modes.
- [ ] Build local installer (`bun run app:build:local`) when ready for daily personal use.

---

## Notes & Ideas Backlog

*(Jot down rough ideas here before promoting them into a phase or into `CUSTOMIZATION_SPEC.md`.)*

- 
