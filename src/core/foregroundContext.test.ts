import { describe, expect, it } from "bun:test";
import {
	DEFAULT_CONTEXT_RULES,
	DEFAULT_KEEP_PILL_MAXIMIZED,
	parseProcessList,
	preferredTabForContext,
	resolveForegroundContext,
	shouldKeepPillWhenMaximized,
} from "./foregroundContext";

describe("foregroundContext", () => {
	it("resolves default dev, media, quiet, and default processes", () => {
		expect(
			resolveForegroundContext({ enabled: true, fullscreen: false, process: "Code.exe", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("dev");
		expect(
			resolveForegroundContext({ enabled: true, fullscreen: false, process: "wt", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("dev");
		expect(
			resolveForegroundContext({ enabled: true, fullscreen: false, process: "spotify", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("media");
		expect(
			resolveForegroundContext({ enabled: true, fullscreen: false, process: "powerpnt", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("quiet");
		expect(
			resolveForegroundContext({ enabled: true, fullscreen: false, process: "notepad", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("default");
	});

	it("enforces disabled, fullscreen, and quiet precedence", () => {
		// Disabled always yields default.
		expect(
			resolveForegroundContext({ enabled: false, fullscreen: true, process: "code", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("default");

		// Fullscreen always yields quiet even when a dev app is in front.
		expect(
			resolveForegroundContext({ enabled: true, fullscreen: true, process: "code", rules: DEFAULT_CONTEXT_RULES }),
		).toBe("quiet");

		// Quiet wins over dev/media when the same process appears in both lists.
		const overlap = { dev: ["obs64", "code"], media: ["obs64"], quiet: ["obs64"] };
		expect(resolveForegroundContext({ enabled: true, fullscreen: false, process: "obs64", rules: overlap })).toBe(
			"quiet",
		);
	});

	it("normalizes and deduplicates editable process lists", () => {
		expect(parseProcessList(" Code.EXE, wt , agy.exe\ncode,  ,Cursor ")).toEqual(["code", "wt", "agy", "cursor"]);
	});

	it("applies Option 2 maximized behavior (plain sliver default, smart tab preselect, opt-in per-context pill)", () => {
		expect(preferredTabForContext("dev")).toBe("dev-cockpit");
		expect(preferredTabForContext("media")).toBe("music");
		expect(preferredTabForContext("quiet")).toBeNull();
		expect(preferredTabForContext("default")).toBeNull();

		// Default OFF for both dev and media.
		expect(shouldKeepPillWhenMaximized("dev", true, DEFAULT_KEEP_PILL_MAXIMIZED)).toBe(false);
		expect(shouldKeepPillWhenMaximized("media", true, DEFAULT_KEEP_PILL_MAXIMIZED)).toBe(false);

		// Per-context opt-in enables ONLY the selected context.
		expect(shouldKeepPillWhenMaximized("dev", true, { dev: true, media: false })).toBe(true);
		expect(shouldKeepPillWhenMaximized("media", true, { dev: true, media: false })).toBe(false);
		expect(shouldKeepPillWhenMaximized("quiet", true, { dev: true, media: true })).toBe(false);
		expect(shouldKeepPillWhenMaximized("dev", false, { dev: true, media: true })).toBe(false);
	});
});
