import { describe, expect, test } from "bun:test";
import {
	clampToRimContrast,
	extractPaletteFromPixels,
	hexToHsl,
	RIM_MAX_LIGHTNESS,
	RIM_MAX_SATURATION,
	RIM_MIN_LIGHTNESS,
	RIM_MIN_SATURATION,
	resolveWallpaperRim,
} from "./palette";

function solidImage(r: number, g: number, b: number, w = 24, h = 16): Uint8ClampedArray {
	const buf = new Uint8ClampedArray(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		buf[i * 4] = r;
		buf[i * 4 + 1] = g;
		buf[i * 4 + 2] = b;
		buf[i * 4 + 3] = 255;
	}
	return buf;
}

function stripedImage(colors: [number, number, number][], w = 36, h = 18): Uint8ClampedArray {
	const buf = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const [r, g, b] = colors[Math.floor((x / w) * colors.length)];
			const o = (y * w + x) * 4;
			buf[o] = r;
			buf[o + 1] = g;
			buf[o + 2] = b;
			buf[o + 3] = 255;
		}
	}
	return buf;
}

function assertLegibleRimStops(stops: string[]) {
	expect(stops.length).toBeGreaterThanOrEqual(2);
	expect(stops.length).toBeLessThanOrEqual(3);
	for (const hex of stops) {
		const hsl = hexToHsl(hex);
		expect(hsl).not.toBeNull();
		const [, s, l] = hsl as [number, number, number];
		// Allow small 8-bit RGB quantization tolerance (~0.015).
		expect(l).toBeGreaterThanOrEqual(RIM_MIN_LIGHTNESS - 0.015);
		expect(l).toBeLessThanOrEqual(RIM_MAX_LIGHTNESS + 0.015);
		expect(s).toBeGreaterThanOrEqual(RIM_MIN_SATURATION - 0.02);
		expect(s).toBeLessThanOrEqual(RIM_MAX_SATURATION + 0.02);
	}
}

describe("wallpaper rim palette extraction", () => {
	test("produces legible contrast-safe stops for pure black images", () => {
		const stops = extractPaletteFromPixels(solidImage(0, 0, 0), 24, 16);
		assertLegibleRimStops(stops);
	});

	test("produces legible contrast-safe stops for pure white images", () => {
		const stops = extractPaletteFromPixels(solidImage(255, 255, 255), 24, 16);
		assertLegibleRimStops(stops);
	});

	test("lifts dark muddy images into the readable lightness and saturation window", () => {
		// Very dark muddy brown-olive
		const stops = extractPaletteFromPixels(solidImage(38, 32, 24), 24, 16);
		assertLegibleRimStops(stops);
	});

	test("clamps extreme dark and bright colors cleanly", () => {
		const darkClamped = hexToHsl(clampToRimContrast(20, 4, 30));
		const brightClamped = hexToHsl(clampToRimContrast(250, 240, 255));
		expect(darkClamped?.[2]).toBeGreaterThanOrEqual(RIM_MIN_LIGHTNESS - 0.015);
		expect(brightClamped?.[2]).toBeLessThanOrEqual(RIM_MAX_LIGHTNESS + 0.015);
	});

	test("extracts distinct hues from a colorful multi-zone wallpaper", () => {
		const buf = stripedImage([
			[20, 170, 210], // teal / cyan (~192 deg)
			[230, 80, 150], // rose / magenta (~332 deg)
			[240, 185, 65], // warm gold (~41 deg)
		]);
		const stops = extractPaletteFromPixels(buf, 36, 18);
		assertLegibleRimStops(stops);
		expect(new Set(stops).size).toBe(3);

		const hues = stops.map((s) => (hexToHsl(s) as [number, number, number])[0]);
		const hasCyan = hues.some((h) => h >= 170 && h <= 215);
		const hasMagenta = hues.some((h) => h >= 310 || h <= 10);
		const hasGold = hues.some((h) => h >= 25 && h <= 65);
		expect(hasCyan).toBe(true);
		expect(hasMagenta).toBe(true);
		expect(hasGold).toBe(true);
	});

	test("builds harmonious non-duplicate stops for monochromatic images", () => {
		const stops = extractPaletteFromPixels(solidImage(35, 95, 215), 24, 16);
		assertLegibleRimStops(stops);
		expect(new Set(stops).size).toBe(3);
	});

	test("resolves wallpaper rim stops only when sync is enabled and stops are valid", () => {
		const fallback = ["#c4a7e7", "#ebbcba", "#9ccfd8"];
		expect(resolveWallpaperRim(false, ["#ff88aa", "#88ddff"], fallback)).toEqual(fallback);
		expect(resolveWallpaperRim(true, ["#ff88aa", "#88ddff", "#f6c177"], fallback)).toEqual([
			"#ff88aa",
			"#88ddff",
			"#f6c177",
		]);
		expect(resolveWallpaperRim(true, ["not-a-color", "#ff88aa"], fallback)).toEqual(fallback);
		expect(resolveWallpaperRim(true, [], fallback)).toEqual(fallback);
	});
});
