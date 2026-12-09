import { providerAction, useProvider } from "../../../core/bridge";
import { type MessageKey, type Translate, useT } from "../../../core/i18n";
import type {
	AgentSession,
	AgentSnapshot,
	AgentStatus,
	ApprovalDecision,
	HookInstallStatus,
	LiveToolState,
	PendingApproval,
	TokenUsage,
	UsageLimit,
} from "../common/types";

interface CliActivity {
	kind: string;
	arg?: string;
}

interface RawCliSession {
	id: string;
	project: string;
	cwd: string | null;
	status: Exclude<AgentStatus, "limitsReset">;
	activity: CliActivity | null;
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

/** Mirrors the state published by `src-tauri/src/providers/antigravity.rs`. */
export interface AntigravityState {
	available: boolean;
	cliAvailable: boolean;
	cliRunning: boolean;
	/** The `agy.exe` path in use (the setting, running process, or `defaultExe`). */
	exe: string;
	defaultExe: string;
	connected: boolean;
	fetching: boolean;
	error: "cli-not-found" | "service-unavailable" | null;
	limits: (UsageLimit & { window: string })[];
	quotaUpdatedAt: number | null;
	quotaStale: boolean;
	limitsResetAt: number | null;
	model: string | null;
	sessions: RawCliSession[];
	tokensToday: TokenUsage | null;
	pendingApprovals?: PendingApproval[];
	liveTool?: LiveToolState | null;
	hooks?: HookInstallStatus;
}

export const PROVIDER = "antigravity";

const refreshLimits = () => void providerAction(PROVIDER, "refreshLimits").catch(() => {});
const resolveApproval = (id: string, decision: ApprovalDecision) =>
	providerAction(PROVIDER, "resolveApproval", { id, decision });

/** Antigravity CLI (`agy`) live quota, sessions, workspaces, model, and today's tokens. */
export function useAntigravity(): AgentSnapshot {
	const state = useProvider<AntigravityState>(PROVIDER);
	const t = useT();

	if (!state) return { available: false, sessions: [], limits: [] };

	const windowLabel = (w: string) =>
		w === "5h"
			? t("antigravity.window.fiveHour")
			: w === "weekly"
				? t("antigravity.window.weekly")
				: t("antigravity.window.quota");

	// Never show stale quota without an accompanying timestamp so the card always labels it "as of HH:MM".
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

	const limitsHint =
		state.fetching && limits.length === 0
			? t("antigravity.loadingQuota")
			: state.error === "cli-not-found"
				? t("antigravity.cliNotFound")
				: state.error === "service-unavailable"
					? t("antigravity.serviceUnavailable")
					: undefined;

	return {
		available: state.available,
		sessions,
		limits,
		quotaStale: canShowLimits && state.quotaStale,
		quotaUpdatedAt: canShowLimits ? state.quotaUpdatedAt : null,
		limitsHint,
		refreshLimits,
		tokensToday: state.tokensToday ?? undefined,
		metricsHint: state.cliAvailable ? t("antigravity.noTokensToday") : t("antigravity.metricsUnavailable"),
		model: state.model,
		pendingApprovals: state.pendingApprovals ?? [],
		liveTool: state.liveTool ?? null,
		resolveApproval,
	};
}

/** Pseudo-session so the island peeks when plan limits reset. */
function limitsResetSession(t: Translate, at: number): AgentSession {
	return { id: `limits-reset-${at}`, title: t("agents.status.limitsReset"), status: "limitsReset", lastEventAt: at };
}

function describe(t: Translate, a: CliActivity) {
	const key = `activity.${a.kind}` as MessageKey;
	const text = t(key, { arg: a.arg ?? "" });
	return text === key ? (a.arg ?? a.kind) : text;
}
