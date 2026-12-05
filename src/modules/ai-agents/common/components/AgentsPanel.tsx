import { SectionLabel } from "../../../../components/ui/text";
import { useT } from "../../../../core/i18n";
import { useNow } from "../format";
import type { AgentDefinition, AgentSessionRef, AgentSnapshot } from "../types";
import { AgentCard } from "./AgentCard";
import { ApprovalCard } from "./ApprovalCard";
import { SessionList } from "./SessionList";

/** Expanded single-provider Antigravity dashboard. */
export function AgentsPanel({
	agent,
	snapshot,
	sessions,
}: {
	agent: AgentDefinition;
	snapshot: AgentSnapshot;
	sessions: AgentSessionRef[];
}) {
	const pending = snapshot.pendingApprovals ?? [];
	const firstApproval = pending[0];
	const busy =
		pending.length > 0 || sessions.some((s) => s.session.status === "working" || s.session.status === "waiting");
	const now = useNow(busy ? 1000 : 30_000);
	const t = useT();

	return (
		<div className="flex h-full min-h-0 flex-col gap-3">
			{firstApproval && snapshot.resolveApproval && (
				<div className="shrink-0">
					<ApprovalCard approval={firstApproval} extraCount={pending.length - 1} onDecide={snapshot.resolveApproval} />
				</div>
			)}
			<div className="shrink-0">
				<AgentCard agent={agent} snapshot={snapshot} now={now} />
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-1.5">
				<SectionLabel className="shrink-0">{t("agents.now")}</SectionLabel>
				<div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" data-scroll>
					<SessionList items={sessions} now={now} showAgent={false} />
				</div>
			</div>
		</div>
	);
}
