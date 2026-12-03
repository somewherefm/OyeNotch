/**
 * Idle-notch micro-gesture settings, Volume/Brightness HUD settings, and pure
 * testable helpers for wheel-volume clamping and sliding hover-open suppression.
 */
import type { SettingDef } from "./settings";

export const SCROLL_SUPPRESS_MS = 700;
export const MIN_WHEEL_DELTA = 4;

export const gestureSettings = {
	scrollVolume: {
		key: "gestures.scrollVolume",
		label: "gestures.scrollVolume.label",
		description: "gestures.scrollVolume.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	scrollVolumeStep: {
		key: "gestures.scrollVolumeStep",
		label: "gestures.scrollVolumeStep.label",
		description: "gestures.scrollVolumeStep.desc",
		default: 4,
	} satisfies SettingDef<number>,
	middleClickMedia: {
		key: "gestures.middleClickMedia",
		label: "gestures.middleClickMedia.label",
		description: "gestures.middleClickMedia.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	rightClickSettings: {
		key: "gestures.rightClickSettings",
		label: "gestures.rightClickSettings.label",
		description: "gestures.rightClickSettings.desc",
		default: true,
	} satisfies SettingDef<boolean>,
};

export const hudSettings = {
	volume: {
		key: "hud.volume",
		label: "hud.volume.label",
		description: "hud.volume.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	brightness: {
		key: "hud.brightness",
		label: "hud.brightness.label",
		description: "hud.brightness.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	durationMs: {
		key: "hud.durationMs",
		label: "hud.durationMs.label",
		description: "hud.durationMs.desc",
		default: 1500,
	} satisfies SettingDef<number>,
};

/**
 * Converts a DOM wheel `deltaY` into a signed master-volume scalar step
 * (`-0.20..+0.20`). Scroll up (`deltaY < 0`) raises volume; scroll down lowers it.
 */
export function computeVolumeWheelDelta(deltaY: number, stepPercent: number): number {
	if (!Number.isFinite(deltaY) || Math.abs(deltaY) < MIN_WHEEL_DELTA) return 0;
	const clampedStep = Math.max(1, Math.min(20, Math.round(Number.isFinite(stepPercent) ? stepPercent : 4)));
	return (deltaY < 0 ? 1 : -1) * (clampedStep / 100);
}

/**
 * Sliding-window suppressor that prevents collapsed-notch gestures (scrolling,
 * middle-click, right-click) from accidentally firing the 110ms hover-open timer.
 */
export interface HoverOpenSuppressor {
	suppress(nowMs: number, durationMs?: number): void;
	isSuppressed(nowMs: number): boolean;
	clear(): void;
}

export function createHoverOpenSuppressor(): HoverOpenSuppressor {
	let until = 0;
	return {
		suppress(nowMs: number, durationMs = SCROLL_SUPPRESS_MS) {
			until = Math.max(until, nowMs + Math.max(0, durationMs));
		},
		isSuppressed(nowMs: number) {
			return nowMs < until;
		},
		clear() {
			until = 0;
		},
	};
}
