/**
 * Island look: the visual style (`dynamic` / `windows`), full-notch theme preset,
 * the animated gradient rim, and the opened-state acrylic glass tint.
 */

import { useEffect } from "react";
import type { MessageKey } from "./i18n";
import { resolveWallpaperRim, WALLPAPER_EXTRACTED_COLORS_KEY, WALLPAPER_SYNC_RIM_KEY } from "./palette";
import {
	appearanceSettings,
	GLASS_LEVELS,
	type GlassLevel,
	ISLAND_SIZES,
	type IslandSize,
	type IslandStyle,
	readSetting,
	useSetting,
	useSettings,
} from "./settings";
import { applyDocumentTheme, type NotchTheme, resolveTheme, rgbaFromHex } from "./themes";

export interface BorderPreset {
	id: string;
	name: MessageKey;
	colors: string[];
}

/**
 * Rosé Pine surface tint alpha per frosted-glass intensity level:
 * - `subtle` (25% glass): 0.75 tint alpha
 * - `moderate` (50% glass): 0.50 tint alpha
 * - `strong` (75% glass): 0.25 tint alpha
 */
export const GLASS_TINT_ALPHA: Record<Exclude<GlassLevel, "off">, number> = {
	subtle: 0.75,
	moderate: 0.5,
	strong: 0.25,
};

/** Base surface tint applied to the island body ONLY when opened with glass enabled. */
export function openedGlassTint(level: GlassLevel, theme?: NotchTheme | string): string {
	if (level === "off") return "#000000";
	const resolved = typeof theme === "object" && theme ? theme : resolveTheme(theme);
	return rgbaFromHex(resolved.colors.base, GLASS_TINT_ALPHA[level]);
}

/** "none" is the classic, barely-there hairline. "theme" follows the active notch theme. */
export const BORDER_PRESETS: BorderPreset[] = [
	{ id: "none", name: "appearance.preset.none", colors: [] },
	{ id: "theme", name: "appearance.preset.matchTheme", colors: [] },
	{ id: "rosepine", name: "appearance.preset.rosepine", colors: ["#c4a7e7", "#ebbcba", "#9ccfd8"] },
	{ id: "intelligence", name: "appearance.preset.intelligence", colors: ["#0894FF", "#C959DD", "#FF2E54", "#FF9004"] },
	{ id: "aurora", name: "appearance.preset.aurora", colors: ["#7F5AF0", "#2CB1FF", "#2CFF9E"] },
	{ id: "sunset", name: "appearance.preset.sunset", colors: ["#FF5F6D", "#FFC371"] },
	{ id: "ocean", name: "appearance.preset.ocean", colors: ["#00C6FF", "#0072FF"] },
	{ id: "claude", name: "appearance.preset.claude", colors: ["#D97757", "#F2B880"] },
	{ id: "neon", name: "appearance.preset.neon", colors: ["#FF00CC", "#3333FF"] },
	{ id: "mono", name: "appearance.preset.mono", colors: ["#FFFFFF", "#6E6E73"] },
];

/** Colors offered for the custom two-color gradient (Rosé Pine first, plus vivid accents). */
export const PALETTE = [
	"#c4a7e7",
	"#ebbcba",
	"#9ccfd8",
	"#f6c177",
	"#eb6f92",
	"#31748f",
	"#30D158",
	"#0A84FF",
	"#FF9F0A",
	"#e0def4",
];

export const THICKNESSES = [1, 2, 3] as const;

export interface Appearance {
	style: IslandStyle;
	size: IslandSize;
	tabsPosition: "top" | "bottom";
	theme: NotchTheme;
	/** Gradient stops; empty = classic hairline. */
	rim: string[];
	thickness: number;
	animate: boolean;
	glow: boolean;
	/** Frosted glass: the desktop behind the island shows through, blurred. */
	glass: GlassLevel;
	idleClock: boolean;
}

export function borderColors(border: string, custom: string[], theme?: NotchTheme): string[] {
	if (border === "theme") return (theme ?? resolveTheme(undefined)).rim;
	if (border === "custom") return custom.length >= 2 ? custom.slice(0, 2) : ["#BF5AF2", "#64D2FF"];
	return BORDER_PRESETS.find((p) => p.id === border)?.colors ?? [];
}

export function islandSize(value: unknown): IslandSize {
	return ISLAND_SIZES.includes(value as IslandSize) ? (value as IslandSize) : "medium";
}

/** Syncs `--base`, `--card`, `--accent`, etc. to document `:root` whenever the active notch theme changes. */
export function useSyncTheme() {
	const themeId = useSetting(appearanceSettings.theme);
	const theme = resolveTheme(themeId);
	useEffect(() => {
		applyDocumentTheme(theme);
	}, [theme]);
	return theme;
}

export function useAppearance(): Appearance {
	const s = useSettings();
	const style = readSetting(s, appearanceSettings.style) === "windows" ? "windows" : "dynamic";
	const size = islandSize(readSetting(s, appearanceSettings.size));
	const tabsPosition = readSetting(s, appearanceSettings.tabsPosition) === "top" ? "top" : "bottom";
	const theme = resolveTheme(readSetting(s, appearanceSettings.theme));
	const presetRim = borderColors(
		readSetting(s, appearanceSettings.border),
		readSetting(s, appearanceSettings.customColors),
		theme,
	);
	const rim = resolveWallpaperRim(s[WALLPAPER_SYNC_RIM_KEY] === true, s[WALLPAPER_EXTRACTED_COLORS_KEY], presetRim);
	return {
		style,
		size,
		tabsPosition,
		theme,
		rim,
		thickness: Math.min(3, Math.max(1, Number(readSetting(s, appearanceSettings.thickness)) || 2)),
		animate: readSetting(s, appearanceSettings.animate),
		glow: readSetting(s, appearanceSettings.glow),
		glass: glassLevel(readSetting(s, appearanceSettings.glass)),
		idleClock: readSetting(s, appearanceSettings.idleClock),
	};
}

/** Anything else stored (an older on/off value) falls back to off. */
export function glassLevel(value: unknown): GlassLevel {
	return GLASS_LEVELS.includes(value as GlassLevel) ? (value as GlassLevel) : "off";
}

/** CSS for the rim: a conic gradient (first color repeated, so it can spin seamlessly). */
export function rimBackground(colors: string[]) {
	if (!colors.length) return undefined;
	const stops = colors.length === 1 ? [colors[0], colors[0]] : [...colors, colors[0]];
	return `conic-gradient(from var(--rim-angle), ${stops.join(", ")})`;
}

/** Swatch fill for a preset in the settings. */
export function swatchBackground(colors: string[]) {
	if (!colors.length) return "#000";
	if (colors.length === 1) return colors[0];
	return `linear-gradient(135deg, ${colors.join(", ")})`;
}
