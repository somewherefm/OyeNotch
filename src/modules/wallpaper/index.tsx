/**
 * Local Wallpaper Changer — per-monitor Windows wallpaper picker with optional
 * contrast-safe rim palette sync (launcher-only by default).
 * Backend: `src-tauri/src/providers/wallpaper.rs`.
 */
import { ImageIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import type { IslandModule, ModuleView } from "../../core/types";
import { WallpaperPanel } from "./components/WallpaperPanel";
import { WallpaperSettings } from "./components/WallpaperSettings";
import { WALLPAPER_PROVIDER, type WallpaperState } from "./types";

const WALLPAPER_ACCENT = "#c4a7e7";

export const wallpaperModule: IslandModule = {
	id: "wallpaper",
	title: "wallpaper.title",
	settingsIcon: <ImageIcon size={15} />,
	SettingsSection: WallpaperSettings,
	useView(): ModuleView {
		const state = useProvider<WallpaperState>(WALLPAPER_PROVIDER);
		const hasFolder = !!state?.folder;
		const multiMonitor = (state?.monitors.length ?? 0) > 1;

		return {
			active: false,
			priority: 0,
			accent: WALLPAPER_ACCENT,
			icon: <ImageIcon size={15} color={WALLPAPER_ACCENT} />,
			expanded: <WallpaperPanel state={state} />,
			expandedSize: hasFolder ? { width: 500, height: multiMonitor ? 426 : 396 } : { width: 500, height: 220 },
		};
	},
};
