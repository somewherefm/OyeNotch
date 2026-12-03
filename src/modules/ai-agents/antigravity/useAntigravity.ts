import { providerAction, useProvider } from "../../../core/bridge";
import { type MessageKey, type Translate, useT } from "../../../core/i18n";
import type { AgentSession, AgentSnapshot, AgentStatus, TokenUsage, UsageLimit } from "../common/types";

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
	summary: string | null;
	prompt: string | null;
}

/** Mirrors the state published by `src-tauri/src/providers/antigravity.rs`. */
export interface AntigravityState {
	available: boolean;
	desktopAvailable: boolean;
	cliAvailable: boolean;
	cliRunning: boolean;
	/** The Desktop exe in use (the setting, else `defaultExe`). */
	exe: string;
	defaultExe: string;
	connected: boolean;
	error: "not-running" | "service-unavailable" | null;
	limits: (UsageLimit & { window: string })[];
	quotaUpdatedAt: number | null;
	quotaStale: boolean;
	limitsResetAt: number | null;
	model: string | null;
	sessions: RawCliSession[];
	tokensToday: TokenUsage | null;
}

export const PROVIDER = "antigravity";

const launch = () => providerAction(PROVIDER, "launch");
const refreshLimits = () => void providerAction(PROVIDER, "refreshLimits").catch(() => {});

/** Combined Antigravity Desktop quota + live Antigravity CLI (`agy`) sessions and tokens. */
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
			summary: s.summary,
			prompt: s.prompt,
			cwd: s.cwd,
		})),
	];

	const setup =
		state.error === "not-running" && state.desktopAvailable
			? {
					message: state.quotaStale ? t("antigravity.notRunningStale") : t("antigravity.notRunning"),
					actionLabel: t("antigravity.launch"),
					action: launch,
				}
			: undefined;

	const limitsHint =
		state.error === "service-unavailable"
			? t("antigravity.serviceUnavailable")
			: !state.desktopAvailable
				? t("antigravity.desktopNotInstalled")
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
		setup,
	};
}

/** Pseudo-session so the island peeks when Desktop plan limits reset. */
function limitsResetSession(t: Translate, at: number): AgentSession {
	return { id: `limits-reset-${at}`, title: t("agents.status.limitsReset"), status: "limitsReset", lastEventAt: at };
}

function describe(t: Translate, a: CliActivity) {
	const key = `activity.${a.kind}` as MessageKey;
	const text = t(key, { arg: a.arg ?? "" });
	return text === key ? (a.arg ?? a.kind) : text;
}
