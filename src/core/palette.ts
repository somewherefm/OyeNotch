/**
 * Contrast-safe wallpaper palette extraction for the animated outline rim.
 *
 * Extracts 2–3 vibrant, well-separated stops from an image via `<canvas>`
 * downsampling and enforces HSL saturation/lightness bounds so rim stops stay
 * crisp and legible against both solid `#000` idle and `#191724` acrylic glass.
 * Pure pixel helpers have zero browser/Vite dependencies so `bun test` can
 * verify them directly.
 */

export const RIM_MIN_LIGHTNESS = 0.48;
export const RIM_MAX_LIGHTNESS = 0.82;
export const RIM_MIN_SATURATION = 0.36;
export const RIM_MAX_SATURATION = 0.86;

const HUE_BUCKETS = 24;
const SAMPLE_WIDTH = 48;
const SAMPLE_HEIGHT = 27;

/** Rosé Pine-harmonized luminous stops used when an image is pure black/white/gray. */
const MONOCHROME_FALLBACK = ["#c4a7e7", "#9ccfd8", "#ebbcba"];

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
	const rn = clamp01(r / 255);
	const gn = clamp01(g / 255);
	const bn = clamp01(b / 255);
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const delta = max - min;
	const l = (max + min) / 2;

	if (delta === 0) return [0, 0, l];

	const s = delta / (1 - Math.abs(2 * l - 1));
	let h = 0;
	if (max === rn) h = ((gn - bn) / delta) % 6;
	else if (max === gn) h = (bn - rn) / delta + 2;
	else h = (rn - gn) / delta + 4;
	h *= 60;
	if (h < 0) h += 360;
	return [h, clamp01(s), clamp01(l)];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	const hue = ((h % 360) + 360) % 360;
	const sat = clamp01(s);
	const lig = clamp01(l);
	const c = (1 - Math.abs(2 * lig - 1)) * sat;
	const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
	const m = lig - c / 2;

	let r = 0;
	let g = 0;
	let b = 0;
	if (hue < 60) [r, g, b] = [c, x, 0];
	else if (hue < 120) [r, g, b] = [x, c, 0];
	else if (hue < 180) [r, g, b] = [0, c, x];
	else if (hue < 240) [r, g, b] = [0, x, c];
	else if (hue < 300) [r, g, b] = [x, 0, c];
	else [r, g, b] = [c, 0, x];

	return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function rgbToHex(r: number, g: number, b: number): string {
	const hex = (v: number) =>
		Math.max(0, Math.min(255, Math.round(v)))
			.toString(16)
			.padStart(2, "0");
	return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function hexToHsl(hex: string): [number, number, number] | null {
	const clean = hex.trim().replace(/^#/, "");
	if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
	const r = Number.parseInt(clean.slice(0, 2), 16);
	const g = Number.parseInt(clean.slice(2, 4), 16);
	const b = Number.parseInt(clean.slice(4, 6), 16);
	return rgbToHsl(r, g, b);
}

/** Clamps any RGB color into the rim's contrast-safe HSL lightness & saturation window. */
export function clampToRimContrast(r: number, g: number, b: number): string {
	const [h, s, l] = rgbToHsl(r, g, b);
	const safeS = Math.min(RIM_MAX_SATURATION, Math.max(RIM_MIN_SATURATION, s));
	const safeL = Math.min(RIM_MAX_LIGHTNESS, Math.max(RIM_MIN_LIGHTNESS, l));
	const [rr, gg, bb] = hslToRgb(h, safeS, safeL);
	return rgbToHex(rr, gg, bb);
}

interface HueBucket {
	weight: number;
	hueSin: number;
	hueCos: number;
	satSum: number;
	lightSum: number;
}

/**
 * Extracts 2–3 vibrant, contrast-safe `#rrggbb` rim stops from raw RGBA pixels.
 * Pure black, pure white, or muddy/low-contrast images always resolve to legible
 * stops strictly within `[RIM_MIN_LIGHTNESS, RIM_MAX_LIGHTNESS]`.
 */
export function extractPaletteFromPixels(rgba: Uint8ClampedArray, width: number, height: number, count = 3): string[] {
	const target = Math.max(2, Math.min(3, count));
	const buckets: HueBucket[] = Array.from({ length: HUE_BUCKETS }, () => ({
		weight: 0,
		hueSin: 0,
		hueCos: 0,
		satSum: 0,
		lightSum: 0,
	}));

	const totalPixels = Math.min(width * height, Math.floor(rgba.length / 4));
	const step = Math.max(1, Math.floor(totalPixels / 2400));

	for (let i = 0; i < totalPixels; i += step) {
		const offset = i * 4;
		if (rgba[offset + 3] < 128) continue;

		const [h, s, l] = rgbToHsl(rgba[offset], rgba[offset + 1], rgba[offset + 2]);
		// Skip near-achromatic, crushed-black, or blown-white pixels from hue voting.
		if (s < 0.12 || l < 0.05 || l > 0.95) continue;

		const midtoneBonus = 1 - Math.abs(l - 0.52) * 0.75;
		const weight = (s * s + 0.12) * Math.max(0.2, midtoneBonus);
		const idx = Math.floor((h / 360) * HUE_BUCKETS) % HUE_BUCKETS;
		const rad = (h * Math.PI) / 180;
		const b = buckets[idx];
		b.weight += weight;
		b.hueSin += Math.sin(rad) * weight;
		b.hueCos += Math.cos(rad) * weight;
		b.satSum += s * weight;
		b.lightSum += l * weight;
	}

	const ranked = buckets
		.filter((b) => b.weight > 0)
		.map((b) => {
			let hue = (Math.atan2(b.hueSin, b.hueCos) * 180) / Math.PI;
			if (hue < 0) hue += 360;
			return {
				weight: b.weight,
				h: hue,
				s: b.satSum / b.weight,
				l: b.lightSum / b.weight,
			};
		})
		.sort((a, b) => b.weight - a.weight);

	if (ranked.length === 0) {
		return MONOCHROME_FALLBACK.slice(0, target);
	}

	const picked: typeof ranked = [];
	const pickWithGap = (minGapDeg: number) => {
		for (const cand of ranked) {
			if (picked.length >= target) break;
			if (picked.every((p) => hueDistance(p.h, cand.h) >= minGapDeg)) {
				picked.push(cand);
			}
		}
	};

	pickWithGap(42);
	if (picked.length < 2) pickWithGap(24);

	if (picked.length === 1) {
		// Monochromatic image: build a harmonious analogous trio around the dominant hue.
		const base = picked[0];
		const baseS = Math.min(RIM_MAX_SATURATION, Math.max(RIM_MIN_SATURATION, base.s));
		const baseL = Math.min(RIM_MAX_LIGHTNESS, Math.max(RIM_MIN_LIGHTNESS, base.l));
		const hues = [base.h, (base.h + 30) % 360, (base.h + 332) % 360];
		const lights = [
			baseL,
			Math.min(RIM_MAX_LIGHTNESS, Math.max(RIM_MIN_LIGHTNESS, baseL + 0.1)),
			Math.min(RIM_MAX_LIGHTNESS, Math.max(RIM_MIN_LIGHTNESS, baseL - 0.08)),
		];
		return hues.slice(0, target).map((h, i) => {
			const [r, g, b] = hslToRgb(h, baseS, lights[i]);
			return rgbToHex(r, g, b);
		});
	}

	return picked.slice(0, target).map((c) => {
		const [r, g, b] = hslToRgb(c.h, c.s, c.l);
		return clampToRimContrast(r, g, b);
	});
}

export const WALLPAPER_SYNC_RIM_KEY = "wallpaper.syncRim";
export const WALLPAPER_EXTRACTED_COLORS_KEY = "wallpaper.extractedColors";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Returns validated wallpaper rim stops when sync is enabled, otherwise `fallback`. */
export function resolveWallpaperRim(syncRim: boolean, extracted: unknown, fallback: string[]): string[] {
	if (syncRim && Array.isArray(extracted)) {
		const valid = extracted.filter((c): c is string => typeof c === "string" && HEX_COLOR_RE.test(c));
		if (valid.length >= 2) return valid.slice(0, 3);
	}
	return fallback;
}

/** Downsamples a data URL on an offscreen `<canvas>` and extracts 2–3 safe rim stops. */
export async function extractPaletteFromDataUrl(dataUrl: string): Promise<string[]> {
	const img = await loadImage(dataUrl);
	const canvas = document.createElement("canvas");
	canvas.width = SAMPLE_WIDTH;
	canvas.height = SAMPLE_HEIGHT;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return [...MONOCHROME_FALLBACK];

	ctx.drawImage(img, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
	const { data } = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
	return extractPaletteFromPixels(data, SAMPLE_WIDTH, SAMPLE_HEIGHT, 3);
}

function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error("Failed to decode wallpaper thumbnail"));
		img.src = src;
	});
}

function hueDistance(a: number, b: number): number {
	const diff = Math.abs(a - b) % 360;
	return diff > 180 ? 360 - diff : diff;
}

function clamp01(n: number): number {
	return Math.max(0, Math.min(1, n));
}
