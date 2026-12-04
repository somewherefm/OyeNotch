/**
 * AI Agents module — Antigravity-only companion panel showing Desktop plan quota
 * (with explicit stale timestamp when Desktop is closed) and live Antigravity CLI
 * (`agy`) sessions, workspace, model, and today's token totals.
 */
import { SparklesIcon } from "lucide-react";
import { useT } from "../../core/i18n";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { antigravityAgent } from "./antigravity";
import { AntigravitySettings } from "./antigravity/AntigravitySettings";
import { AgentCompactLeft, AgentCompactRight } from "./common/components/AgentCompact";
import { AgentsPanel } from "./common/components/AgentsPanel";
import { ApprovalCard } from "./common/components/ApprovalCard";
import { StatusGlyph } from "./common/components/StatusGlyph";
import { useNow } from "./common/format";
import type { AgentSessionRef, AgentStatus } from "./common/types";
import { agentSettings } from "./settings";

/** How long a finished turn keeps the island's attention. */
const DONE_VISIBLE_MS = 8_000;
const RECENT_MS = 30 * 60_000;

const RANK: Record<AgentStatus, number> = { waiting: 0, limitsReset: 1, working: 2, done: 3, idle: 4 };
const PRIORITY: Record<AgentStatus, number> = { waiting: 90, limitsReset: 80, done: 70, working: 60, idle: 0 };

export const aiAgentsModule: IslandModule = {
	id: "ai-agents",
	title: "agents.title",
	settingsIcon: <SparklesIcon size={15} />,
	settings: Object.values(agentSettings),
	SettingsSection: AntigravitySettings,
	useView(): ModuleView {
		const t = useT();
		const peekOnDone = useSetting(agentSettings.peekOnDone);
		const peekOnLimitsReset = useSetting(agentSettings.peekOnLimitsReset);
		const peekOn: Partial<Record<AgentStatus, boolean>> = {
			done: peekOnDone,
			limitsReset: peekOnLimitsReset,
		};

		const snapshot = antigravityAgent.useAgent();
		const pendingApprovals = snapshot.pendingApprovals ?? [];
		const firstApproval = pendingApprovals[0];
		const liveTool = snapshot.liveTool;

		const sessions: AgentSessionRef[] = snapshot.sessions
			.map((session) => ({ agent: antigravityAgent, session }))
			.sort((a, b) => RANK[a.session.status] - RANK[b.session.status] || b.session.lastEventAt - a.session.lastEventAt);

		const hasDone = sessions.some((s) => s.session.status === "done");
		const now = useNow(1000, hasDone);

		const isHot = ({ session: s }: AgentSessionRef) =>
			s.status === "working" ||
			s.status === "waiting" ||
			// Only present while fresh — the backend drops it.
			s.status === "limitsReset" ||
			(s.status === "done" && now - (s.finishedAt ?? 0) < DONE_VISIBLE_MS);

		const hot = sessions.find(isHot);
		const busyCount = sessions.filter((s) => s.session.status === "working" || s.session.status === "waiting").length;
		const recent = sessions
			.filter((s) => s.session.status !== "idle" || now - s.session.lastEventAt < RECENT_MS)
			.slice(0, 4);

		// Extra height when multiple quota bars or an active approval card sit in the panel.
		const extraLimits = Math.max(0, snapshot.limits.length - 2) * 24;
		const approvalExtraHeight = firstApproval ? 124 : 0;
		const peekTitle =
			hot?.session.status === "limitsReset"
				? t("agents.status.limitsReset")
				: hot?.session.status === "done"
					? t("agents.status.done")
					: t("agents.status.working");
		const peekSub = hot?.session.summary || hot?.session.title || snapshot.model || undefined;

		const compactOverride = firstApproval
			? t("antigravity.hooks.approvePill", { tool: firstApproval.toolName })
			: liveTool?.inProgress
				? `${liveTool.toolName}: ${liveTool.preview}`
				: null;

		const hasApproval = !!firstApproval && !!snapshot.resolveApproval;
		const active = !!hot || hasApproval;
		const priority = hasApproval ? 96 : hot ? PRIORITY[hot.session.status] : 0;

		return {
			active,
			priority,
			attention: hasApproval,
			icon: (
				<StatusGlyph
					agent={antigravityAgent}
					status={hasApproval ? "waiting" : (hot?.session.status ?? "idle")}
					size={18}
				/>
			),
			compact: hot && {
				left: <AgentCompactLeft hot={hot} busyCount={busyCount} overrideLabel={compactOverride} />,
				right: <AgentCompactRight hot={hot} />,
				width: 340,
			},
			peek:
				hasApproval && firstApproval && snapshot.resolveApproval ? (
					<ApprovalCard
						approval={firstApproval}
						extraCount={pendingApprovals.length - 1}
						compact
						onDecide={snapshot.resolveApproval}
					/>
				) : hot ? (
					<div className="flex h-full items-center gap-3 px-1">
						<span className="grid size-10 flex-none place-items-center rounded-full bg-accent/18 text-accent">
							<StatusGlyph agent={antigravityAgent} status={hot.session.status} size={20} />
						</span>
						<div className="flex min-w-0 flex-1 flex-col">
							<div className="flex items-center gap-2">
								<span className="truncate text-[14px] font-bold text-text">{antigravityAgent.name}</span>
								<span className="rounded-full bg-accent/18 px-2 py-0.5 text-[11px] font-semibold text-accent">
									{peekTitle}
								</span>
							</div>
							{peekSub && <span className="truncate text-[12px] text-text-dim">{peekSub}</span>}
						</div>
					</div>
				) : undefined,
			peekSize: hasApproval ? { width: 440, height: 126 } : hot ? { width: 400, height: 84 } : undefined,
			peekSticky: hasApproval,
			expanded: <AgentsPanel agent={antigravityAgent} snapshot={snapshot} sessions={recent} />,
			expandedSize: {
				width: 600,
				height: Math.min(520, 192 + Math.max(1, recent.length) * 28 + extraLimits + approvalExtraHeight),
			},
			// Peek when an approval arrives, a turn finishes, or plan limits reset.
			activityKey: hasApproval
				? `approval:${firstApproval.id}`
				: hot && peekOn[hot.session.status]
					? `${hot.agent.id}:${hot.session.id}:${hot.session.status}:${hot.session.finishedAt ?? hot.session.lastEventAt}`
					: undefined,
		};
	},
};
