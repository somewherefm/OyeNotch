import type { ComponentType, ReactNode } from "react";

/**
 * Contract for the Antigravity agent integration.
 */
export interface AgentDefinition {
	id: string;
	name: string;
	/** Accent color used for icons, bars and highlights. */
	color: string;
	Icon: (props: { size: number; state?: AgentStatus }) => ReactNode;
	/** React hook returning the agent's live snapshot. */
	useAgent: () => AgentSnapshot;
	/** Web page with the plan's usage; clicking the limits opens it. */
	usageUrl?: string;
	/** Opens the agent's app; double-clicking the compact icon calls it. */
	openApp?: () => Promise<unknown>;
	/** Opens a session's project folder. */
	openSession?: (session: AgentSession) => void;
	/** Agent-specific block in the settings window. */
	SettingsSection?: ComponentType;
}

export type AgentStatus = "idle" | "working" | "waiting" | "done" | "limitsReset";

export interface AgentSession {
	id: string;
	/** Usually the project folder name. */
	title: string;
	status: AgentStatus;
	/** What it's doing right now, already translated ("Editing App.tsx"). */
	activity?: string | null;
	/** Unix ms — start of the current/last turn, drives the live timer. */
	turnStartedAt?: number | null;
	finishedAt?: number | null;
	lastEventAt: number;
	model?: string | null;
	contextUsed?: number | null;
	contextWindow?: number | null;
	contextPct?: number | null;
	contextCompactedAt?: number | null;
	/** Start of the last reply, once the turn ended. */
	summary?: string | null;
	/** The last prompt typed in it (tells apart sessions of one project). */
	prompt?: string | null;
	/** Project folder (clicking the session opens it). */
	cwd?: string | null;
}

export interface UsageLimit {
	id: string;
	label: string;
	usedPct: number;
	/** Unix ms. */
	resetsAt?: number | null;
}

export interface TokenUsage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	messages: number;
}

export type ApprovalDecision = "allow" | "deny" | "ask";

export interface PendingApproval {
	id: string;
	conversationId: string;
	project: string;
	cwd: string | null;
	toolName: string;
	category: string;
	preview: string;
	createdAt: number;
	expiresAt: number;
	isTest: boolean;
}

export interface LiveToolState {
	conversationId: string;
	project: string;
	toolName: string;
	category: string;
	preview: string;
	inProgress: boolean;
	updatedAt: number;
}

export interface HookInstallStatus {
	installed: boolean;
	hooksPath: string;
	hasBackup: boolean;
	port: number;
	previewJson: string;
}

export interface AgentSnapshot {
	available: boolean;
	sessions: AgentSession[];
	limits: UsageLimit[];
	/** True when `limits` come from the persisted last Desktop reading rather than a live server. */
	quotaStale?: boolean;
	/** Unix ms timestamp of the Desktop quota reading (`limits`). Required whenever `quotaStale` is true. */
	quotaUpdatedAt?: number | null;
	/** Shown when `limits` is empty. */
	limitsHint?: string;
	/** Called (throttled by the backend) while the agent's card is on screen. Must be stable. */
	refreshLimits?: () => void;
	tokensToday?: TokenUsage;
	/** Shown when `tokensToday` is missing. */
	metricsHint?: string;
	model?: string | null;
	/** Pending interactive hook approvals waiting on the user. */
	pendingApprovals?: PendingApproval[];
	/** Live hook tool event (driving compact pill + TwoCode pet reactions). */
	liveTool?: LiveToolState | null;
	/** Resolves a pending hook approval (`allow` | `deny` | `ask`). */
	resolveApproval?: (id: string, decision: ApprovalDecision) => Promise<unknown>;
	/** Call-to-action when the Desktop app can be launched for live quota. */
	setup?: {
		message: string;
		actionLabel: string;
		action: () => Promise<unknown>;
	};
}

/** A session together with the agent it belongs to. */
export interface AgentSessionRef {
	agent: AgentDefinition;
	session: AgentSession;
}
