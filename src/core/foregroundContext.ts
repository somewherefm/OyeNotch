/**
 * Pure foreground-app awareness rules, settings definitions, and Option 2
 * maximized-window resolution helpers (process executable stem only — zero
 * window titles, zero Vite-only imports so `bun test` imports directly).
 */
import type { SettingDef } from "./settings";

export type ContextKind = "dev" | "media" | "quiet" | "default";

export interface ContextRules {
	dev: string[];
	media: string[];
	quiet: string[];
}

export interface KeepPillMap {
	dev: boolean;
	media: boolean;
}

export const DEFAULT_CONTEXT_RULES: ContextRules = {
	dev: [
		"code",
		"agy",
		"windowsterminal",
		"wt",
		"cursor",
		"idea64",
		"pwsh",
		"powershell",
		"cmd",
		"zed",
		"windsurf",
		"devenv",
		"rider64",
		"webstorm64",
	],
	media: ["spotify", "vlc", "mpv", "foobar2000", "musicbee", "applemusic"],
	quiet: ["powerpnt", "obs64", "zoom", "teams", "ms-teams", "potplayermini64"],
};

export const DEFAULT_KEEP_PILL_MAXIMIZED: KeepPillMap = {
	dev: false,
	media: false,
};

export const contextSettings = {
	enabled: {
		key: "context.enabled",
		label: "context.enabled.label",
		description: "context.enabled.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	rules: {
		key: "context.rules",
		label: "context.rules.label",
		description: "context.rules.desc",
		default: DEFAULT_CONTEXT_RULES,
	} satisfies SettingDef<ContextRules>,
	keepPillWhenMaximized: {
		key: "context.keepPillWhenMaximized",
		label: "context.keepPill.label",
		description: "context.keepPill.desc",
		default: DEFAULT_KEEP_PILL_MAXIMIZED,
	} satisfies SettingDef<KeepPillMap>,
};

/** Normalizes a process name to a clean lowercase executable stem without `.exe`. */
export function normalizeStem(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.replace(/\.exe$/i, "");
}

/** Parses a comma- or newline-separated user list of process names into unique stems. */
export function parseProcessList(raw: string): string[] {
	const seen = new Set<string>();
	for (const part of raw.split(/[,\r\n]+/)) {
		const stem = normalizeStem(part);
		if (stem) seen.add(stem);
	}
	return [...seen];
}

export function formatProcessList(list: readonly string[]): string {
	return list.join(", ");
}

/**
 * Resolves the active foreground context from a lowercase executable stem.
 * Precedence: disabled → `"default"`; fullscreen → `"quiet"`; then `quiet > dev > media > default`.
 */
export function resolveForegroundContext(input: {
	enabled: boolean;
	fullscreen: boolean;
	process: string;
	rules: Partial<ContextRules> | undefined;
}): ContextKind {
	if (!input.enabled) return "default";
	if (input.fullscreen) return "quiet";
	const stem = normalizeStem(input.process);
	if (!stem) return "default";

	const quiet = (input.rules?.quiet ?? DEFAULT_CONTEXT_RULES.quiet).map(normalizeStem);
	if (quiet.includes(stem)) return "quiet";

	const dev = (input.rules?.dev ?? DEFAULT_CONTEXT_RULES.dev).map(normalizeStem);
	if (dev.includes(stem)) return "dev";

	const media = (input.rules?.media ?? DEFAULT_CONTEXT_RULES.media).map(normalizeStem);
	if (media.includes(stem)) return "media";

	return "default";
}

/** Which tab click-open should preselect for the active foreground context (Option 2). */
export function preferredTabForContext(context: ContextKind): "dev-cockpit" | "music" | null {
	if (context === "dev") return "dev-cockpit";
	if (context === "media") return "music";
	return null;
}

/**
 * Option 2 maximized-window check: keeps the plain `150×8` sliver by default,
 * only showing the `28px` mini-view pill over maximized apps when the user
 * explicitly opted in for that specific context (`dev` or `media`).
 */
export function shouldKeepPillWhenMaximized(
	context: ContextKind,
	enabled: boolean,
	keepMap: Partial<KeepPillMap> | undefined,
): boolean {
	if (!enabled) return false;
	if (context === "dev") return keepMap?.dev === true;
	if (context === "media") return keepMap?.media === true;
	return false;
}
