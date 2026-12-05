import { CodeIcon, ShieldCheckIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { Block, Desc, Row } from "../../../components/ui/card";
import { Segmented } from "../../../components/ui/form";
import { Chip, Chips } from "../../../components/ui/text";
import { providerAction, useProvider } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../core/settings";
import { ToggleRow } from "../../../settings/components/Toggle";
import type { UnifiedAgentState } from "../common/useActiveAgent";
import { type HookApprovalMode, hookSettings } from "../settings";

const PROVIDER = "claude";

/** Claude Code (CLI + App/IDE) status chips and strictly opt-in `~/.claude/settings.json` hooks setup. */
export function ClaudeSettings() {
	const state = useProvider<UnifiedAgentState>(PROVIDER);
	const values = useSettings();
	const t = useT();
	const [hookBusy, setHookBusy] = useState(false);
	const [hookError, setHookError] = useState<string | null>(null);
	const [showPreview, setShowPreview] = useState(false);

	const approvalMode = readSetting(values, hookSettings.approvalMode);
	const mirrorToPhone = readSetting(values, hookSettings.mirrorToPhone);
	const hooks = state?.hooks;

	const toggleInstall = async (install: boolean) => {
		setHookBusy(true);
		setHookError(null);
		try {
			await providerAction(PROVIDER, install ? "installHooks" : "uninstallHooks");
		} catch (e) {
			setHookError(e instanceof Error ? e.message : String(e));
		} finally {
			setHookBusy(false);
		}
	};

	const cliLabel = state?.cliRunning
		? t("antigravity.integration.cliRunning")
		: state?.cliAvailable
			? t("agents.claude.detected")
			: t("agents.claude.missing");

	const quotaLabel = state?.connected
		? t("antigravity.integration.quotaLive")
		: state?.quotaStale
			? t("antigravity.integration.quotaCached")
			: t("antigravity.integration.quotaUnavailable");

	return (
		<>
			<Block>
				<Row label={t("agents.claude.title")} desc={t("agents.claude.desc")} />
				<Chips>
					<Chip ok={!!state?.cliAvailable}>{cliLabel}</Chip>
					<Chip ok={!!state?.connected}>{quotaLabel}</Chip>
				</Chips>
			</Block>

			<Block>
				<Row label={t("agents.claude.hooksTitle")} desc={t("agents.claude.hooksDesc")} />

				<div className="flex flex-wrap items-center gap-2">
					{hooks?.installed ? (
						<Button type="button" disabled={hookBusy} onClick={() => void toggleInstall(false)}>
							<Trash2Icon size={13} />
							<span>{t("antigravity.hooks.uninstall")}</span>
						</Button>
					) : (
						<Button type="button" variant="primary" disabled={hookBusy} onClick={() => void toggleInstall(true)}>
							<ShieldCheckIcon size={13} />
							<span>{t("antigravity.hooks.install")}</span>
						</Button>
					)}
					<Button type="button" disabled={hookBusy} onClick={() => void providerAction(PROVIDER, "testApproval")}>
						<SparklesIcon size={13} />
						<span>{t("antigravity.hooks.testButton")}</span>
					</Button>
					{hooks?.previewJson && (
						<Button type="button" onClick={() => setShowPreview((v) => !v)}>
							<CodeIcon size={13} />
							<span>{showPreview ? t("antigravity.hooks.hidePreview") : t("antigravity.hooks.showPreview")}</span>
						</Button>
					)}
				</div>

				<Chips>
					<Chip ok={!!hooks?.installed}>
						{hooks?.installed ? t("antigravity.hooks.statusInstalled") : t("antigravity.hooks.statusOff")}
					</Chip>
					{hooks?.hasBackup && <Chip ok>{t("antigravity.hooks.backupSaved")}</Chip>}
				</Chips>

				{hooks?.hooksPath && (
					<div
						title={hooks.hooksPath}
						className="truncate rounded-lg bg-white/4 px-3 py-1.5 font-mono text-[11.5px] text-text-dim"
					>
						{hooks.hooksPath}
					</div>
				)}

				{hookError && <div className="rounded-lg bg-danger/15 px-3 py-1.5 text-[12px] text-danger">{hookError}</div>}

				<Desc>{t("agents.claude.failsafeNote")}</Desc>

				{showPreview && hooks?.previewJson && (
					<pre className="max-h-44 overflow-auto rounded-lg bg-black/45 p-2.5 font-mono text-[10.5px] leading-relaxed text-text-dim ring-1 ring-white/8">
						{hooks.previewJson}
					</pre>
				)}
			</Block>

			<Block>
				<Row label={t(hookSettings.approvalMode.label)} desc={t(hookSettings.approvalMode.description)} />
				<div>
					<Segmented<HookApprovalMode>
						options={[
							{ value: "commands", label: t("antigravity.hooks.mode.commands") },
							{ value: "writes_and_commands", label: t("antigravity.hooks.mode.writes") },
							{ value: "all", label: t("antigravity.hooks.mode.all") },
							{ value: "telemetry_only", label: t("antigravity.hooks.mode.telemetry") },
						]}
						value={approvalMode}
						onChange={(v) => setSetting(hookSettings.approvalMode, v)}
					/>
				</div>
			</Block>

			<ToggleRow def={hookSettings.mirrorToPhone} value={mirrorToPhone} />
		</>
	);
}
