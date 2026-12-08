import type { ClipItem } from "./types";

export type ClipFilter = "all" | "pinned" | "url" | "color" | "image";

export type SmartClip =
	| { type: "color"; css: string; hex: string; rgb: string; isRgb: boolean }
	| { type: "url"; url: string; host: string }
	| { type: "email"; email: string }
	| { type: "json" }
	| { type: "path"; path: string }
	| { type: "code" }
	| { type: "plain" };

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([01](?:\.\d+)?|\.\d+))?\s*\)$/i;
const HSL_RE =
	/^hsla?\(\s*(\d{1,3}(?:\.\d+)?)\s*,\s*(\d{1,3}(?:\.\d+)?)%\s*,\s*(\d{1,3}(?:\.\d+)?)%(?:\s*,\s*([01](?:\.\d+)?|\.\d+))?\s*\)$/i;
const URL_RE = /^https?:\/\/[^\s]+$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const WIN_PATH_RE = /^(?:[a-z]:\\[^\r\n]+|\\\\[^\s\\]+\\[^\r\n]+)$/i;
const CODE_HINTS =
	/^(?:import |export |const |let |var |function |class |pub fn |fn |def |SELECT |INSERT |git |bun |npm |cargo |curl )/i;

/** Convert `#rgb` / `#rrggbb` / `#rrggbbaa` into `rgb(R, G, B)` (dropping alpha). */
export function hexToRgbString(hex: string): string | null {
	const match = hex.trim().match(HEX_RE);
	if (!match) return null;
	const raw = match[1];
	let r: number;
	let g: number;
	let b: number;
	if (raw.length === 3) {
		r = Number.parseInt(raw[0] + raw[0], 16);
		g = Number.parseInt(raw[1] + raw[1], 16);
		b = Number.parseInt(raw[2] + raw[2], 16);
	} else {
		r = Number.parseInt(raw.slice(0, 2), 16);
		g = Number.parseInt(raw.slice(2, 4), 16);
		b = Number.parseInt(raw.slice(4, 6), 16);
	}
	return `rgb(${r}, ${g}, ${b})`;
}

/** Convert 0..255 RGB channels into lowercase `#rrggbb`. */
export function rgbToHexString(r: number, g: number, b: number): string {
	const clamp = (n: number) =>
		Math.max(0, Math.min(255, Math.round(n)))
			.toString(16)
			.padStart(2, "0");
	return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function hslToRgb(h: number, sPct: number, lPct: number): [number, number, number] {
	const s = Math.max(0, Math.min(100, sPct)) / 100;
	const l = Math.max(0, Math.min(100, lPct)) / 100;
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const hp = (((h % 360) + 360) % 360) / 60;
	const x = c * (1 - Math.abs((hp % 2) - 1));
	let r1 = 0;
	let g1 = 0;
	let b1 = 0;
	if (hp < 1) [r1, g1, b1] = [c, x, 0];
	else if (hp < 2) [r1, g1, b1] = [x, c, 0];
	else if (hp < 3) [r1, g1, b1] = [0, c, x];
	else if (hp < 4) [r1, g1, b1] = [0, x, c];
	else if (hp < 5) [r1, g1, b1] = [x, 0, c];
	else [r1, g1, b1] = [c, 0, x];
	const m = l - c / 2;
	return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

/** Detect rich content types from a text clipboard entry. */
export function detectSmartClip(item: ClipItem): SmartClip {
	if (item.kind !== "text" || !item.preview) return { type: "plain" };
	const text = item.preview.trim();
	if (!text) return { type: "plain" };

	if (HEX_RE.test(text)) {
		const rgb = hexToRgbString(text);
		if (rgb) {
			const normalizedHex =
				text.length === 4
					? `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`.toLowerCase()
					: text.slice(0, 7).toLowerCase();
			return { type: "color", css: text, hex: normalizedHex, rgb, isRgb: false };
		}
	}

	const rgbMatch = text.match(RGB_RE);
	if (rgbMatch) {
		const [r, g, b] = [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
		if (r <= 255 && g <= 255 && b <= 255) {
			const hex = rgbToHexString(r, g, b);
			return { type: "color", css: text, hex, rgb: `rgb(${r}, ${g}, ${b})`, isRgb: true };
		}
	}

	const hslMatch = text.match(HSL_RE);
	if (hslMatch) {
		const [r, g, b] = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
		return { type: "color", css: text, hex: rgbToHexString(r, g, b), rgb: `rgb(${r}, ${g}, ${b})`, isRgb: false };
	}

	if (URL_RE.test(text)) {
		try {
			const parsed = new URL(text);
			return { type: "url", url: text, host: parsed.hostname.replace(/^www\./, "") };
		} catch {
			/* fall through */
		}
	}

	if (EMAIL_RE.test(text)) {
		return { type: "email", email: text };
	}

	if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
		try {
			JSON.parse(text);
			return { type: "json" };
		} catch {
			// Still treat truncated JSON previews (`chars > preview.length`) as JSON if they look structured.
			if ((item.chars ?? 0) > text.length && (text.startsWith('{"') || text.startsWith("[{"))) {
				return { type: "json" };
			}
		}
	}

	if (WIN_PATH_RE.test(text)) {
		return { type: "path", path: text };
	}

	if (CODE_HINTS.test(text)) {
		return { type: "code" };
	}

	return { type: "plain" };
}

/** Try pretty-printing a JSON string; returns null if invalid. */
export function prettyFormatJson(raw: string): string | null {
	try {
		return JSON.stringify(JSON.parse(raw), null, 2);
	} catch {
		return null;
	}
}

export function filterClips(items: ClipItem[], filter: ClipFilter, query: string): ClipItem[] {
	const q = query.trim().toLowerCase();
	return items.filter((item) => {
		const smart = detectSmartClip(item);
		if (filter === "pinned" && !item.pinned) return false;
		if (filter === "url" && smart.type !== "url") return false;
		if (filter === "color" && smart.type !== "color") return false;
		if (filter === "image" && item.kind !== "image") return false;
		if (!q) return true;
		const hay = [
			item.preview ?? "",
			item.source ?? "",
			...item.names,
			smart.type === "color" ? `${smart.hex} ${smart.rgb}` : "",
			smart.type === "url" ? smart.host : "",
		]
			.join(" ")
			.toLowerCase();
		return hay.includes(q);
	});
}
