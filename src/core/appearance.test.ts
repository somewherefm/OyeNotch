import { describe, expect, test } from "bun:test";
import { borderColors, GLASS_TINT_ALPHA, glassLevel, openedGlassTint } from "./appearance";
import { resolveTheme } from "./themes";

describe("frosted glass intensity", () => {
	test("maps off/subtle/moderate/strong to progressive translucency", () => {
		expect(openedGlassTint("off")).toBe("#000000");
		expect(GLASS_TINT_ALPHA.subtle).toBe(0.75); // 25% glass
		expect(GLASS_TINT_ALPHA.moderate).toBe(0.5); // 50% glass
		expect(GLASS_TINT_ALPHA.strong).toBe(0.25); // 75% glass
		expect(openedGlassTint("subtle")).toBe("rgba(25, 23, 36, 0.75)");
		expect(openedGlassTint("moderate")).toBe("rgba(25, 23, 36, 0.5)");
		expect(openedGlassTint("strong")).toBe("rgba(25, 23, 36, 0.25)");
	});

	test("tints frosted glass using the active notch theme base color", () => {
		const obsidian = resolveTheme("obsidian");
		expect(openedGlassTint("moderate", obsidian)).toBe("rgba(11, 11, 14, 0.5)");
		expect(openedGlassTint("strong", "nord")).toBe("rgba(46, 52, 64, 0.25)");
		expect(borderColors("theme", [], obsidian)).toEqual(obsidian.rim);
	});

	test("glassLevel falls back safely for legacy or unknown values", () => {
		expect(glassLevel("subtle")).toBe("subtle");
		expect(glassLevel("moderate")).toBe("moderate");
		expect(glassLevel("strong")).toBe("strong");
		expect(glassLevel(true)).toBe("off");
		expect(glassLevel("unknown")).toBe("off");
	});
});
