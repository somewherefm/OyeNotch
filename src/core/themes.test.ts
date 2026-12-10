import { describe, expect, test } from "bun:test";
import { DEFAULT_THEME_ID, hexToRgb, NOTCH_THEMES, resolveTheme, rgbaFromHex } from "./themes";

function luminance(hex: string): number {
	const channel = (v: number) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	const [r, g, b] = hexToRgb(hex);
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: string, b: string): number {
	const l1 = luminance(a);
	const l2 = luminance(b);
	const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
	return (hi + 0.05) / (lo + 0.05);
}

describe("full notch theme presets", () => {
	test("includes all 25 unique dark presets starting with Rosé Pine and Obsidian", () => {
		expect(NOTCH_THEMES).toHaveLength(25);
		const ids = new Set(NOTCH_THEMES.map((t) => t.id));
		expect(ids.size).toBe(25);
		expect(NOTCH_THEMES[0].id).toBe(DEFAULT_THEME_ID);
		expect(ids.has("rosepine-moon")).toBe(true);
		expect(ids.has("obsidian")).toBe(true);
		expect(ids.has("kanagawa")).toBe(true);
		expect(ids.has("everforest-dark")).toBe(true);
		expect(ids.has("solarized-dark")).toBe(true);
		expect(ids.has("github-dark")).toBe(true);
		expect(ids.has("tokyo-night")).toBe(true);
		expect(ids.has("catppuccin-mocha")).toBe(true);
	});

	test("every theme maintains high contrast across base and card backgrounds and valid dark bases", () => {
		for (const theme of NOTCH_THEMES) {
			expect(luminance(theme.colors.base)).toBeLessThan(0.08);
			expect(contrastRatio(theme.colors.text, theme.colors.base)).toBeGreaterThanOrEqual(6.5);
			expect(contrastRatio(theme.colors.text, theme.colors.card)).toBeGreaterThanOrEqual(6.0);
			expect(theme.rim.length).toBeGreaterThanOrEqual(2);
		}
	});

	test("resolveTheme and rgbaFromHex handle valid and fallback values cleanly", () => {
		expect(resolveTheme("nord").name).toBe("Nord");
		expect(resolveTheme("nonexistent").id).toBe(DEFAULT_THEME_ID);
		expect(rgbaFromHex("#191724", 0.5)).toBe("rgba(25, 23, 36, 0.5)");
		expect(rgbaFromHex("#0b0b0e", 0.25)).toBe("rgba(11, 11, 14, 0.25)");
	});
});
