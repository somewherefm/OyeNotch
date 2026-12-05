import { ExternalLinkIcon } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Block, Desc, Row } from "../../../components/ui/card";
import { Chip, Chips } from "../../../components/ui/text";
import { providerAction, useProvider } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import type { UnifiedAgentState } from "../common/useActiveAgent";

const PROVIDER = "codex";

/** OpenAI Codex (CLI + App/IDE) read-only rollout telemetry status. */
export function CodexSettings() {
	const state = useProvider<UnifiedAgentState>(PROVIDER);
	const t = useT();

	const cliLabel = state?.cliRunning
		? t("antigravity.integration.cliRunning")
		: state?.cliAvailable
			? t("agents.codex.detected")
			: t("agents.codex.missing");

	const quotaLabel = state?.connected
		? t("antigravity.integration.quotaLive")
		: state?.quotaStale
			? t("antigravity.integration.quotaCached")
			: t("antigravity.integration.quotaUnavailable");

	return (
		<Block>
			<Row label={t("agents.codex.title")} desc={t("agents.codex.desc")} />
			<div className="flex flex-wrap items-center gap-2">
				<Button type="button" onClick={() => void providerAction(PROVIDER, "openApp")}>
					<ExternalLinkIcon size={13} />
					<span>{t("agents.codex.openApp")}</span>
				</Button>
			</div>
			<Chips>
				<Chip ok={!!state?.cliAvailable}>{cliLabel}</Chip>
				<Chip ok={!!state?.connected}>{quotaLabel}</Chip>
			</Chips>
			<Desc>{t("agents.codex.readOnlyNote")}</Desc>
		</Block>
	);
}
