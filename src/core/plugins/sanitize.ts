/**
 * Pure helper functions shared between the plugin host and `bun test`.
 * Keep free of Vite (`import.meta.glob`) and DOM imports.
 */

/** Normalizes `agents.activeProvider` and returns a sanitized plugin-safe snapshot without raw prompts or paths. */
export function sanitizeAgentsProviderState(
	provider: string,
	raw: Record<string, unknown> | undefined,
): Record<string, unknown> {
	const sessions = Array.isArray(raw?.sessions)
		? raw.sessions.map((s) => {
				const item = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
				return {
					id: item.id ?? null,
					project: item.project ?? null,
					status: item.status ?? null,
					turnStartedAt: item.turnStartedAt ?? null,
					finishedAt: item.finishedAt ?? null,
					lastEventAt: item.lastEventAt ?? null,
					model: item.model ?? null,
					contextUsed: item.contextUsed ?? null,
					contextWindow: item.contextWindow ?? null,
					contextPct: item.contextPct ?? null,
					contextCompactedAt: item.contextCompactedAt ?? null,
				};
			})
		: [];
	const pending = Array.isArray(raw?.pendingApprovals) ? raw.pendingApprovals.length : 0;
	return {
		provider,
		available: raw?.available === true,
		cliRunning: raw?.cliRunning === true,
		connected: raw?.connected === true,
		fetching: raw?.fetching === true,
		model: raw?.model ?? null,
		limits: Array.isArray(raw?.limits) ? raw.limits : [],
		quotaUpdatedAt: raw?.quotaUpdatedAt ?? null,
		quotaStale: raw?.quotaStale === true,
		limitsResetAt: raw?.limitsResetAt ?? null,
		tokensToday: raw?.tokensToday ?? null,
		sessions,
		pendingApprovalCount: pending,
	};
}
