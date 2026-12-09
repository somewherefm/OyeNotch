import { Block, RowText } from "../../../../components/ui/card";
import { Segmented } from "../../../../components/ui/form";
import { useT } from "../../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../../core/settings";
import { AntigravitySettings } from "../../antigravity/AntigravitySettings";
import { ClaudeSettings } from "../../claude/ClaudeSettings";
import { CodexSettings } from "../../codex/CodexSettings";
import { type ActiveAgentProvider, type AgentSurface, providerSwitcherSettings } from "../../settings";
import { normalizeActiveProvider } from "../useActiveAgent";

/**
 * Settings section for AI Agents: lets the user switch the 1 active provider
 * tracked on the tab bar (Antigravity, Claude Code, or Codex) + App/CLI surface,
 * and renders only that provider's configuration below.
 */
export function AgentsSettings() {
	const values = useSettings();
	const t = useT();

	const activeProvider = normalizeActiveProvider(readSetting(values, providerSwitcherSettings.activeProvider));
	const surface = readSetting(values, providerSwitcherSettings.surface);

	return (
		<>
			<Block>
				<RowText
					label={t(providerSwitcherSettings.activeProvider.label)}
					desc={t(providerSwitcherSettings.activeProvider.description)}
				/>
				<div>
					<Segmented<ActiveAgentProvider>
						aria-label={t(providerSwitcherSettings.activeProvider.label)}
						options={[
							{ value: "antigravity", label: "Antigravity" },
							{ value: "claude", label: "Claude Code" },
							{ value: "codex", label: "Codex" },
						]}
						value={activeProvider}
						onChange={(v) => setSetting(providerSwitcherSettings.activeProvider, v)}
					/>
				</div>
			</Block>

			<Block>
				<RowText
					label={t(providerSwitcherSettings.surface.label)}
					desc={t(providerSwitcherSettings.surface.description)}
				/>
				<div>
					<Segmented<AgentSurface>
						aria-label={t(providerSwitcherSettings.surface.label)}
						options={[
							{ value: "auto", label: t("agents.switcher.surface.auto") },
							{ value: "cli", label: t("agents.switcher.surface.cli") },
							{ value: "app", label: t("agents.switcher.surface.app") },
						]}
						value={surface}
						onChange={(v) => setSetting(providerSwitcherSettings.surface, v)}
					/>
				</div>
			</Block>

			{activeProvider === "antigravity" && <AntigravitySettings />}
			{activeProvider === "claude" && <ClaudeSettings />}
			{activeProvider === "codex" && <CodexSettings />}
		</>
	);
}
