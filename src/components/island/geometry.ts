import type { Transition } from "motion/react";
import type { Appearance } from "../../core/appearance";
import type { IslandSize } from "../../core/settings";
import type { IslandMode, ModuleEntry } from "../../core/types";

export interface Geo {
	width: number;
	height: number;
	radius: number;
	ear: number;
}

/** Everything that differs between the two looks (see `IslandStyle`). */
export interface Variant {
	idle: Geo;
	bareIdle: Geo;
	compact: Geo;
	expanded: Geo;
	tabBar: number;
	/** Gap between the top of the screen and the island. */
	top: number;
	tabsAtBottom: boolean;
	shellSpring: Transition;
	expandSpring: Transition;
}

interface SizePreset {
	dynamicIdle: Geo;
	dynamicCompact: Geo;
	windowsIdle: Geo;
	windowsBareIdle: Geo;
	windowsCompact: Geo;
	petSize: number;
	contextPetSize: number;
	clockFontPx: number;
	dynamicRoamPx: number;
	windowsRoamPx: number;
}

/**
 * 3-preset resting & compact sizes (`medium` matches the canonical 208×28 / 208×36 shape).
 * Expanded panels (`MAX_HEIGHT = 560`) and the maximized `150×8` sliver stay unchanged.
 */
const SIZE_PRESETS: Record<IslandSize, SizePreset> = {
	small: {
		dynamicIdle: { width: 168, height: 24, radius: 12, ear: 7 },
		dynamicCompact: { width: 235, height: 32, radius: 16, ear: 9 },
		windowsIdle: { width: 168, height: 32, radius: 16, ear: 0 },
		windowsBareIdle: { width: 144, height: 30, radius: 15, ear: 0 },
		windowsCompact: { width: 235, height: 34, radius: 17, ear: 0 },
		petSize: 20,
		contextPetSize: 18,
		clockFontPx: 13,
		dynamicRoamPx: 52,
		windowsRoamPx: 40,
	},
	medium: {
		dynamicIdle: { width: 208, height: 28, radius: 14, ear: 8 },
		dynamicCompact: { width: 265, height: 38, radius: 19, ear: 10 },
		windowsIdle: { width: 208, height: 36, radius: 18, ear: 0 },
		windowsBareIdle: { width: 180, height: 34, radius: 17, ear: 0 },
		windowsCompact: { width: 265, height: 38, radius: 19, ear: 0 },
		petSize: 24,
		contextPetSize: 22,
		clockFontPx: 15,
		dynamicRoamPx: 70,
		windowsRoamPx: 56,
	},
	large: {
		dynamicIdle: { width: 248, height: 34, radius: 17, ear: 9 },
		dynamicCompact: { width: 300, height: 42, radius: 21, ear: 11 },
		windowsIdle: { width: 248, height: 40, radius: 20, ear: 0 },
		windowsBareIdle: { width: 216, height: 38, radius: 19, ear: 0 },
		windowsCompact: { width: 300, height: 42, radius: 21, ear: 0 },
		petSize: 28,
		contextPetSize: 24,
		clockFontPx: 17,
		dynamicRoamPx: 88,
		windowsRoamPx: 72,
	},
};

function presetOf(size: IslandSize | undefined): SizePreset {
	return SIZE_PRESETS[size ?? "medium"] ?? SIZE_PRESETS.medium;
}

/** Proportional pet sprite size, roam track, and idle clock font for a size preset. */
export function sizeMetrics(size: IslandSize | undefined, windows: boolean) {
	const p = presetOf(size);
	return {
		petSize: p.petSize,
		contextPetSize: p.contextPetSize,
		clockFontPx: p.clockFontPx,
		roamRangePx: windows ? p.windowsRoamPx : p.dynamicRoamPx,
	};
}

/** Original thin notch idle sliver, used when a maximized window is open on the monitor. */
const DYNAMIC_MINIMIZED_IDLE: Geo = { width: 150, height: 8, radius: 8, ear: 6 };

