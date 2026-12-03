/**
 * AI Agents module — Antigravity-only companion panel showing Desktop plan quota
 * (with explicit stale timestamp when Desktop is closed) and live Antigravity CLI
 * (`agy`) sessions, workspace, model, and today's token totals.
 */
import { SparklesIcon } from "lucide-react";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { antigravityAgent } from "./antigravity";
import { AntigravitySettings } from "./antigravity/AntigravitySettings";
import { AgentCompactLeft, AgentCompactRight } from "./common/components/AgentCompact";
import { AgentsPanel } from "./common/components/AgentsPanel";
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
		const peekOnDone = useSetting(agentSettings.peekOnDone);
		const peekOnLimitsReset = useSetting(agentSettings.peekOnLimitsReset);
		const peekOn: Partial<Record<AgentStatus, boolean>> = {
			done: peekOnDone,
			limitsReset: peekOnLimitsReset,
		};

		const snapshot = antigravityAgent.useAgent();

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

		// Extra height when multiple quota bars + stale CTA sit together in the card.
		const extraLimits = Math.max(0, snapshot.limits.length - 1) * 34;
		const hasStaleCta = !!(snapshot.quotaStale && snapshot.setup && snapshot.limits.length);

		return {
			active: !!hot,
			priority: hot ? PRIORITY[hot.session.status] : 0,
			icon: <StatusGlyph agent={antigravityAgent} status={hot?.session.status ?? "idle"} size={18} />,
			compact: hot && {
				left: <AgentCompactLeft hot={hot} busyCount={busyCount} />,
				right: <AgentCompactRight hot={hot} />,
				width: 340,
			},
			expanded: <AgentsPanel agent={antigravityAgent} snapshot={snapshot} sessions={recent} />,
			expandedSize: {
				width: 600,
				height: Math.min(520, 232 + Math.max(1, recent.length) * 30 + extraLimits + (hasStaleCta ? 32 : 0)),
			},
			// Peek when a turn just finished or plan limits reset (each is a setting).
			activityKey:
				hot && peekOn[hot.session.status]
					? `${hot.agent.id}:${hot.session.id}:${hot.session.status}:${hot.session.finishedAt ?? hot.session.lastEventAt}`
					: undefined,
		};
	},
};
