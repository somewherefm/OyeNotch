import { describe, expect, test } from "bun:test";
import { detectSmartClip, filterClips, hexToRgbString, prettyFormatJson, rgbToHexString } from "./smart";
import type { ClipItem } from "./types";

function textClip(id: number, preview: string, opts: Partial<ClipItem> = {}): ClipItem {
	return {
		id,
		kind: "text",
		preview,
		chars: preview.length,
		thumb: null,
		width: null,
		height: null,
		path: null,
		names: [],
		screenshot: false,
		source: null,
		copiedAt: 1000 + id,
		quiet: false,
		pinned: false,
		...opts,
	};
}

describe("smart clipboard classification", () => {
	test("converts hex and rgb color codes accurately", () => {
		expect(hexToRgbString("#c4a7e7")).toBe("rgb(196, 167, 231)");
		expect(hexToRgbString("#f0a")).toBe("rgb(255, 0, 170)");
		expect(hexToRgbString("not-a-color")).toBeNull();
		expect(rgbToHexString(196, 167, 231)).toBe("#c4a7e7");
	});

	test("detects colors, URLs, JSON, paths, emails, and code", () => {
		expect(detectSmartClip(textClip(1, "#f6c177"))).toEqual({
			type: "color",
			css: "#f6c177",
			hex: "#f6c177",
			rgb: "rgb(246, 193, 119)",
			isRgb: false,
		});
		expect(detectSmartClip(textClip(2, "rgb(25, 23, 36)"))).toEqual({
			type: "color",
			css: "rgb(25, 23, 36)",
			hex: "#191724",
			rgb: "rgb(25, 23, 36)",
			isRgb: true,
		});
		expect(detectSmartClip(textClip(3, "https://github.com/somewherefm/OyeNotch"))).toEqual({
			type: "url",
			url: "https://github.com/somewherefm/OyeNotch",
			host: "github.com",
		});
		expect(detectSmartClip(textClip(4, '{"name":"OyeNotch"}'))).toEqual({ type: "json" });
		expect(detectSmartClip(textClip(5, String.raw`C:\Users\demo\Downloads\test.txt`))).toEqual({
			type: "path",
			path: String.raw`C:\Users\demo\Downloads\test.txt`,
		});
		expect(detectSmartClip(textClip(6, "dev@example.com"))).toEqual({ type: "email", email: "dev@example.com" });
		expect(detectSmartClip(textClip(7, "bun run build"))).toEqual({ type: "code" });
		expect(detectSmartClip(textClip(8, "just a normal note"))).toEqual({ type: "plain" });
	});

	test("pretty formats valid JSON and filters items by badge, pin, and query", () => {
		expect(prettyFormatJson('{"a":1}')).toBe('{\n  "a": 1\n}');
		expect(prettyFormatJson("{bad")).toBeNull();

		const items = [
			textClip(1, "#c4a7e7", { pinned: true }),
			textClip(2, "https://rosepinetheme.com"),
			textClip(3, "hello world"),
		];
		expect(filterClips(items, "pinned", "").map((i) => i.id)).toEqual([1]);
		expect(filterClips(items, "color", "").map((i) => i.id)).toEqual([1]);
		expect(filterClips(items, "url", "").map((i) => i.id)).toEqual([2]);
		expect(filterClips(items, "all", "196, 167").map((i) => i.id)).toEqual([1]);
	});
});
