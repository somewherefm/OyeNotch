import { describe, expect, it } from "bun:test";
import { classifyLevelHud, HUD_COLORS, resolveHudLayout } from "../modules/activities/hudModel";
import type { Activity } from "../modules/activities/types";
import { computeVolumeWheelDelta, createHoverOpenSuppressor, SCROLL_SUPPRESS_MS } from "./gestures";

const BASE_ACTIVITY: Activity = {
	id: "system.volume",
	title: "Volume",
	subtitle: null,
	caption: null,
	icon: "volume",
	image: null,
	color: HUD_COLORS.volume,
	progress: 0.65,
	expiresAt: 10_000,
	priority: 100,
	action: null,
	style: "level",
	expand: false,
	source: "volume",
	updatedAt: 1,
};

describe("gestures", () => {
	it("computes signed volume wheel steps and clamps step bounds", () => {
		// Scroll up raises volume; scroll down lowers volume.
		expect(computeVolumeWheelDelta(-100, 4)).toBe(0.04);
		expect(computeVolumeWheelDelta(100, 4)).toBe(-0.04);
		// Tiny trackpad jitter below threshold is ignored.
		expect(computeVolumeWheelDelta(-2, 4)).toBe(0);
		expect(computeVolumeWheelDelta(3.5, 4)).toBe(0);
		// Step % is clamped to 1..20%.
		expect(computeVolumeWheelDelta(-120, 0)).toBe(0.01);
		expect(computeVolumeWheelDelta(-120, 50)).toBe(0.2);
	});

	it("suppresses the 110ms hover-open with a sliding window during collapsed scroll", () => {
		const gate = createHoverOpenSuppressor();
		expect(gate.isSuppressed(1_000)).toBe(false);

		// First scroll tick blocks hover-open immediately for SCROLL_SUPPRESS_MS (700ms).
		gate.suppress(1_000);
		expect(gate.isSuppressed(1_050)).toBe(true);
		expect(gate.isSuppressed(1_000 + 110)).toBe(true); // past 110ms hover-in delay
		expect(gate.isSuppressed(1_000 + SCROLL_SUPPRESS_MS - 1)).toBe(true);

		// Another scroll tick slides the window further out.
		gate.suppress(1_500);
		expect(gate.isSuppressed(1_000 + SCROLL_SUPPRESS_MS + 100)).toBe(true);
		expect(gate.isSuppressed(1_500 + SCROLL_SUPPRESS_MS - 1)).toBe(true);
		expect(gate.isSuppressed(1_500 + SCROLL_SUPPRESS_MS)).toBe(false);
	});
});

describe("LevelHud Option C & Option A fallback", () => {
	it("classifies volume (Iris), brightness (Gold), and mute (Love) with matching pet poses", () => {
		const vol = classifyLevelHud(BASE_ACTIVITY);
		expect(vol.kind).toBe("volume");
		expect(vol.accent).toBe(HUD_COLORS.volume);
		expect(vol.percent).toBe(65);
		expect(vol.muted).toBe(false);
		expect(vol.petPose).toBe("alert");

		const muted = classifyLevelHud({ ...BASE_ACTIVITY, icon: "mute", color: HUD_COLORS.mute, progress: 0 });
		expect(muted.kind).toBe("mute");
		expect(muted.accent).toBe(HUD_COLORS.mute);
		expect(muted.muted).toBe(true);
		expect(muted.petPose).toBe("groom");

		const bright = classifyLevelHud({
			...BASE_ACTIVITY,
			id: "system.brightness",
			source: "brightness",
			icon: "brightness",
			color: HUD_COLORS.brightness,
			progress: 0.82,
		});
		expect(bright.kind).toBe("brightness");
		expect(bright.accent).toBe(HUD_COLORS.brightness);
		expect(bright.percent).toBe(82);
		expect(bright.muted).toBe(false);
		expect(bright.petPose).toBe("yawn");
	});

	it("falls back cleanly from Option C (pet on) to Option A (bar-only) when pet is disabled", () => {
		const optionC = resolveHudLayout(true);
		const optionA = resolveHudLayout(false);
		expect(optionC.showPet).toBe(true);
		expect(optionA.showPet).toBe(false);
		expect(optionA.width).toBeLessThan(optionC.width);
	});
});
