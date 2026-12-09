import type { AgentSnapshot } from "./types";

/**
 * Maximum `expandedSize.height` before `geometry.ts` clamps `height + tabBar`
 * (`46px`) against `MAX_HEIGHT` (`560px`).
 */
export const MAX_AGENTS_PANEL_HEIGHT = 514;

/**
 * Net vertical chrome eaten out of `expandedSize.height`:
 * `content.tsx` (`pt-3.5` 14 + `pb-4.5` 18) + `Tabs.tsx` (`h-7.5` 30 + `mb-2.5` 10) = 72px,
 * minus `v.tabBar` (44–46px added by `geometry.ts`) = 26–28px.
 */
const SHELL_OVERHEAD = 28;
const LIMIT_BAR_BASE_PX = 31;
const LIMIT_BAR_RESET_EXTRA_PX = 20;
const LIMIT_BAR_GAP_PX = 8;
const SESSION_ROW_PX = 30;
const APPROVAL_BLOCK_PX = 160; // 148px card + 12px gap-3

/**
 * Computes the expanded height for the AI Agents panel from actual rendered
 * LimitBar heights (with/without reset countdown lines), right-hand token card,
 * optional setup/approval cards, 30px session rows, and shell padding overhead.
 */
export function agentsExpandedHeight(
	snapshot: Pick<AgentSnapshot, "limits" | "quotaStale" | "quotaUpdatedAt" | "tokensToday" | "setup">,
	sessionCount: number,
	hasApproval: boolean,
	now: number,
): number {
	const hasStaleBadge = Boolean(snapshot.quotaStale && snapshot.quotaUpdatedAt != null);
	const showLimits = snapshot.limits.length > 0 && (!snapshot.quotaStale || hasStaleBadge);

	// Left AgentCard: py-3.5 (28) + header (22) + gap-2.5 (10) = 60px base.
	let leftCard = 60;
	if (showLimits) {
		const bars = snapshot.limits.reduce((sum, limit) => {
			const hasCountdown = Boolean(limit.resetsAt && limit.resetsAt > now);
			return sum + LIMIT_BAR_BASE_PX + (hasCountdown ? LIMIT_BAR_RESET_EXTRA_PX : 0);
		}, 0);
		leftCard += bars + Math.max(0, snapshot.limits.length - 1) * LIMIT_BAR_GAP_PX;
	} else {
		leftCard += 36;
	}
	if (snapshot.setup) {
		leftCard += (hasStaleBadge ? 36 : 68) + 10;
	}

	// Right TOKENS TODAY + Session Context Watcher card: base 248px, +18px when cacheWrite row is present.
	const rightCard = snapshot.tokensToday && snapshot.tokensToday.cacheWrite > 0 ? 266 : 248;
	const agentCard = Math.max(leftCard, rightCard);

	const approval = hasApproval ? APPROVAL_BLOCK_PX : 0;
	// Panel gap-3 (12) + NOW label & gap-1.5 (22) + session rows (30 each) + 4px bottom cushion.
	const nowSection = 12 + 22 + Math.max(1, sessionCount) * SESSION_ROW_PX + 4;

	return Math.min(MAX_AGENTS_PANEL_HEIGHT, SHELL_OVERHEAD + approval + agentCard + nowSection);
}
