import type { AgentSession } from "./types";

export const CONTEXT_WARN_PCT = 70;
export const CONTEXT_HIGH_PCT = 85;
export const COMPACTED_BADGE_MS = 15 * 60_000;
export const PINNED_CONTEXT_STORAGE_KEY = "agents.contextWatcher.pinnedSession";

export type ContextSeverity = "normal" | "warn" | "high";

/** Maps a context fill percentage into Rosé Pine severity bands (Iris → Gold → Love). */
export function contextSeverity(pct: number): ContextSeverity {
	if (pct >= CONTEXT_HIGH_PCT) return "high";
	if (pct >= CONTEXT_WARN_PCT) return "warn";
	return "normal";
}

/**
 * Selects which session the Context Watcher monitors:
 * 1. If the user pinned a specific session ID that is still in the list, return it (`pinned: true`).
 * 2. Otherwise auto-follow the highest-priority real session that has context telemetry
 *    (preferring active/working sessions, then most recent with `contextPct != null`,
 *    falling back to the first real session).
 */
export function selectWatchedSession(
	sessions: AgentSession[],
	pinnedSessionId: string | null,
): { session: AgentSession | null; pinned: boolean } {
	const real = sessions.filter((s) => s.status !== "limitsReset");
	if (pinnedSessionId) {
		const match = real.find((s) => s.id === pinnedSessionId);
		if (match) return { session: match, pinned: true };
	}
	const workingWithCtx = real.find((s) => (s.status === "working" || s.status === "waiting") && s.contextPct != null);
	if (workingWithCtx) return { session: workingWithCtx, pinned: false };

	const anyWithCtx = real.find((s) => s.contextPct != null);
	if (anyWithCtx) return { session: anyWithCtx, pinned: false };

	return { session: real[0] ?? null, pinned: false };
}

/** True when a recent auto-compaction drop was detected and the session is no longer in the red zone. */
export function isRecentlyCompacted(
	session: Pick<AgentSession, "contextCompactedAt" | "contextPct"> | null | undefined,
	now: number,
): boolean {
	if (!session?.contextCompactedAt) return false;
	if ((session.contextPct ?? 0) >= CONTEXT_HIGH_PCT) return false;
	const age = now - session.contextCompactedAt;
	return age >= 0 && age < COMPACTED_BADGE_MS;
}

/**
 * Stable activity key for the >=85% context warning peek. Includes `contextCompactedAt`
 * so a session that compacts and later climbs back to >=85% peeks again cleanly.
 */
export function highContextActivityKey(
	agentId: string,
	session: Pick<AgentSession, "id" | "contextCompactedAt">,
): string {
	return `high-context:${agentId}:${session.id}:${session.contextCompactedAt ?? 0}`;
}

/** Encodes/decodes the provider-scoped pinned session key stored in `usePersisted`. */
export function encodePinnedKey(providerId: string, sessionId: string): string {
	return `${providerId}:${sessionId}`;
}

export function decodePinnedSessionId(raw: string | null, providerId: string): string | null {
	if (!raw) return null;
	const prefix = `${providerId}:`;
	return raw.startsWith(prefix) ? raw.slice(prefix.length) : null;
}
