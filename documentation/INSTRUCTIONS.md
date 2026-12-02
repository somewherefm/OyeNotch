# Instructions & Customisation Workflow

This guide explains how to run, verify, and iteratively customise **MyIsland** without breaking existing features.

---

## 1. Prerequisites

- **OS:** Windows 10 or Windows 11 (Windows 11 required for native frosted glass; WebView2 Runtime required).
- **Bun:** Package manager & script runner (`bun install`).
- **Rust:** Toolchain pinned in `src-tauri/rust-toolchain.toml`.

---

## 2. Running Locally

| Command | What It Does | When to Use |
| --- | --- | --- |
| `bun run app:dev` | Launches the full Tauri desktop app with Vite HMR on `http://localhost:1420`. | Primary dev loop for testing real Windows overlay, glass, hotkeys, and providers. |
| `bun run dev` | Runs the frontend alone in a normal browser with mock providers (`src/dev/mock/`) and `DevTools`. | Rapid UI/theme iteration. Append `#settings` or `#pip` to preview those windows. |
| `bun run app:build:local` | Builds unsigned local installers (`tauri.nosign.conf.json`). | Packaging your personalised build for daily use. |

### Hot Reload vs. Rust Rebuilds
- **Instant HMR (no restart):** Edits in `src/**` (components, modules, `styles.css`, `appearance.ts`, `settings.ts`, `locales/*.json5`) hot-reload live inside the running Tauri window.
- **Automatic Incremental Recompile:** Edits in `src-tauri/src/**` trigger Cargo to rebuild and restart the Tauri process. Keep Rust changes scoped and infrequent during UI iteration.

---

## 3. Quality Checks (Run Before Committing)

Per [AGENTS.md](../AGENTS.md) and `.github/workflows/check.yml`, verify changes with:

```powershell
# Frontend lint (Biome — warnings fail)
bun run lint
# Auto-fix safe formatting/lint issues
bun run lint:fix

# Frontend type-check & production Vite bundle
bun run build

# Backend lint & unit tests (run inside src-tauri/ when Rust files change)
cd src-tauri
cargo clippy -- -D warnings
cargo test --lib
```

---

## 4. How to Customise Using `CUSTOMIZATION_SPEC.md`

[CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md) is your editable **source of truth** for the app's theme, fonts, colors, geometry, animations, modules, and shortcuts.

### Recommended Loop
1. Open [CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md) and edit the values you want to change (e.g., font family, accent color, new rim preset, spring stiffness, idle clock format, module defaults, or wishlist items).
2. Ask your AI assistant:
   > *"Check `documentation/CUSTOMIZATION_SPEC.md` and apply the changes I made to [section name]."*
3. Preview the change immediately via Tauri hot reload (`bun run app:dev`).
4. Confirm everything still works, run `bun run lint` & `bun run build`, and record the change in [CHANGELOG.md](./CHANGELOG.md).

---

## 5. Architecture Guardrails (Important Invariants)

Keep these rules in mind whenever modifying the UI or adding modules:

- **Click-Through Hit Testing (`data-hit`):** Interactive shell regions and bubbles MUST carry `data-hit` so `useHitRects.ts` reports them to `window.rs`. Without `data-hit`, clicks pass through to apps underneath.
- **Native Frosted Glass (`data-glass` + `<GlassProbes />`):** Any shape that should receive native Windows 11 blur behind it must have `data-glass` and render `<GlassProbes />` as direct children (and use `data-glass-off` during spin/non-rectangular animations).
- **Drag & Scroll Opt-Outs:**
  - Add `data-no-drag` to sliders, inputs, or interactive controls inside the island so pointer drags don't slide the island.
  - Add `data-scroll` to scrollable panels so mouse wheel scrolling doesn't switch island tabs.
- **Height Limit:** Keep expanded module heights `<= MAX_HEIGHT` (`560px` in `src/components/island/geometry.ts`) so shadows and spring overshoots stay inside `STRIP_HEIGHT` (`640px` in `src-tauri/src/window.rs` and `tauri.conf.json`).
- **Typed Locales:** Add new UI strings to `src/locales/en.json5` first — `vite-plugin-locales.ts` automatically regenerates `src/locales/keys.gen.ts` on HMR.
- **Settings Persistence:** New settings only need a `SettingDef<T>` in TypeScript (`src/core/settings.ts` or `src/modules/<name>/settings.ts`). The backend persists them automatically in `settings.json` without Rust edits.
- **Remappable Shortcuts:** Per `AGENTS.md`, any new feature that introduces a keybind MUST allow the user to remap it via `src/core/shortcuts.ts` and the Settings Shortcuts page.
- **Do Not Modify Unnecessarily:** Avoid changing dependency versions, build configs, or upstream `README.md` unless explicitly desired.
