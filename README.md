<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="120" alt="OyeNotch logo — Oyen the orange tabby peeking from the bottom" />

# OyeNotch

**A cozy, Rosé Pine Dynamic Island companion for Windows — starring Oyen, your pixel-art orange tabby cat.**

Live AI coding agents · Developer Cockpit · LAN Phone Bridge · Drag-to-Notch Actions · 3D Wave Wallpaper Switcher · Adaptive Weather · Tactile Micro-Gestures · Native Windows 11 Frosted Glass

[![Windows 10/11](https://img.shields.io/badge/Windows-10%20%2F%2011-c4a7e7?style=flat-square&logo=windows11&logoColor=191724)](https://github.com/somewherefm/OyeNotch)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2%20%2B%20Rust-f6c177?style=flat-square&logo=tauri&logoColor=191724)](https://tauri.app)
[![React 19](https://img.shields.io/badge/React-19%20%2B%20Tailwind%20v4-9ccfd8?style=flat-square&logo=react&logoColor=191724)](https://react.dev)
[![Theme](https://img.shields.io/badge/Theme-Ros%C3%A9%20Pine-ebbcba?style=flat-square)](https://rosepinetheme.com)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-eb6f92?style=flat-square)](./LICENSE)

<!-- Once you record your demo video/GIF, drop it in docs/demo.gif or embed a GitHub release video URL here:
<img src="docs/demo.gif" width="780" alt="OyeNotch demo" />
-->

</div>

---

## Why OyeNotch?

**OyeNotch** (*Oyen* + *Notch*) transforms the top edge of your Windows desktop into a calm, click-through companion bar that stays invisible when you're focused and springs open the instant you need it:

- **Calm at rest:** Crisp solid `#000` notch (or floating pill) with an animated Rosé Pine outline and **Oyen** hanging out inside.
- **Smart over maximized windows:** Automatically collapses into an ultra-thin `150×8` sliver (hiding live music/agent pills so your browser tabs and IDE titlebars are never covered) — click anytime to expand, and it hides completely during fullscreen games & videos.
- **Native frosted glass:** Expands into genuine Windows 11 Direct2D/Composition acrylic tinted in Rosé Pine (`#191724`), bundled with offline **Nunito** typography.
- **Privacy-first & lightweight:** Runs natively on Rust + Tauri v2 with zero cloud accounts required, zero telemetry, and opt-in networking.

---

## Highlights & Features

### 🐾 Oyen Desktop Pet (26 Coats & Live Reactions)
- **Default Oyen orange tabby coat** + **Rosé Pine** coat + **24 classic `oneko` coats**, all previewable live in **Settings → Appearance**.
- Roams horizontally across your notch when the idle clock is off (or stays cozy beside the clock when on).
- Reacts dynamically to your desktop: taps a mini keyboard while you type *(privacy-safe boolean activity only — zero keylogging)*, dances to music, alerts on builds/notifications, reacts to active AI coding tools, naps when you go idle, and shares customizable time-of-day speech bubbles.

### 🎨 Rosé Pine Aesthetics & Size Presets
- **Two styles:** Top-edge **Notch** or floating **Windows Island** pill with animated gradient outline (`Rosé Pine`, `Aurora`, `Sunset`, `Ocean`, `Apple Intelligence`, `Custom`, or auto-synced to your wallpaper!).
- **Three size presets (`Small` / `Medium` / `Large`):** Proportionally scales the resting notch/pill, pet sprite & roam range, and idle clock while keeping expanded panels and the `150×8` maximized sliver crisp.

### 🤖 Multi-Agent AI Switcher (Antigravity, Claude Code & Codex)
- Switch between **Antigravity**, **Claude Code**, and **OpenAI Codex** (CLI + App/IDE) in one clean tab-bar slot — unselected agents sleep at **0% CPU**.
- Live plan quota bars (with explicit stale cache timestamps when offline), active sessions, token totals, and one-click project opening.
- **Opt-in Fail-Safe Hooks & Approvals:** Approve or reject Antigravity / Claude Code tool calls right from a sleek notch notification card (or mirror them to your phone!). Automatically backs up your config and falls back cleanly to the terminal if OyeNotch is closed.

### 🛠️ Developer Cockpit
- **Live local dev ports** detected in-process (`GetExtendedTcpTable`), click to open in browser, confirm-before-stop, and **one-click LAN QR code sharing** for testing on your phone.
- **Active git status** (branch, dirty counts, ahead/behind), recent workspaces, lightweight build completion alerts, and user-defined local **Quick Actions**.

### 📱 Self-Hosted LAN Phone Bridge (AirDrop-Style)
- Opt-in local Wi-Fi bridge (off by default) with **QR + 6-digit PIN pairing**, `HttpOnly` cookie sessions, private RFC 1918 IP allowlist, and auto-stop inactivity timer.
- Send text/links straight to your PC clipboard, stream files up to your chosen size limit into `Downloads\OyeNotch Bridge` & Shelf, share PC files/text back to your phone, and even approve AI agent prompts remotely.

### 📂 Drag-to-Notch Action Zones & Shelf
- Drag files or folders onto the top of your screen to expand instant Rosé Pine drop zones:
  - **Keep on Shelf** (reference staging — drag back out into any app)
  - **Convert Image** (`WebP` / `PNG` / `JPG` locally, non-destructive)
  - **Create `.zip` Archive**
  - **Copy Path** / **Open With…** / **Send to Phone** (when Bridge is ON)

### 🖼️ Vertical 3D Wave Wallpaper Switcher
- Browse any local wallpaper folder in a silky vertical 3D wave carousel (scroll wheel, `↑↓`, `1–9`, `Enter` or click to apply).
- Supports per-monitor or all-monitor application via Windows `IDesktopWallpaper`, plus optional **Sync rim** that extracts contrast-safe gradient stops from your active wallpaper for the notch outline only.

### 🌦️ Adaptive Weather Tab
- Keyless **Open-Meteo** forecasts with privacy-first manual city search (no GPS or IP tracking) and local disk caching.
- Live GPU-light Rosé Pine ambient weather scenes inside the panel (Foam rain streaks, gentle snow, Gold sun glow, storm flashes, drifting clouds, twinkling night stars — paused when closed and respecting reduced motion).

### 🎚️ Tactile Micro-Gestures & Liquid-Fill HUD
- **Scroll wheel** over the collapsed notch → adjust system volume smoothly (without accidentally triggering hover-open).
- **Middle-click** → play/pause media via Windows SMTC.
- **Right-click** → instant Settings menu.
- **Rosé Pine Liquid-Fill HUD** for Volume & Laptop Brightness with live Oyen reactions.

### 🧩 Plus All Essential Everyday Modules
- **Music & YouTube PiP:** Works with Spotify, browsers, Apple Music, VLC — live visualizer, seek bar, and pop-out floating YouTube mini-player.
- **Clipboard History:** Last 20 text, image, screenshot, and file copies with drag-out support.
- **Clock & Calendar:** Live clock, month calendar, Google Calendar & iCal feed reminders.
- **System Monitor:** Live CPU, RAM, GPU, and Network sparklines + high-usage alerts.
- **Find on Screen (`Ctrl+Alt+F`):** Offline Windows OCR search across every monitor, including text inside images and videos.
- **Foreground-App Awareness:** Quiet mode for games/presentations, contextual dev/media mini-views, and smart tab preselection.
- **Windows Notifications & Sandboxed Plugins:** Notification history mirror + extensible plugin SDK (`docs/plugins/`).

---

## Installation

### Option 1 — Download Installer (Recommended)
1. Go to the **Releases** page of this repository.
2. Download **`OyeNotch_1.0.0_x64-setup.exe`** and run it (installs for your current user — no administrator rights required).
   - Prefer portable? Download **`OyeNotch_1.0.0_x64-portable.zip`**, unzip anywhere, and run `oyenotch.exe`.
3. Launch **OyeNotch** from your Start Menu. The peeking-Oyen icon will appear in your system tray!

> **Requirements:** Windows 10 (build 19041+) or Windows 11 with Microsoft Edge WebView2 Runtime (pre-installed on Windows 11).
>
> **Note on Windows SmartScreen:** Because OyeNotch is a free, community open-source app without a paid Authenticode code-signing certificate yet (see [CODE_SIGNING.md](./CODE_SIGNING.md)), Windows SmartScreen may show *"Windows protected your PC"* on first launch. Click **More info → Run anyway** — or inspect [`.github/workflows/release.yml`](./.github/workflows/release.yml) and build from source below.

### Option 2 — Build From Source

**Prerequisites:**
- [Bun](https://bun.sh) (`>= 1.2`)
- [Rust](https://rustup.rs) (`1.98`, see `src-tauri/rust-toolchain.toml`) + Visual Studio C++ Build Tools

```powershell
# 1. Clone the repository
git clone https://github.com/somewherefm/OyeNotch.git
cd OyeNotch

# 2. Install frontend dependencies
bun install

# 3. Run in development mode (hot reload)
bun run app:dev

# 4. Build standalone Windows release installers (NSIS + MSI)
bun run app:build:local
```

Your release builds will be created at:
- `src-tauri\target\release\oyenotch.exe`
- `src-tauri\target\release\bundle\nsis\OyeNotch_1.0.0_x64-setup.exe`
- `src-tauri\target\release\bundle\msi\OyeNotch_1.0.0_x64_en-US.msi`

---

## Quick-Start Guide

| Action | What it does |
| --- | --- |
| **Hover or Click notch** | Expands OyeNotch (over maximized windows, click the thin `150×8` sliver to expand) |
| **Scroll over collapsed notch** | Adjusts master system volume with the Rosé Pine liquid-fill HUD |
| **Middle-click collapsed notch** | Plays / pauses current media |
| **Right-click collapsed notch** | Opens quick **Settings** popover |
| **Drag files to top of screen** | Opens Drag-to-Notch Action Zones (Shelf, Convert, Zip, Copy Path, Open With, Send to Phone) |
| **Drag notch left / right** | Repositions horizontally along the top edge (optionally returns to center) |
| **Left-click tray icon** | Swallows OyeNotch into a black hole (hides it); click again to bring it back |
| **Right-click tray icon** | Settings, Start with Windows, Recenter, Hide/Show, Quit |
| **`Ctrl+Alt+F`** | Offline OCR **Find on Screen** across all monitors (remappable in Settings → Keyboard shortcuts) |

### Configuring Optional Features
- **Oyen & Look:** Open **Settings → Appearance** to pick notch/pill style, `Small` / `Medium` / `Large` size, animated border colors, frosted glass level, and any of the 26 cat coats.
- **AI Agents:** Open **Settings → Modules → AI Agents** to pick **Antigravity**, **Claude Code**, or **Codex**, and optionally install fail-safe live approval hooks.
- **Weather:** Open the launcher (`⊞`) → **Weather**, type your city, and press Enter.
- **Wallpapers:** Open the launcher (`⊞`) → **Wallpapers**, pick your local wallpaper folder, and toggle **Sync rim** if you want the notch outline to match your wallpaper.
- **Phone Bridge:** Open the launcher (`⊞`) → **Phone Bridge**, click **Start Bridge**, scan the QR code from your phone on the same Wi-Fi, and enter the 6-digit PIN.

---

## Development & Checks

Before opening a pull request or tagging a release, run the full check suite:

```powershell
# Frontend lint, type-check, build, and unit tests
bun run lint
bun run build
bun test src

# Backend clippy and unit tests
cd src-tauri
cargo clippy -- -D warnings
cargo test --lib
```

More project documentation lives in [`documentation/`](./documentation/):
- [About & Credits](./documentation/ABOUT.md)
- [Development Plan](./documentation/DEVELOPMENT_PLAN.md)
- [Customization Spec](./documentation/CUSTOMIZATION_SPEC.md)
- [Changelog](./documentation/CHANGELOG.md)
- [Plugin SDK Docs](./docs/plugins/README.md)

---

## Credits & License

**OyeNotch** is free and open-source software licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)**. See [LICENSE](./LICENSE) for full terms.

### Upstream & Community Attributions
- **Original Base Project:** Built on top of [**Dynamic Island for Windows (`windows-island`)**](https://github.com/HeyyCzer/windows-island) by [**HeyyCzer**](https://github.com/HeyyCzer) (`v0.5.3`, GPL-3.0-or-later).
- **Desktop Pet Artwork:** Built on the classic X11 `oneko` layout by **Masayuki Koba**, with 24 community coats adapted from [`0xdhrv/oneko`](https://github.com/0xdhrv/oneko), [`adryd325/oneko.js`](https://github.com/adryd325/oneko.js), and [`oneko-swift`](https://github.com/oneko-swift/oneko-swift). Full per-coat credits are listed in [documentation/ABOUT.md](./documentation/ABOUT.md).
- **Color Palette:** Inspired by [**Rosé Pine**](https://rosepinetheme.com).
- **Weather Forecasts:** Powered by keyless [**Open-Meteo**](https://open-meteo.com).
- **Typography:** Local variable [**Nunito**](https://fonts.google.com/specimen/Nunito) (SIL Open Font License 1.1).
