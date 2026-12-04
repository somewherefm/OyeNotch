import { CodeIcon, ShieldCheckIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { Block, Desc, Row } from "../../../components/ui/card";
import { Input, Segmented } from "../../../components/ui/form";
import { Chip, Chips } from "../../../components/ui/text";
import { providerAction, useProvider } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../core/settings";
import { ToggleRow } from "../../../settings/components/Toggle";
import { type HookApprovalMode, hookSettings } from "../settings";
import { type AntigravityState, PROVIDER } from "./useAntigravity";

/** Antigravity CLI (`agy.exe`) path, status chips, and opt-in lifecycle hooks setup. */
export function AntigravitySettings() {
	const state = useProvider<AntigravityState>(PROVIDER);
	const values = useSettings();
	const t = useT();
	const [hookBusy, setHookBusy] = useState(false);
	const [hookError, setHookError] = useState<string | null>(null);
	const [showPreview, setShowPreview] = useState(false);

	const approvalMode = readSetting(values, hookSettings.approvalMode);
	const mirrorToPhone = readSetting(values, hookSettings.mirrorToPhone);
	const hooks = state?.hooks;

	// Empty or the default path: back to auto-detecting `agy.exe`.
	const save = (exe: string) => {
		const path = exe.trim();
		if (path === state?.exe) return;
		providerAction(PROVIDER, "setExe", path && path !== state?.defaultExe ? path : null);
	};
	const pick = async () => {
		const exe = await providerAction<string | null>(PROVIDER, "pickExe");
		if (exe) save(exe);
	};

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
			? t("antigravity.integration.cliFound")
			: t("antigravity.integration.cliMissing");

	const quotaLabel = state?.connected
		? t("antigravity.integration.quotaLive")
		: state?.quotaStale
			? t("antigravity.integration.quotaCached")
			: t("antigravity.integration.quotaUnavailable");

	return (
		<>
			<Block>
				<Row label={t("antigravity.integration.title")} desc={t("antigravity.integration.desc")} />
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						save(new FormData(e.currentTarget).get("exe") as string);
					}}
				>
					{/* Keyed: shows the new path once the backend took it (picked, reset…). */}
					<Input
						key={state?.exe}
						name="exe"
						className="flex-1"
						defaultValue={state?.exe}
						placeholder={state?.defaultExe}
						spellCheck={false}
						onBlur={(e) => save(e.target.value)}
					/>
					<Button type="button" onClick={pick}>
						{t("antigravity.integration.choose")}
					</Button>
				</form>
				<Chips>
					<Chip ok={!!state?.cliAvailable}>{cliLabel}</Chip>
					<Chip ok={!!state?.connected}>{quotaLabel}</Chip>
				</Chips>
			</Block>

			<Block>
				<Row label={t("antigravity.hooks.title")} desc={t("antigravity.hooks.desc")}>
					<div className="flex items-center gap-1.5">
						<Button type="button" disabled={hookBusy} onClick={() => void providerAction(PROVIDER, "testApproval")}>
							<SparklesIcon size={13} />
							<span>{t("antigravity.hooks.testButton")}</span>
						</Button>
						{hooks?.installed ? (
							<Button type="button" disabled={hookBusy} onClick={() => void toggleInstall(false)}>
								<Trash2Icon size={13} />
								<span>{t("antigravity.hooks.uninstall")}</span>
							</Button>
						) : (
							<Button type="button" disabled={hookBusy} onClick={() => void toggleInstall(true)}>
								<ShieldCheckIcon size={13} />
								<span>{t("antigravity.hooks.install")}</span>
							</Button>
						)}
					</div>
				</Row>

				<Chips>
					<Chip ok={!!hooks?.installed}>
						{hooks?.installed ? t("antigravity.hooks.statusInstalled") : t("antigravity.hooks.statusOff")}
					</Chip>
					{hooks?.hasBackup && <Chip ok>{t("antigravity.hooks.backupSaved")}</Chip>}
				</Chips>

				{hooks?.hooksPath && (
					<div className="truncate rounded-lg bg-white/4 px-3 py-1.5 font-mono text-[11.5px] text-text-dim">
						{hooks.hooksPath}
					</div>
				)}

				{hookError && <div className="rounded-lg bg-err/15 px-3 py-1.5 text-[12px] text-err">{hookError}</div>}

				<div className="flex items-center justify-between gap-2">
					<Desc>{t("antigravity.hooks.failsafeNote")}</Desc>
					{hooks?.previewJson && (
						<button
							type="button"
							className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-white/6 px-2 py-1 text-[11px] font-semibold text-text-dim transition-colors hover:bg-white/12 hover:text-text"
							onClick={() => setShowPreview((v) => !v)}
						>
							<CodeIcon size={12} />
							<span>{showPreview ? t("antigravity.hooks.hidePreview") : t("antigravity.hooks.showPreview")}</span>
						</button>
					)}
				</div>

				{showPreview && hooks?.previewJson && (
					<pre className="max-h-44 overflow-auto rounded-lg bg-black/45 p-2.5 font-mono text-[10.5px] leading-relaxed text-text-dim ring-1 ring-white/8">
						{hooks.previewJson}
					</pre>
				)}
			</Block>

			<Row label={t(hookSettings.approvalMode.label)} desc={t(hookSettings.approvalMode.description)}>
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
			</Row>

			<ToggleRow def={hookSettings.mirrorToPhone} value={mirrorToPhone} />
		</>
	);
}