/**
 * Whether the dynamic notch should stay collapsed to the `150×8` sliver over a
 * maximized window. Persistent compact pills (music, ai-agents) stay tucked away,
 * while transient volume/brightness level HUDs (`activities` with `compact.background`)
 * pop out briefly so scrolling the sliver gives live visual feedback.
 */
export function isMinimizedSliver(
	windows: boolean,
	maximized: boolean,
	keepPillWhenMaximized: boolean,
	primary: ModuleEntry | undefined,
): boolean {
	if (windows || !maximized || keepPillWhenMaximized) return false;
	const isLevelHud = primary?.module.id === "activities" && !!primary.view.compact?.background;
	return !isLevelHud;
}

const DYNAMIC_BASE = {
	expanded: { width: 560, height: 190, radius: 32, ear: 14 },
	tabBar: 46,
	top: 0,
	tabsAtBottom: false,
	shellSpring: { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.9 },
	expandSpring: { type: "spring" as const, stiffness: 330, damping: 27, mass: 0.9 },
};

const WINDOWS_BASE = {
	expanded: { width: 560, height: 190, radius: 34, ear: 0 },
	tabBar: 44,
	top: 8,
	shellSpring: { type: "spring" as const, stiffness: 380, damping: 29, mass: 0.9 },
	expandSpring: { type: "spring" as const, stiffness: 300, damping: 20, mass: 0.9 },
};

/**
 * Tallest the island may grow (px). The window is `STRIP_HEIGHT` (640, see
 * `window.rs`) tall; the rest is room for the top gap, the shadow and the
 * spring's overshoot, so the bottom corners never get cut off.
 */
export const MAX_HEIGHT = 560;

export const BUBBLE = 38;
export const BUBBLE_GAP = 10;
/** Gap between ambient bubbles (px). */
const AMBIENT_GAP = 8;

export function variantOf(look: Appearance): Variant {
	const p = presetOf(look.size);
	if (look.style === "windows") {
		return {
			...WINDOWS_BASE,
			idle: p.windowsIdle,
			bareIdle: p.windowsBareIdle,
			compact: p.windowsCompact,
			tabsAtBottom: look.tabsPosition === "bottom",
		};
	}
	return {
		...DYNAMIC_BASE,
		idle: p.dynamicIdle,
		bareIdle: p.dynamicIdle,
		compact: p.dynamicCompact,
	};
}

/** The island's size and shape in a given mode. */
export function geometry(
	v: Variant,
	look: Appearance,
	mode: IslandMode,
	bigSize: { width: number; height: number } | undefined,
	primary: ModuleEntry | undefined,
	minimized = false,
): Geo {
	switch (mode) {
		case "hidden":
		case "swallowed":
		case "idle":
			if (look.style === "dynamic" && minimized) return DYNAMIC_MINIMIZED_IDLE;
			return look.style === "windows" && !look.idleClock ? v.bareIdle : v.idle;
		case "compact":
			if (look.style === "dynamic" && minimized) return DYNAMIC_MINIMIZED_IDLE;
			return { ...v.compact, width: primary?.view.compact?.width ?? v.compact.width };
		case "peek":
		case "expanded": {
			const size = bigSize ?? v.expanded;
			const extra = mode === "expanded" ? v.tabBar : 0;
			return { ...v.expanded, width: size.width, height: Math.min(size.height + extra, MAX_HEIGHT) };
		}
	}
}

/** Width taken by the ambient bubbles left of the island. */
export function ambientWidth(count: number) {
	return count ? BUBBLE_GAP + count * BUBBLE + (count - 1) * AMBIENT_GAP : 0;
}

/** CSS corner radii: the notch-like look hangs from the top, so only its bottom is round. */
export function cornerRadius(g: Geo, windows: boolean) {
	const top = windows ? g.radius : 0;
	return {
		borderTopLeftRadius: top,
		borderTopRightRadius: top,
		borderBottomLeftRadius: g.radius,
		borderBottomRightRadius: g.radius,
	};
}
