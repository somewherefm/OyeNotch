import { describe, expect, test } from "bun:test";
import type { Appearance } from "../../core/appearance";
import { geometry, isMinimizedSliver, MAX_HEIGHT, sizeMetrics, variantOf } from "./geometry";

const look = { style: "dynamic", size: "medium" } as Appearance;
const v = variantOf(look);

describe("geometry", () => {
	test("expanded island keeps the module's size plus the tab bar", () => {
		expect(geometry(v, look, "expanded", { width: 620, height: 300 }, undefined).height).toBe(300 + v.tabBar);
	});

	test("a module taller than the window is clamped so its corners stay visible", () => {
		// AI Agents with several agents, the usage chart and four sessions asks for 464 + tab bar.
		const g = geometry(v, look, "expanded", { width: 620, height: 900 }, undefined);
		expect(g.height).toBe(MAX_HEIGHT);
	});

	test("peek has no tab bar and is clamped too", () => {
		expect(geometry(v, look, "peek", { width: 560, height: 200 }, undefined).height).toBe(200);
		expect(geometry(v, look, "peek", { width: 560, height: 900 }, undefined).height).toBe(MAX_HEIGHT);
	});

	test("idle shapes reserve room for the desktop pet in both styles", () => {
		const dyn = geometry(v, look, "idle", undefined, undefined);
		expect(dyn).toEqual({ width: 208, height: 28, radius: 14, ear: 8 });

		const dynMin = geometry(v, look, "idle", undefined, undefined, true);
		expect(dynMin).toEqual({ width: 150, height: 8, radius: 8, ear: 6 });

		const winLook = { style: "windows", size: "medium", tabsPosition: "bottom", idleClock: true } as Appearance;
		const winV = variantOf(winLook);
		expect(geometry(winV, winLook, "idle", undefined, undefined)).toEqual({
			width: 208,
			height: 36,
			radius: 18,
			ear: 0,
		});

		const winBareLook = { style: "windows", size: "medium", tabsPosition: "bottom", idleClock: false } as Appearance;
		expect(geometry(winV, winBareLook, "idle", undefined, undefined)).toEqual({
			width: 180,
			height: 34,
			radius: 17,
			ear: 0,
		});
	});

	test("scales resting notch, pill, compact bar, and pet metrics across small, medium, and large presets", () => {
		const smallDyn = { style: "dynamic", size: "small" } as Appearance;
		const largeDyn = { style: "dynamic", size: "large" } as Appearance;
		expect(geometry(variantOf(smallDyn), smallDyn, "idle", undefined, undefined)).toEqual({
			width: 168,
			height: 24,
			radius: 12,
			ear: 7,
		});
		expect(geometry(variantOf(largeDyn), largeDyn, "idle", undefined, undefined)).toEqual({
			width: 248,
			height: 34,
			radius: 17,
			ear: 9,
		});
		// Maximized sliver remains unchanged across all presets.
		expect(geometry(variantOf(largeDyn), largeDyn, "idle", undefined, undefined, true)).toEqual({
			width: 150,
			height: 8,
			radius: 8,
			ear: 6,
		});

		const smallWin = { style: "windows", size: "small", tabsPosition: "bottom", idleClock: true } as Appearance;
		const largeWin = { style: "windows", size: "large", tabsPosition: "bottom", idleClock: false } as Appearance;
		expect(geometry(variantOf(smallWin), smallWin, "idle", undefined, undefined)).toEqual({
			width: 168,
			height: 32,
			radius: 16,
			ear: 0,
		});
		expect(geometry(variantOf(largeWin), largeWin, "idle", undefined, undefined)).toEqual({
			width: 216,
			height: 38,
			radius: 19,
			ear: 0,
		});

		expect(sizeMetrics("small", false).petSize).toBeLessThan(sizeMetrics("medium", false).petSize);
		expect(sizeMetrics("medium", false).petSize).toBeLessThan(sizeMetrics("large", false).petSize);
		expect(sizeMetrics("small", false).roamRangePx).toBeLessThan(sizeMetrics("large", false).roamRangePx);
	});

	test("keeps live compact pills (music, ai-agents) minimized to the thin sliver over maximized windows", () => {
		const fakeCompact = { view: { compact: { left: null, right: null, width: 310 } } } as never;
		expect(geometry(v, look, "compact", undefined, fakeCompact, false)).toEqual({
			width: 310,
			height: 38,
			radius: 19,
			ear: 10,
		});
		expect(geometry(v, look, "compact", undefined, fakeCompact, true)).toEqual({
			width: 150,
			height: 8,
			radius: 8,
			ear: 6,
		});
	});

	test("lets transient volume/brightness level HUD pop out over maximized windows", () => {
		const music = { module: { id: "music" }, view: { compact: { left: null, right: null } } } as never;
		const levelHud = {
			module: { id: "activities" },
			view: { compact: { background: true, left: null, right: null } },
		} as never;
		expect(isMinimizedSliver(false, true, false, music)).toBe(true);
		expect(isMinimizedSliver(false, true, false, levelHud)).toBe(false);
		expect(isMinimizedSliver(true, true, false, music)).toBe(false);
	});
});
