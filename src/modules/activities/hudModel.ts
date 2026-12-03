/**
 * Pure classification and layout helpers for the Phase 7 Option C Rosé Pine
 * Volume & Brightness HUD (kept free of Vite-only imports so `bun test` can
 * test Option C → Option A fallback directly).
 */
import type { PetPose } from "../../core/petConfig";
import type { PetHudReactionKind } from "../../core/petState";
import type { Activity } from "./types";

export const HUD_COLORS = {
	volume: "#c4a7e7", // Rosé Pine Iris
	brightness: "#f6c177", // Rosé Pine Gold
	mute: "#eb6f92", // Rosé Pine Love
} as const;

export interface LevelHudDescriptor {
	kind: PetHudReactionKind;
	accent: string;
	progress: number;
	percent: number;
	muted: boolean;
	petPose: PetPose;
}

/** Classifies a `Style::Level` activity into its Rosé Pine HUD variant & pet reaction pose. */
export function classifyLevelHud(activity: Activity): LevelHudDescriptor {
	const rawProgress = Math.max(0, Math.min(1, activity.progress ?? 0));
	if (activity.source === "brightness" || activity.icon === "brightness") {
		return {
			kind: "brightness",
			accent: HUD_COLORS.brightness,
			progress: rawProgress,
			percent: Math.round(rawProgress * 100),
			muted: false,
			petPose: "yawn",
		};
	}
	const muted = activity.icon === "mute" || activity.color?.toLowerCase() === HUD_COLORS.mute;
	if (muted) {
		return {
			kind: "mute",
			accent: HUD_COLORS.mute,
			progress: 0,
			percent: 0,
			muted: true,
			petPose: "groom",
		};
	}
	return {
		kind: "volume",
		accent: HUD_COLORS.volume,
		progress: rawProgress,
		percent: Math.round(rawProgress * 100),
		muted: false,
		petPose: "alert",
	};
}

/**
 * Resolves Option C (liquid-fill bar + pet reaction) vs Option A fallback
 * (liquid-fill bar only) when `pet.enabled` is false.
 */
export function resolveHudLayout(petEnabled: boolean): { showPet: boolean; width: number } {
	return petEnabled ? { showPet: true, width: 304 } : { showPet: false, width: 276 };
}
