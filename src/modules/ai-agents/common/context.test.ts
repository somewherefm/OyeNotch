import { describe, expect, test } from "bun:test";
import {
	COMPACTED_BADGE_MS,
	contextSeverity,
	decodePinnedSessionId,
	encodePinnedKey,
	highContextActivityKey,
	isRecentlyCompacted,
	selectWatchedSession,
} from "./context";
import type { AgentSession } from "./types";

const NOW = 1_750_000_000_000;

function makeSession(overrides: Partial<AgentSession>): AgentSession {
	return {
		id: "s1",
		title: "OyeNotch",
		status: "idle",
		lastEventAt: NOW,
		...overrides,
	};
}

describe("AI context watcher helpers", () => {
	test("maps context percentages to Rosé Pine severity bands", () => {
		expect(contextSeverity(0)).toBe("normal");
		expect(contextSeverity(69.9)).toBe("normal");
		expect(contextSeverity(70)).toBe("warn");
		expect(contextSeverity(84.9)).toBe("warn");
		expect(contextSeverity(85)).toBe("high");
		expect(contextSeverity(100)).toBe("high");
	});

	test("prefers pinned session when present, otherwise follows active/working session with context", () => {
		const s1 = makeSession({ id: "s1", status: "working", contextPct: 42 });
		const s2 = makeSession({ id: "s2", status: "done", contextPct: 78 });
		const reset = makeSession({ id: "reset", status: "limitsReset" });

		expect(selectWatchedSession([reset, s1, s2], "s2")).toEqual({ session: s2, pinned: true });
		expect(selectWatchedSession([reset, s1, s2], "missing")).toEqual({ session: s1, pinned: false });
		expect(selectWatchedSession([reset, s2], null)).toEqual({ session: s2, pinned: false });
		expect(selectWatchedSession([reset], null)).toEqual({ session: null, pinned: false });
	});

	test("shows compacted badge only within window and below high-context threshold", () => {
		expect(isRecentlyCompacted({ contextCompactedAt: NOW - 60_000, contextPct: 24 }, NOW)).toBe(true);
		expect(isRecentlyCompacted({ contextCompactedAt: NOW - COMPACTED_BADGE_MS - 1, contextPct: 24 }, NOW)).toBe(false);
		expect(isRecentlyCompacted({ contextCompactedAt: NOW - 60_000, contextPct: 86 }, NOW)).toBe(false);
		expect(isRecentlyCompacted({ contextCompactedAt: null, contextPct: 24 }, NOW)).toBe(false);
	});

	test("re-arms high-context peek key after compaction and scopes pinned keys per provider", () => {
		const before = highContextActivityKey("antigravity", { id: "s1", contextCompactedAt: null });
		const after = highContextActivityKey("antigravity", { id: "s1", contextCompactedAt: NOW });
		expect(before).not.toBe(after);

		const encoded = encodePinnedKey("claude", "abc-123");
		expect(decodePinnedSessionId(encoded, "claude")).toBe("abc-123");
		expect(decodePinnedSessionId(encoded, "antigravity")).toBeNull();
	});
});
