# About OyeNotch

## Project Purpose

**OyeNotch** (`Oyen` + `Notch`) is a Rosé Pine Windows desktop notch companion built on top of **Dynamic Island for Windows** (`windows-island`), pairing a calm top-of-screen overlay with an animated orange tabby desktop pet (**Oyen**), AI coding agents, developer tools, LAN Phone Bridge, drag-to-notch actions, per-monitor wallpaper switcher, and live weather.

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

## Desktop Pet Sprite Credits (`src/assets/pet-skins/`)

OyeNotch bundles 26 pixel-art cat sprite sheets (`256 × 128`, 8×4 grid of 32×32 frames): our custom **Oyen** orange tabby default coat and **Rosé Pine** coat (palette-remapped on the classic `oneko` / `tora` layout) plus 24 coats adapted from [`0xdhrv/oneko`](https://github.com/0xdhrv/oneko) using the animation layout of [`adryd325/oneko.js`](https://github.com/adryd325/oneko.js) and original sheets sourced from [`oneko-swift`](https://github.com/oneko-swift/oneko-swift/tree/8cc42f0689c009ec53561d5022597fccd7469337/Resources). Artwork belongs to its original creators:

| Skin ID(s) | Original Credit / Source |
| --- | --- |
| `classic` | Masayuki Koba's original X11 `oneko`, via [`adryd325/oneko.js`](https://github.com/adryd325/oneko.js) |
| `tora` | Original X11 bitmaps from [`tie/oneko`](https://github.com/tie/oneko), assembled with transparency masks by `oneko-swift` |
| `catppuccin` | [`k01e-01/catppuccineko`](https://github.com/k01e-01/catppuccineko) (MIT, Catppuccin colors) |
| `maia`, `vaporwave` | [`kyrie25/spicetify-oneko`](https://github.com/kyrie25/spicetify-oneko) |
| `black`, `gray`, `calico`, `ghost`, `silver`, `spirit`, `valentine` | Community art from the [Oneko Source Database](https://github.com/tallypaws/oneko_db), as credited by `oneko-swift` |
| `ginger`, `sage`, `siamese`, `strawberry-milk`, `blue-frost`, `lavender`, `tuxedo`, `peach`, `honey`, `mocha`, `mint`, `midnight-blue` | Generated coat variants from `0xdhrv/oneko` preserving Classic silhouettes and frame layout (original artwork credits still apply) |
| `oyen` | Custom Oyen orange tabby default coat (`#ff9f45` warm orange, `#c95c16` tabby stripes from `tora`, `#ffe5bd` cream paws/chest, `#eb6f92` Love nose, `#9ccfd8` Foam Zz, `#f6c177` Gold sparks) |
| `rosepine` | Custom Rosé Pine palette adaptation (`#c4a7e7` Iris, `#ebbcba` Rose, `#eb6f92` Love, `#9ccfd8` Foam, `#f6c177` Gold) preserving the Classic/Lavender frame layout |

## Core Working Principles for This Custom Version

- **Work directly in the existing codebase** without rebuilding from scratch.
- **Preserve existing functionality** unless a feature is explicitly modified or disabled.
- **Keep upstream attribution intact** and avoid unnecessary dependency or build configuration churn.
- **Document every customisation** in [CUSTOMIZATION_SPEC.md](./CUSTOMIZATION_SPEC.md) and [CHANGELOG.md](./CHANGELOG.md).
