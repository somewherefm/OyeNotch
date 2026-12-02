# About MyIsland

## Project Purpose

**MyIsland** is a personalised fork/customisation of **Dynamic Island for Windows** (`windows-island`), aimed at evolving the top-of-screen Dynamic Island overlay into a polished, tailored Windows desktop companion.

It keeps the core strengths of the original application — lightweight Tauri v2 + React 19 performance, click-through overlay windowing, native Windows 11 Direct2D frosted glass, and modular OS providers — while giving you a structured space to refine its visual identity, typography, motion, existing modules, and custom companion widgets incrementally.

## Original Creator & Upstream Attribution

This project is built directly on top of **Dynamic Island for Windows** created by **HeyyCzer**:

- **Original Creator:** [HeyyCzer](https://github.com/HeyyCzer)
- **Upstream Repository:** https://github.com/HeyyCzer/windows-island
- **Base Upstream Version:** `0.5.3`
- **Upstream Acknowledgements:**
  - Based on [Vorssaint](https://vorssaint.com).
  - Local HTTP API (`127.0.0.1:5199`) maintains compatibility with [Windows Island](https://github.com/PedroRuedas/Windows-Island) by PedroRuedas.

## License

This project retains the upstream license: **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)**. See [LICENSE](../LICENSE) in the repository root for full terms.

## Core Working Principles for This Custom Version

- **Work directly in the existing codebase** without rebuilding from scratch.
- **Preserve existing functionality** unless a feature is explicitly modified or disabled.
- **Keep upstream attribution intact** and avoid unnecessary dependency or build configuration churn.
- **Document every customisation** in [CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md) and [CHANGELOG.md](./CHANGELOG.md).
