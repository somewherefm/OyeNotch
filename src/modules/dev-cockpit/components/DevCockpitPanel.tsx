import {
	CheckIcon,
	CopyIcon,
	ExternalLinkIcon,
	FlaskConicalIcon,
	FolderOpenIcon,
	GitBranchIcon,
	HammerIcon,
	LoaderCircleIcon,
	PlayIcon,
	QrCodeIcon,
	RefreshCwIcon,
	RocketIcon,
	SquareIcon,
	TerminalIcon,
	XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QrCode } from "../../../components/QrCode";
import { IconButton } from "../../../components/ui/button";
import { SectionLabel } from "../../../components/ui/text";
import { command, providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { useSetting } from "../../../core/settings";
import { devCockpitSettings } from "../settings";
import {
	DEV_COCKPIT_PROVIDER,
	type DevCockpitState,
	type ListeningPort,
	type QuickActionDef,
	type QuickActionIcon,
} from "../types";

function actionGlyph(icon?: QuickActionIcon) {
	switch (icon) {
		case "play":
			return <PlayIcon size={12} />;
		case "hammer":
			return <HammerIcon size={12} />;
		case "flask":
			return <FlaskConicalIcon size={12} />;
		case "rocket":
			return <RocketIcon size={12} />;
		case "refresh":
			return <RefreshCwIcon size={12} />;
		default:
			return <TerminalIcon size={12} />;
	}
}

export function DevCockpitPanel({ state }: { state: DevCockpitState | undefined }) {
	const t = useT();
	const island = useIsland();
	const quickActions = useSetting(devCockpitSettings.quickActions);
	const [qrPort, setQrPort] = useState<ListeningPort | null>(null);
	const [confirmStopPid, setConfirmStopPid] = useState<number | null>(null);
	const [confirmActionId, setConfirmActionId] = useState<string | null>(null);
	const [copiedUrl, setCopiedUrl] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);
	const selectFocusedRef = useRef(false);
	const copyTimerRef = useRef<number | null>(null);

	// Tell the backend the panel is visible so git + ports refresh every 4s instead of 25s.
	// Also clean up focus hold and copy timer on unmount.
	// biome-ignore lint/correctness/useExhaustiveDependencies: mount/unmount lifecycle only
	useEffect(() => {
		void providerAction(DEV_COCKPIT_PROVIDER, "viewing", true).catch(() => {});
		return () => {
			void providerAction(DEV_COCKPIT_PROVIDER, "viewing", false).catch(() => {});
			if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
			if (selectFocusedRef.current) {
				selectFocusedRef.current = false;
				island.keepOpen(false, "dev-cockpit");
				command("restore_focus");
			}
		};
	}, []);

	const reportError = (err: unknown) => {
		setActionError(err instanceof Error ? err.message : String(err));
	};

	const onSelectActivate = () => {
		if (!selectFocusedRef.current) {
			selectFocusedRef.current = true;
			island.keepOpen(true, "dev-cockpit");
			command("focus_island");
		}
	};

	const onSelectBlur = () => {
		if (selectFocusedRef.current) {
			selectFocusedRef.current = false;
			island.keepOpen(false, "dev-cockpit");
			command("restore_focus");
		}
	};

	if (state === undefined) {
		return (
			<div
				className="flex h-full items-center justify-center gap-2 rounded-[18px] bg-card px-4 py-3 text-[12.5px] font-medium text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)]"
				onClick={(e) => e.stopPropagation()}
			>
				<LoaderCircleIcon size={15} className="animate-spin text-accent motion-reduce:animate-none" />
				<span>{t("common.loading")}</span>
			</div>
		);
	}

	const activeProject = state.activeProject ?? null;
	const recentProjects = state.recentProjects ?? [];
	const git = state.git;
	const ports = state.ports ?? [];
	const builds = state.activeBuilds ?? [];
	const runStates = new Map((state.actionStates ?? []).map((s) => [s.id, s]));

	const selectProject = (path: string) => {
		setActionError(null);
		void providerAction(DEV_COCKPIT_PROVIDER, "selectProject", path || null).catch(reportError);
	};

	const triggerAction = (action: QuickActionDef) => {
		setActionError(null);
		const run = runStates.get(action.id);
		if (run?.running) {
			void providerAction(DEV_COCKPIT_PROVIDER, "cancelQuickAction", action.id).catch(reportError);
			return;
		}
		if (action.confirm && confirmActionId !== action.id) {
			setConfirmActionId(action.id);
			return;
		}
		setConfirmActionId(null);
		void providerAction(DEV_COCKPIT_PROVIDER, "runQuickAction", action.id).catch(reportError);
	};

	const copyUrl = (url: string) => {
		void navigator.clipboard
			.writeText(url)
			.then(() => {
				setCopiedUrl(true);
				if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
				copyTimerRef.current = window.setTimeout(() => {
					copyTimerRef.current = null;
					setCopiedUrl(false);
				}, 1500);
			})
			.catch(reportError);
	};

	return (
		<div className="flex h-full flex-col gap-2.5" onClick={(e) => e.stopPropagation()}>
			{/* Header: active project switcher + quick folder / terminal / refresh controls */}
			<div className="flex items-center gap-1.5" data-no-drag>
				<TerminalIcon size={15} className="shrink-0 text-accent" />
				<select
					aria-label={t("devCockpit.project")}
					className="h-7 min-w-0 flex-1 cursor-pointer truncate rounded-lg bg-card px-2 text-[12.5px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--hairline)] outline-none focus:shadow-[inset_0_0_0_1px_var(--accent)] focus-visible:outline-2 focus-visible:outline-accent"
					value={activeProject?.path ?? ""}
					onMouseDown={onSelectActivate}
					onFocus={onSelectActivate}
					onBlur={onSelectBlur}
					onChange={(e) => selectProject(e.target.value)}
				>
					{!activeProject && (
						<option value="" className="bg-card text-text">
							{t("devCockpit.noProject")}
						</option>
					)}
					{recentProjects.map((p) => (
						<option key={p.path} value={p.path} className="bg-card text-text">
							{p.name}
						</option>
					))}
				</select>
				<IconButton
					title={t("devCockpit.openFolder")}
					aria-label={t("devCockpit.openFolder")}
					disabled={!activeProject}
					onClick={() => {
						setActionError(null);
						void providerAction(DEV_COCKPIT_PROVIDER, "openProject").catch(reportError);
					}}
				>
					<FolderOpenIcon size={13} />
				</IconButton>
				<IconButton
					title={t("devCockpit.openTerminal")}
					aria-label={t("devCockpit.openTerminal")}
					disabled={!activeProject}
					onClick={() => {
						setActionError(null);
						void providerAction(DEV_COCKPIT_PROVIDER, "openTerminal").catch(reportError);
					}}
				>
					<TerminalIcon size={13} />
				</IconButton>
				<IconButton
					title={t("devCockpit.refresh")}
					aria-label={t("devCockpit.refresh")}
					onClick={() => {
						setActionError(null);
						void providerAction(DEV_COCKPIT_PROVIDER, "refresh").catch(reportError);
					}}
				>
					<RefreshCwIcon size={13} />
				</IconButton>
			</div>

			{actionError && (
				<div className="flex items-center justify-between gap-2 rounded-xl bg-danger/14 px-3 py-1.5 text-[11.5px] font-semibold text-danger">
					<span className="min-w-0 truncate" title={actionError}>
						{actionError}
					</span>
					<button
						type="button"
						className="grid size-5 flex-none cursor-pointer place-items-center rounded-full text-danger transition-colors hover:bg-danger/20 focus-visible:outline-2 focus-visible:outline-accent"
						aria-label={t("common.dismiss")}
						title={t("common.dismiss")}
						onClick={() => setActionError(null)}
					>
						<XIcon size={11} />
					</button>
				</div>
			)}

			{/* Main 2-column grid: Git & Builds (left) + Listening Ports / QR Share (right) */}
			<div className="grid min-h-0 flex-1 grid-cols-[1fr_1.35fr] gap-2.5">
				{/* Git + active builds card */}
				<div className="flex min-h-0 flex-col justify-between gap-2 rounded-[18px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--hairline)]">
					<div className="flex flex-col gap-2">
						<div className="flex items-center justify-between gap-1.5">
							<SectionLabel>{t("devCockpit.git.title")}</SectionLabel>
							{git?.isRepo && (git.ahead > 0 || git.behind > 0) && (
								<span className="text-[11px] font-semibold text-text-dim tabular-nums">
									{git.ahead > 0 ? `↑${git.ahead}` : ""}
									{git.ahead > 0 && git.behind > 0 ? " " : ""}
									{git.behind > 0 ? `↓${git.behind}` : ""}
								</span>
							)}
						</div>

						{git?.isRepo ? (
							<>
								<div className="flex items-center gap-1.5 text-accent">
									<GitBranchIcon size={14} className="shrink-0" />
									<span className="truncate text-[13.5px] font-bold text-text" title={git.branch ?? undefined}>
										{git.branch ?? "HEAD"}
									</span>
								</div>
								{git.clean ? (
									<span className="inline-flex w-fit items-center gap-1 rounded-full bg-ok/14 px-2 py-0.5 text-[11px] font-semibold text-ok">
										<CheckIcon size={11} />
										{t("devCockpit.git.clean")}
									</span>
								) : (
									<div className="flex flex-wrap gap-1.5 text-[11px] font-semibold tabular-nums">
										{git.staged > 0 && (
											<span className="rounded-full bg-ok/15 px-2 py-0.5 text-ok">
												{t("devCockpit.git.staged", { n: git.staged })}
											</span>
										)}
										{git.unstaged > 0 && (
											<span className="rounded-full bg-warn/15 px-2 py-0.5 text-warn">
												{t("devCockpit.git.modified", { n: git.unstaged })}
											</span>
										)}
										{git.untracked > 0 && (
											<span className="rounded-full bg-white/8 px-2 py-0.5 text-text-dim">
												{t("devCockpit.git.untracked", { n: git.untracked })}
											</span>
										)}
										{git.conflicted > 0 && (
											<span className="rounded-full bg-danger/15 px-2 py-0.5 text-danger">
												{t("devCockpit.git.conflicted", { n: git.conflicted })}
											</span>
										)}
									</div>
								)}
							</>
						) : (
							<p className="text-[12px] text-text-dim">
								{activeProject ? t("devCockpit.git.notRepo") : t("devCockpit.noProject")}
							</p>
						)}
					</div>

					{builds.length > 0 && (
						<div className="flex flex-wrap items-center gap-1.5 border-t border-hairline pt-2">
							{builds.map((b) => (
								<span
									key={b.tool}
									className="inline-flex items-center gap-1 rounded-full bg-accent/16 px-2 py-0.5 text-[11px] font-semibold text-accent"
								>
									<LoaderCircleIcon size={11} className="animate-spin motion-reduce:animate-none" />
									{b.tool}
								</span>
							))}
						</div>
					)}
				</div>

				{/* Listening ports or inline QR Share view */}
				<div className="flex min-h-0 flex-col gap-2 rounded-[18px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--hairline)]">
					{qrPort ? (
						<div className="flex h-full flex-col justify-between gap-2" data-no-drag>
							<div className="flex items-center justify-between gap-2">
								<span className="min-w-0 truncate text-[12px] font-bold text-text tabular-nums">
									:{qrPort.port} · {qrPort.processName}
								</span>
								<IconButton
									title={t("devCockpit.qr.close")}
									aria-label={t("devCockpit.qr.close")}
									onClick={() => setQrPort(null)}
								>
									<XIcon size={13} />
								</IconButton>
							</div>
							{qrPort.lanExposed && qrPort.lanUrl ? (
								<div className="flex items-center gap-3">
									<QrCode value={qrPort.lanUrl} size={108} className="shrink-0 rounded-lg" />
									<div className="flex min-w-0 flex-1 flex-col gap-1.5">
										<span className="text-[11px] font-semibold text-ok">{t("devCockpit.qr.scanHint")}</span>
										<code className="truncate rounded bg-white/6 px-1.5 py-1 font-mono text-[11px] text-text-dim">
											{qrPort.lanUrl}
										</code>
										<button
											type="button"
											className="inline-flex w-fit cursor-pointer items-center gap-1 rounded-full bg-accent/18 px-2.5 py-1 text-[11px] font-semibold text-accent hover:bg-accent/26 focus-visible:outline-2 focus-visible:outline-accent"
											onClick={() => {
												if (qrPort.lanUrl) copyUrl(qrPort.lanUrl);
											}}
										>
											{copiedUrl ? <CheckIcon size={11} /> : <CopyIcon size={11} />}
											{copiedUrl ? t("devCockpit.qr.copied") : t("devCockpit.qr.copyUrl")}
										</button>
									</div>
								</div>
							) : (
								<div className="my-auto rounded-xl bg-warn/12 px-3 py-2.5 text-[11.5px]/[1.45] text-warn">
									{!qrPort.lanExposed
										? t("devCockpit.qr.localhostOnly", { bind: qrPort.bindAddr })
										: t("devCockpit.qr.noLanIp")}
								</div>
							)}
						</div>
					) : (
						<>
							<div className="flex items-center justify-between">
								<SectionLabel>{t("devCockpit.ports.title")}</SectionLabel>
								{ports.length > 0 && (
									<span className="text-[11px] font-semibold text-text-dim tabular-nums">{ports.length}</span>
								)}
							</div>
							{ports.length === 0 ? (
								<p className="my-auto text-[12px] text-text-dim">{t("devCockpit.ports.empty")}</p>
							) : (
								<ul
									className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/14"
									data-scroll
									data-no-drag
								>
									{ports.map((p) => {
										const confirming = confirmStopPid === p.pid;
										return (
											<li
												key={`${p.port}-${p.pid}`}
												className="flex h-7 items-center gap-1.5 rounded-lg px-1.5 text-[12px] hover:bg-white/5"
											>
												<button
													type="button"
													className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md text-left focus-visible:outline-2 focus-visible:outline-accent"
													title={t("devCockpit.ports.open", { url: p.url })}
													onClick={() => {
														setActionError(null);
														void providerAction(DEV_COCKPIT_PROVIDER, "openPort", p.port).catch(reportError);
													}}
												>
													<span className="font-bold text-accent tabular-nums">:{p.port}</span>
													<span className="min-w-0 truncate text-text-dim">{p.processName}</span>
													<span
														className={cn(
															"shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold",
															p.lanExposed ? "bg-ok/15 text-ok" : "bg-white/7 text-text-dim",
														)}
													>
														{p.lanExposed ? t("common.devPortsLan") : t("common.devPortsLocal")}
													</span>
													<ExternalLinkIcon size={10} className="shrink-0 text-text-dim" />
												</button>
												{confirming ? (
													<div className="flex items-center gap-1">
														<button
															type="button"
															className="cursor-pointer rounded-md bg-danger/20 px-1.5 py-0.5 text-[10.5px] font-bold text-danger hover:bg-danger/30 focus-visible:outline-2 focus-visible:outline-accent"
															onClick={() => {
																setConfirmStopPid(null);
																setActionError(null);
																void providerAction(DEV_COCKPIT_PROVIDER, "stopPort", p.pid).catch(reportError);
															}}
														>
															{t("devCockpit.ports.confirmStop")}
														</button>
														<button
															type="button"
															className="cursor-pointer rounded-md bg-white/8 px-1.5 py-0.5 text-[10.5px] text-text-dim hover:bg-white/14 focus-visible:outline-2 focus-visible:outline-accent"
															onClick={() => setConfirmStopPid(null)}
														>
															{t("devCockpit.cancel")}
														</button>
													</div>
												) : (
													<div className="flex items-center gap-0.5">
														<IconButton
															title={t("devCockpit.qr.share")}
															aria-label={t("devCockpit.qr.share")}
															onClick={() => {
																setCopiedUrl(false);
																setQrPort(p);
															}}
														>
															<QrCodeIcon size={12} />
														</IconButton>
														<IconButton
															title={t("devCockpit.ports.stop")}
															aria-label={t("devCockpit.ports.stop")}
															onClick={() => setConfirmStopPid(p.pid)}
														>
															<SquareIcon size={10} />
														</IconButton>
													</div>
												)}
											</li>
										);
									})}
								</ul>
							)}
						</>
					)}
				</div>
			</div>

			{/* Quick Actions strip (local settings only) */}
			<div className="flex flex-col gap-1.5" data-no-drag>
				<div className="flex items-center justify-between">
					<SectionLabel>{t("devCockpit.actions.title")}</SectionLabel>
					{quickActions.length === 0 && (
						<button
							type="button"
							className="cursor-pointer rounded-sm text-[11px] font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
							onClick={() => void command("open_settings").catch(() => {})}
						>
							{t("devCockpit.actions.configure")}
						</button>
					)}
				</div>
				{quickActions.length > 0 ? (
					<div className="flex max-h-18 flex-wrap gap-1.5 overflow-y-auto [scrollbar-width:none]" data-scroll>
						{quickActions.map((a) => {
							const run = runStates.get(a.id);
							const confirming = confirmActionId === a.id;
							return (
								<div key={a.id} className="inline-flex items-center gap-1">
									<button
										type="button"
										className={cn(
											"inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full bg-card px-3 text-[12px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent",
											run?.running && "bg-accent/18 text-accent shadow-[inset_0_0_0_1px_var(--accent)]",
											confirming && "bg-warn/18 text-warn shadow-[inset_0_0_0_1px_var(--color-warn)]",
										)}
										title={a.command}
										onClick={() => triggerAction(a)}
									>
										{run?.running ? (
											<LoaderCircleIcon size={12} className="animate-spin motion-reduce:animate-none" />
										) : (
											actionGlyph(a.icon)
										)}
										<span>{confirming ? t("devCockpit.actions.confirmRun", { label: a.label }) : a.label}</span>
										{!run?.running && run?.ok != null && (
											<span className={cn("text-[10px] font-bold tabular-nums", run.ok ? "text-ok" : "text-danger")}>
												{run.ok ? "✓" : `×${run.exitCode ?? ""}`}
											</span>
										)}
									</button>
									{confirming && (
										<button
											type="button"
											className="grid size-6 cursor-pointer place-items-center rounded-full bg-white/8 text-text-dim hover:bg-white/14 focus-visible:outline-2 focus-visible:outline-accent"
											title={t("devCockpit.cancel")}
											aria-label={t("devCockpit.cancel")}
											onClick={() => setConfirmActionId(null)}
										>
											<XIcon size={11} />
										</button>
									)}
								</div>
							);
						})}
					</div>
				) : (
					<p className="text-[11.5px] text-text-dim">{t("devCockpit.actions.empty")}</p>
				)}
			</div>
		</div>
	);
}
