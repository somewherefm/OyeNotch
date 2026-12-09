/**
 * AI Agents module — single-slot Rosé Pine dashboard tracking whichever 1 coding
 * agent is selected in Settings (Antigravity, Claude Code, or Codex — App + CLI).
 */
import { SparklesIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { useT } from "../../core/i18n";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { AgentCompactLeft, AgentCompactRight } from "./common/components/AgentCompact";
import { AgentsPanel } from "./common/components/AgentsPanel";
import { AgentsSettings } from "./common/components/AgentsSettings";
import { ApprovalCard } from "./common/components/ApprovalCard";
import { StatusGlyph } from "./common/components/StatusGlyph";
import { useNow } from "./common/format";
import { agentsExpandedHeight } from "./common/layout";
import type { AgentSessionRef, AgentStatus } from "./common/types";
import { normalizeActiveProvider, useActiveAgent } from "./common/useActiveAgent";
import { agentSettings, providerSwitcherSettings } from "./settings";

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
	SettingsSection: AgentsSettings,
	useView(): ModuleView {
		const t = useT();
		const activeProvider = normalizeActiveProvider(useSetting(providerSwitcherSettings.activeProvider));
		const peekOnDone = useSetting(agentSettings.peekOnDone);
		const peekOnLimitsReset = useSetting(agentSettings.peekOnLimitsReset);
		const peekOn: Partial<Record<AgentStatus, boolean>> = {
			done: peekOnDone,
			limitsReset: peekOnLimitsReset,
		};

		const { agent, snapshot } = useActiveAgent(activeProvider);
		const pendingApprovals = snapshot.pendingApprovals ?? [];
		const firstApproval = pendingApprovals[0];
		const liveTool = snapshot.liveTool;

		const sessions: AgentSessionRef[] = snapshot.sessions
			.map((session) => ({ agent, session }))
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
			accent: agent.color,
			icon: <StatusGlyph agent={agent} status={hasApproval ? "waiting" : (hot?.session.status ?? "idle")} size={18} />,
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
					<div className="flex h-full items-center gap-3 px-1" style={{ "--agent": agent.color } as CSSProperties}>
						<span className="grid size-10 flex-none place-items-center rounded-full bg-[color-mix(in_srgb,var(--agent)_18%,transparent)] text-(--agent)">
							<StatusGlyph agent={agent} status={hot.session.status} size={20} />
						</span>
						<div className="flex min-w-0 flex-1 flex-col">
							<div className="flex items-center gap-2">
								<span className="truncate text-[14px] font-bold text-text">{agent.name}</span>
								<span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--agent)_18%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-(--agent)">
									{peekTitle}
								</span>
							</div>
							{peekSub && <span className="truncate text-[12px] text-text-dim">{peekSub}</span>}
						</div>
					</div>
				) : undefined,
			peekSize: hasApproval ? { width: 420, height: 78 } : hot ? { width: 400, height: 84 } : undefined,
			peekSticky: hasApproval,
			expanded: <AgentsPanel agent={agent} snapshot={snapshot} sessions={recent} />,
			expandedSize: {
				width: 600,
				height: agentsExpandedHeight(snapshot, recent.length, hasApproval, now),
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
