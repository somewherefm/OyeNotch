import { useCallback } from "react";
import { providerAction, useProvider } from "../../../core/bridge";
import { type MessageKey, type Translate, useT } from "../../../core/i18n";
import { AntigravityIcon } from "../antigravity/AntigravityIcon";
import { CodexIcon } from "../codex/CodexIcon";
import type { ActiveAgentProvider } from "../settings";
import { ClaudeIcon } from "./ClaudeIcon";
import type {
	AgentDefinition,
	AgentSession,
	AgentSnapshot,
	AgentStatus,
	ApprovalDecision,
	HookInstallStatus,
	LiveToolState,
	PendingApproval,
	TokenUsage,
	UsageLimit,
} from "./types";

interface RawActivity {
	kind: string;
	arg?: string;
}

interface RawSession {
	id: string;
	project: string;
	cwd: string | null;
	status: Exclude<AgentStatus, "limitsReset">;
	activity: RawActivity | null;
	turnStartedAt: number | null;
	finishedAt: number | null;
	lastEventAt: number;
	model: string | null;
	contextUsed?: number | null;
	contextWindow?: number | null;
	contextPct?: number | null;
	contextCompactedAt?: number | null;
	summary: string | null;
	prompt: string | null;
}

/** Unified backend state published by `antigravity`, `claude`, and `codex` providers. */
export interface UnifiedAgentState {
	available: boolean;
	cliAvailable: boolean;
	cliRunning: boolean;
	exe?: string;
	defaultExe?: string;
	connected: boolean;
	fetching: boolean;
	error: string | null;
	limits: (UsageLimit & { window: string })[];
	quotaUpdatedAt: number | null;
	quotaStale: boolean;
	limitsResetAt: number | null;
	model: string | null;
	sessions: RawSession[];
	tokensToday: TokenUsage | null;
	pendingApprovals?: PendingApproval[];
	liveTool?: LiveToolState | null;
	hooks?: HookInstallStatus;
}

export function normalizeActiveProvider(raw: unknown): ActiveAgentProvider {
	if (raw === "claude" || raw === "codex") return raw;
	return "antigravity";
}

const openProject = (providerId: ActiveAgentProvider) => (session: AgentSession) => {
	if (session.cwd) void providerAction(providerId, "openProject", session.cwd).catch(console.error);
};

export const AGENT_META: Record<ActiveAgentProvider, Omit<AgentDefinition, "useAgent">> = {
	antigravity: {
		id: "antigravity",
		name: "Antigravity",
		color: "#c4a7e7",
		Icon: AntigravityIcon,
		openSession: openProject("antigravity"),
	},
	claude: {
		id: "claude",
		name: "Claude Code",
		color: "#ebbcba",
		Icon: ClaudeIcon,
		usageUrl: "https://claude.ai/settings/usage",
		openSession: openProject("claude"),
	},
	codex: {
		id: "codex",
		name: "Codex",
		color: "#9ccfd8",
		Icon: CodexIcon,
		usageUrl: "https://chatgpt.com/codex/settings/usage",
		openApp: () => providerAction("codex", "openApp"),
		openSession: openProject("codex"),
	},
};

/**
 * Reads ONLY the currently active provider (`antigravity` | `claude` | `codex`)
 * through one single `useProvider` subscription so unselected agents stay idle.
 */
export function useActiveAgent(activeId: ActiveAgentProvider): {
	agent: AgentDefinition;
	snapshot: AgentSnapshot;
} {
	const state = useProvider<UnifiedAgentState>(activeId);
	const t = useT();

	const refreshLimits = useCallback(() => {
		void providerAction(activeId, "refreshLimits").catch(() => {});
	}, [activeId]);

	const resolveApproval = useCallback(
		(id: string, decision: ApprovalDecision) => providerAction(activeId, "resolveApproval", { id, decision }),
		[activeId],
	);

	const meta = AGENT_META[activeId];
	const agent: AgentDefinition = { ...meta, useAgent: () => snapshot };

	if (!state) {
		const snapshot: AgentSnapshot = { available: false, sessions: [], limits: [] };
		return { agent, snapshot };
	}

	const windowLabel = (w: string) =>
		w === "5h"
			? t("antigravity.window.fiveHour")
			: w === "weekly"
				? t("antigravity.window.weekly")
				: t("antigravity.window.quota");

	const canShowLimits = state.connected || (state.quotaStale && state.quotaUpdatedAt != null);
	const limits: UsageLimit[] = canShowLimits
		? state.limits.map((l) => ({ ...l, label: `${l.label} · ${windowLabel(l.window)}` }))
		: [];

	const sessions: AgentSession[] = [
		...(state.limitsResetAt ? [limitsResetSession(t, state.limitsResetAt)] : []),
		...state.sessions.map((s) => ({
			id: s.id,
			title: s.project,
			status: s.status,
			activity: s.activity && describe(t, s.activity),
			turnStartedAt: s.turnStartedAt,
			finishedAt: s.finishedAt,
			lastEventAt: s.lastEventAt,
			model: s.model,
			contextUsed: s.contextUsed,
			contextWindow: s.contextWindow,
			contextPct: s.contextPct,
			contextCompactedAt: s.contextCompactedAt,
			summary: s.summary,
			prompt: s.prompt,
			cwd: s.cwd,
		})),
	];

	const limitsHint = buildLimitsHint(activeId, state, limits.length, t);
	const metricsHint = state.cliAvailable ? t("agents.noTokensToday") : t("agents.metricsUnavailable");

	const snapshot: AgentSnapshot = {
		available: state.available,
		sessions,
		limits,
		quotaStale: canShowLimits && state.quotaStale,
		quotaUpdatedAt: canShowLimits ? state.quotaUpdatedAt : null,
		limitsHint,
		refreshLimits,
		tokensToday: state.tokensToday ?? undefined,
		metricsHint,
		model: state.model,
		pendingApprovals: state.pendingApprovals ?? [],
		liveTool: state.liveTool ?? null,
		resolveApproval: activeId === "codex" ? undefined : resolveApproval,
	};

	return { agent, snapshot };
}

function buildLimitsHint(
	activeId: ActiveAgentProvider,
	state: UnifiedAgentState,
	limitCount: number,
	t: Translate,
): string | undefined {
	if (limitCount > 0) return undefined;
	if (activeId === "antigravity") {
		if (state.fetching) return t("antigravity.loadingQuota");
		if (state.error === "cli-not-found") return t("antigravity.cliNotFound");
		if (state.error === "service-unavailable") return t("antigravity.serviceUnavailable");
		return undefined;
	}
	if (activeId === "claude") {
		if (state.error === "no-oauth-token") return t("agents.claude.noToken");
		if (state.error === "service-unavailable") return t("agents.claude.quotaUnavailable");
		return undefined;
	}
	return t("agents.codex.noLimitsYet");
}

function limitsResetSession(t: Translate, at: number): AgentSession {
	return { id: `limits-reset-${at}`, title: t("agents.status.limitsReset"), status: "limitsReset", lastEventAt: at };
}

function describe(t: Translate, a: RawActivity) {
	const key = `activity.${a.kind}` as MessageKey;
	const text = t(key, { arg: a.arg ?? "" });
	return text === key ? (a.arg ?? a.kind) : text;
}
