import { WALLPAPER_EXTRACTED_COLORS_KEY, WALLPAPER_SYNC_RIM_KEY } from "../../core/palette";
import type { SettingDef } from "../../core/settings";

export const WALLPAPER_TRANSITIONS = ["circle", "fade", "slide", "none"] as const;
export type WallpaperTransition = (typeof WALLPAPER_TRANSITIONS)[number];

export const wallpaperSettings = {
	folder: {
		key: "wallpaper.folder",
		label: "wallpaper.settings.folder.label",
		description: "wallpaper.settings.folder.desc",
		default: "",
	} satisfies SettingDef<string>,
	transition: {
		key: "wallpaper.transition",
		label: "wallpaper.settings.transition.label",
		description: "wallpaper.settings.transition.desc",
		default: "circle" as WallpaperTransition,
	} satisfies SettingDef<WallpaperTransition>,
	syncRim: {
		key: WALLPAPER_SYNC_RIM_KEY,
		label: "wallpaper.settings.syncRim.label",
		description: "wallpaper.settings.syncRim.desc",
		default: false,
	} satisfies SettingDef<boolean>,
	extractedColors: {
		key: WALLPAPER_EXTRACTED_COLORS_KEY,
		label: "wallpaper.settings.extractedColors.label",
		default: [] as string[],
	} satisfies SettingDef<string[]>,
	targetMonitor: {
		key: "wallpaper.targetMonitor",
		label: "wallpaper.settings.targetMonitor.label",
		description: "wallpaper.settings.targetMonitor.desc",
		default: "all",
	} satisfies SettingDef<string>,
};
