import { describe, expect, test } from "bun:test";
import { cardPose, signedOffset, stepIndex } from "./carouselModel";

describe("vertical wallpaper carousel model", () => {
	test("clamps cleanly for small lists below wrap threshold", () => {
		expect(stepIndex(0, -1, 3)).toBe(0);
		expect(stepIndex(2, 1, 3)).toBe(2);
		expect(stepIndex(1, 1, 3)).toBe(2);
		expect(stepIndex(0, 1, 0)).toBe(0);
	});

	test("wraps seamlessly in both directions when 5+ wallpapers exist", () => {
		expect(stepIndex(0, -1, 7)).toBe(6);
		expect(stepIndex(6, 1, 7)).toBe(0);
		expect(stepIndex(2, -3, 7)).toBe(6);
	});

	test("computes shortest signed cyclic offsets without duplicate positions", () => {
		const offsets = Array.from({ length: 7 }, (_, i) => signedOffset(i, 0, 7));
		expect(offsets).toEqual([0, 1, 2, 3, -3, -2, -1]);
		expect(new Set(offsets).size).toBe(7);

		// Below wrap threshold, offsets stay strictly linear.
		expect(Array.from({ length: 3 }, (_, i) => signedOffset(i, 0, 3))).toEqual([0, 1, 2]);
	});

	test("produces symmetric wave poses and hides cards beyond ±2", () => {
		const center = cardPose(0);
		const prev1 = cardPose(-1);
		const next1 = cardPose(1);
		const prev2 = cardPose(-2);
		const next2 = cardPose(2);
		const far = cardPose(3);

		expect(center).toEqual({ y: 0, scale: 1, rotateX: 0, opacity: 1, zIndex: 30, visible: true });
		expect(prev1.y).toBe(-next1.y);
		expect(prev1.scale).toBe(next1.scale);
		expect(prev1.rotateX).toBe(-next1.rotateX);
		expect(prev1.zIndex).toBeGreaterThan(prev2.zIndex);
		expect(prev2.y).toBe(-next2.y);
		expect(prev2.visible).toBe(true);
		expect(far.visible).toBe(false);
		expect(far.opacity).toBe(0);
	});
});
