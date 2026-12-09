import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "../../../components/ui/button";
import { Block, Row } from "../../../components/ui/card";
import { Input, Segmented, Select } from "../../../components/ui/form";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { setSetting, useSetting } from "../../../core/settings";
import { Toggle } from "../../../settings/components/Toggle";
import { devCockpitSettings } from "../settings";
import { DEV_COCKPIT_PROVIDER, type QuickActionDef, type QuickActionIcon, type QuickActionShell } from "../types";

const ICONS: {
	value: QuickActionIcon;
	label:
		| "common.devIconTerminal"
		| "common.devIconPlay"
		| "common.devIconHammer"
		| "common.devIconFlask"
		| "common.devIconRocket"
		| "common.devIconRefresh";
}[] = [
	{ value: "terminal", label: "common.devIconTerminal" },
	{ value: "play", label: "common.devIconPlay" },
	{ value: "hammer", label: "common.devIconHammer" },
	{ value: "flask", label: "common.devIconFlask" },
	{ value: "rocket", label: "common.devIconRocket" },
	{ value: "refresh", label: "common.devIconRefresh" },
];

export function DevCockpitSettings() {
	const t = useT();
	const projectPath = useSetting(devCockpitSettings.projectPath);
	const portFilter = useSetting(devCockpitSettings.portFilter);
	const quickActions = useSetting(devCockpitSettings.quickActions);

	const [label, setLabel] = useState("");
	const [commandText, setCommandText] = useState("");
	const [cwd, setCwd] = useState("");
	const [shell, setShell] = useState<QuickActionShell>("powershell");
	const [icon, setIcon] = useState<QuickActionIcon>("terminal");
	const [confirm, setConfirm] = useState(false);

	const saveProjectPath = (raw: string) => {
		const trimmed = raw.trim();
		void providerAction(DEV_COCKPIT_PROVIDER, "selectProject", trimmed || null).catch(console.error);
	};

	const pickProject = async () => {
		const folder = await providerAction<string | null>(DEV_COCKPIT_PROVIDER, "pickProject").catch(() => null);
		if (folder) saveProjectPath(folder);
	};

	const addAction = () => {
		const cleanLabel = label.trim();
		const cleanCmd = commandText.trim();
		if (!cleanLabel || !cleanCmd) return;
		const next: QuickActionDef = {
			id: `qa-${Date.now().toString(36)}`,
			label: cleanLabel,
			command: cleanCmd,
			cwd: cwd.trim() || null,
			shell,
			icon,
			confirm,
		};
		setSetting(devCockpitSettings.quickActions, [...quickActions, next]);
		setLabel("");
		setCommandText("");
		setCwd("");
		setConfirm(false);
	};

	const removeAction = (id: string) => {
		setSetting(
			devCockpitSettings.quickActions,
			quickActions.filter((a) => a.id !== id),
		);
	};

	return (
		<>
			<Block>
				<Row label={t("devCockpit.settings.projectPath.label")} desc={t("devCockpit.settings.projectPath.desc")} />
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						saveProjectPath(new FormData(e.currentTarget).get("projectPath") as string);
					}}
				>
					<Input
						key={projectPath ?? ""}
						name="projectPath"
						aria-label={t("devCockpit.settings.projectPath.label")}
						className="flex-1"
						defaultValue={projectPath ?? ""}
						placeholder={t("devCockpit.settings.projectPath.auto")}
						spellCheck={false}
						onBlur={(e) => saveProjectPath(e.target.value)}
					/>
					<Button type="button" onClick={pickProject}>
						{t("devCockpit.settings.browse")}
					</Button>
					{projectPath && (
						<Button type="button" onClick={() => saveProjectPath("")}>
							{t("devCockpit.settings.auto")}
						</Button>
					)}
				</form>
			</Block>

			<Row label={t("devCockpit.settings.portFilter.label")} desc={t("devCockpit.settings.portFilter.desc")}>
				<Segmented
					aria-label={t("devCockpit.settings.portFilter.label")}
					value={portFilter}
					options={[
						{ value: "dev" as const, label: t("devCockpit.settings.portFilter.dev") },
						{ value: "all" as const, label: t("devCockpit.settings.portFilter.all") },
					]}
					onChange={(v) => {
						setSetting(devCockpitSettings.portFilter, v);
						void providerAction(DEV_COCKPIT_PROVIDER, "refresh").catch(() => {});
					}}
				/>
			</Row>

			<Block>
				<Row label={t("devCockpit.settings.quickActions.label")} desc={t("devCockpit.settings.quickActions.desc")} />
				{quickActions.length > 0 && (
					<ul className="flex flex-col gap-1.5">
						{quickActions.map((a) => (
							<li
								key={a.id}
								className="flex items-center gap-2 rounded-lg bg-white/4 px-3 py-2 text-[12.5px] shadow-[inset_0_0_0_1px_var(--hairline)]"
							>
								<div className="min-w-0 flex-1">
									<div className="flex items-center gap-2">
										<span className="min-w-0 truncate font-semibold text-text">{a.label}</span>
										<span className="shrink-0 rounded bg-white/7 px-1.5 py-px text-[10.5px] text-text-faint">
											{a.shell}
										</span>
										{a.confirm && (
											<span className="shrink-0 rounded bg-warn/15 px-1.5 py-px text-[10.5px] text-warn">
												{t("devCockpit.settings.quickActions.confirmTag")}
											</span>
										)}
									</div>
									<p className="truncate font-mono text-[11px] text-text-dim">{a.command}</p>
								</div>
								<IconButton
									size="sm"
									tone="danger"
									onClick={() => removeAction(a.id)}
									title={t("devCockpit.settings.remove")}
									aria-label={t("devCockpit.settings.remove")}
								>
									<Trash2Icon size={13} />
								</IconButton>
							</li>
						))}
					</ul>
				)}

				<div className="flex flex-col gap-2 pt-1">
					<div className="grid grid-cols-2 gap-2">
						<Input
							aria-label={t("devCockpit.settings.quickActions.namePlaceholder")}
							value={label}
							placeholder={t("devCockpit.settings.quickActions.namePlaceholder")}
							onChange={(e) => setLabel(e.target.value)}
						/>
						<Input
							aria-label={t("devCockpit.settings.quickActions.cmdPlaceholder")}
							value={commandText}
							placeholder={t("devCockpit.settings.quickActions.cmdPlaceholder")}
							spellCheck={false}
							onChange={(e) => setCommandText(e.target.value)}
						/>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Input
							aria-label={t("devCockpit.settings.quickActions.cwdPlaceholder")}
							className="min-w-44 flex-1"
							value={cwd}
							placeholder={t("devCockpit.settings.quickActions.cwdPlaceholder")}
							spellCheck={false}
							onChange={(e) => setCwd(e.target.value)}
						/>
						<Select
							aria-label="Shell"
							wrapperClassName="w-42"
							value={shell}
							onChange={(e) => setShell(e.target.value as QuickActionShell)}
						>
							<option value="powershell">{t("common.devShellPowershell")}</option>
							<option value="pwsh">{t("common.devShellPwsh")}</option>
							<option value="cmd">{t("common.devShellCmd")}</option>
						</Select>
						<Select
							aria-label="Icon"
							wrapperClassName="w-26"
							value={icon}
							onChange={(e) => setIcon(e.target.value as QuickActionIcon)}
						>
							{ICONS.map((ic) => (
								<option key={ic.value} value={ic.value}>
									{t(ic.label)}
								</option>
							))}
						</Select>
					</div>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2 pt-1">
					<label className="flex cursor-pointer items-center gap-2 text-[12px] text-text-dim">
						<Toggle checked={confirm} onChange={setConfirm} />
						<span>{t("devCockpit.settings.quickActions.confirmLabel")}</span>
					</label>
					<Button type="button" variant="primary" disabled={!label.trim() || !commandText.trim()} onClick={addAction}>
						<PlusIcon size={13} />
						{t("devCockpit.settings.quickActions.add")}
					</Button>
				</div>
			</Block>
		</>
	);
}
