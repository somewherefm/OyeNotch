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
- [ ] Review [CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md) and mark initial design/feature preferences.

---

## Phase 1 — Visual Identity, Theme & Idle Experience (HMR-Only)

Focus on instant-reload frontend styling, typography, and shell feel:

- [ ] **Typography & Palette:** Customise primary font stack, surface/card tokens, accent palette, and contrast tuning in `src/styles.css`.
- [ ] **Appearance Presets & Rims:** Add personalised border gradient presets, glow tuning, and glass tint adjustments in `src/core/appearance.ts` and `src/components/island/Rim.tsx`.
- [ ] **Idle State Polish:** Refine `IdleClock` (`src/components/IdleClock.tsx`) and resting pill dimensions/radii (`src/components/island/geometry.ts`) — e.g., date/greeting/status indicator if desired.
- [ ] **Motion & Feel:** Tune `shellSpring`, `expandSpring`, and `Surface` crossfade timings for the preferred responsiveness.
- [ ] **Settings UI Alignment:** Reflect any new appearance toggles cleanly in `src/settings/pages/AppearancePage.tsx` and `src/locales/en.json5`.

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
