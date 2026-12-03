import { SectionLabel } from "../../../../components/ui/text";
import { useT } from "../../../../core/i18n";
import { useNow } from "../format";
import type { AgentDefinition, AgentSessionRef, AgentSnapshot } from "../types";
import { AgentCard } from "./AgentCard";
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
	const busy = sessions.some((s) => s.session.status === "working" || s.session.status === "waiting");
	const now = useNow(busy ? 1000 : 30_000);
	const t = useT();

	return (
		<div className="flex h-full flex-col gap-3">
			<AgentCard agent={agent} snapshot={snapshot} now={now} />
			<div className="flex min-h-0 flex-col gap-1.5">
				<SectionLabel>{t("agents.now")}</SectionLabel>
				<SessionList items={sessions} now={now} showAgent={false} />
			</div>
		</div>
	);
}
