import {
	CheckIcon,
	ClipboardIcon,
	CopyIcon,
	ExternalLinkIcon,
	FolderOpenIcon,
	PowerIcon,
	RefreshCwIcon,
	ShieldAlertIcon,
	SmartphoneIcon,
	UploadIcon,
	XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QrCode } from "../../../components/QrCode";
import { SectionLabel } from "../../../components/ui/text";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { useNow } from "../../ai-agents/common/format";
import { type BridgeState, PHONE_BRIDGE_PROVIDER } from "../types";

function formatBytes(n: number | null): string {
	if (!n || n < 1024) return `${n ?? 0} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
	return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPin(pin: string): string {
	return pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}

function formatRemainingMin(targetMs: number | null, now: number): string | null {
	if (!targetMs || targetMs <= now) return null;
	const mins = Math.max(1, Math.ceil((targetMs - now) / 60_000));
	return `${mins}m`;
}

/**
 * Self-hosted LAN Phone Bridge panel:
 * - Strictly opt-in (starts OFF) with one-click kill switch and auto-stop countdown.
 * - Pairing is QR + PIN ONLY (no manual-IP entry path advertised in the UI).
 * - Incoming files are staged on Shelf and never auto-opened; links require explicit click.
 */
export function PhoneBridgePanel({ state }: { state: BridgeState | undefined }) {
	const t = useT();
	const running = state?.running ?? false;
	const now = useNow(15_000, running);
	const [busy, setBusy] = useState(false);
	const [copiedId, setCopiedId] = useState<string | null>(null);
	const copyTimerRef = useRef<number | null>(null);

	useEffect(
		() => () => {
			if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
		},
		[],
	);

	const run = async (action: string, payload?: unknown) => {
		setBusy(true);
		try {
			await providerAction(PHONE_BRIDGE_PROVIDER, action, payload);
		} catch (err) {
			console.error(err);
		} finally {
			setBusy(false);
		}
	};

	const copyIncoming = async (id: string) => {
		try {
			await providerAction(PHONE_BRIDGE_PROVIDER, "copy_incoming", id);
			setCopiedId(id);
			if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
			copyTimerRef.current = window.setTimeout(() => {
				copyTimerRef.current = null;
				setCopiedId((cur) => (cur === id ? null : cur));
			}, 1500);
		} catch (err) {
			console.error(err);
		}
	};

	if (!running) {
		return (
			<div className="flex h-full flex-col justify-between gap-3" onClick={(e) => e.stopPropagation()}>
				<div className="flex items-start gap-3 rounded-[18px] bg-card px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--hairline)]">
					<span className="grid size-10 flex-none place-items-center rounded-xl bg-accent/15 text-accent">
						<SmartphoneIcon size={20} />
					</span>
					<div className="flex min-w-0 flex-1 flex-col gap-1">
						<span className="text-[14.5px] font-bold text-text">{t("phoneBridge.title")}</span>
						<p className="text-[12px]/[1.45] text-text-dim">{t("phoneBridge.offDesc")}</p>
						<p className="text-[11px]/[1.4] text-text-dim">{t("phoneBridge.securityNote")}</p>
					</div>
				</div>

				{state?.error && (
					<div
						className="flex items-center gap-2 rounded-xl bg-danger/12 px-3 py-2 text-[12px] font-semibold text-danger"
						title={state.error}
					>
						<ShieldAlertIcon size={14} className="flex-none" />
						<span className="min-w-0 break-words">{state.error}</span>
					</div>
				)}

				<div className="flex items-center justify-between gap-3">
					<button
						type="button"
						className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-card/85 px-3 py-2 text-[12px] font-semibold text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
						onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "open_download_dir")}
					>
						<FolderOpenIcon size={13} />
						<span>{t("phoneBridge.openFolder")}</span>
					</button>
					<button
						type="button"
						disabled={busy}
						className="flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[12.5px] font-bold text-base transition-opacity hover:opacity-92 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
						onClick={() => void run("start")}
					>
						<PowerIcon size={14} />
						<span>{t("phoneBridge.start")}</span>
					</button>
				</div>
			</div>
		);
	}

	const autoStopLeft = formatRemainingMin(state?.autoStopAt ?? null, now);
	const locked = state?.lockedUntil != null && state.lockedUntil > now;

	return (
		<div className="flex h-full flex-col gap-2.5" onClick={(e) => e.stopPropagation()}>
			{/* Persistent Bridge ON bar + one-click kill switch */}
			<div className="flex items-center justify-between gap-2 rounded-2xl bg-card px-3 py-2 shadow-[inset_0_0_0_1px_var(--hairline)]">
				<div className="flex min-w-0 items-center gap-2">
					<span className="size-2 shrink-0 animate-pulse rounded-full bg-ok shadow-[0_0_8px_var(--color-ok)] motion-reduce:animate-none" />
					<span className="min-w-0 truncate text-[12.5px] font-bold text-text">{t("phoneBridge.bridgeOn")}</span>
					{state && state.pairedCount > 0 && (
						<span className="shrink-0 rounded-full bg-ok/16 px-2 py-0.5 text-[10.5px] font-semibold text-ok tabular-nums">
							{t("phoneBridge.pairedCount", { n: state.pairedCount })}
						</span>
					)}
					{autoStopLeft && (
						<span className="shrink-0 text-[11px] font-semibold text-text-dim tabular-nums">
							{t("phoneBridge.autoStopIn", { time: autoStopLeft })}
						</span>
					)}
				</div>
				<button
					type="button"
					disabled={busy}
					className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-danger/18 px-2.5 py-1 text-[11.5px] font-bold text-danger transition-colors hover:bg-danger/26 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
					onClick={() => void run("stop")}
				>
					<PowerIcon size={12} />
					<span>{t("phoneBridge.stop")}</span>
				</button>
			</div>

			{state?.error && (
				<div
					className="flex items-center gap-2 rounded-xl bg-danger/14 px-3 py-1.5 text-[11.5px] font-semibold text-danger"
					title={state.error}
				>
					<ShieldAlertIcon size={13} className="flex-none" />
					<span className="min-w-0 break-words">{state.error}</span>
				</div>
			)}

			{locked && (
				<div className="flex items-center gap-2 rounded-xl bg-danger/14 px-3 py-1.5 text-[11.5px] font-semibold text-danger">
					<ShieldAlertIcon size={13} className="flex-none" />
					<span>{t("phoneBridge.lockedBanner")}</span>
				</div>
			)}

			<div className="grid min-h-0 flex-1 grid-cols-[184px_1fr] gap-2.5">
				{/* Left: QR + PIN pairing card (QR + PIN only — no manual IP advertised) */}
				<div className="flex flex-col items-center justify-between rounded-[18px] bg-card px-3 py-3 text-center shadow-[inset_0_0_0_1px_var(--hairline)]">
					<span className="text-[11px] font-bold uppercase tracking-[0.06em] text-text-dim">
						{t("phoneBridge.scanToPair")}
					</span>
					{state?.pairUrl ? (
						<QrCode value={state.pairUrl} size={116} className="rounded-xl" />
					) : (
						<span className="text-[11.5px] text-text-dim">{t("phoneBridge.noLanIp")}</span>
					)}
					<div className="flex w-full items-center justify-between gap-1 rounded-xl bg-white/6 px-2.5 py-1.5">
						<div className="flex flex-col items-start">
							<span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-text-dim">
								{t("common.phonePinLabel")}
							</span>
							<span className="font-mono text-[15px] font-bold tracking-[0.14em] text-accent tabular-nums">
								{state?.pin ? formatPin(state.pin) : "------"}
							</span>
						</div>
						<button
							type="button"
							disabled={busy}
							title={t("phoneBridge.refreshPin")}
							aria-label={t("phoneBridge.refreshPin")}
							className="grid size-7 cursor-pointer place-items-center rounded-lg bg-white/6 text-text-dim transition-colors hover:bg-white/12 hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
							onClick={() => void run("regenerate_pin")}
						>
							<RefreshCwIcon size={12} className={cn(busy && "animate-spin motion-reduce:animate-none")} />
						</button>
					</div>
					<span className="text-[10px] text-text-dim">{t("phoneBridge.lanHttpHint")}</span>
				</div>

				{/* Right: PC -> Phone + Phone -> PC transfer lists */}
				<div className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-0.5 [scrollbar-width:none]" data-scroll>
					{/* Send to Phone */}
					<div className="flex flex-col gap-1.5 rounded-[16px] bg-card px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--hairline)]">
						<div className="flex items-center justify-between gap-2">
							<SectionLabel>{t("phoneBridge.sendToPhone")}</SectionLabel>
							<div className="flex items-center gap-1">
								<button
									type="button"
									className="flex cursor-pointer items-center gap-1 rounded-lg bg-accent/16 px-2 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/24 focus-visible:outline-2 focus-visible:outline-accent"
									onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "share_file")}
								>
									<UploadIcon size={11} />
									<span>{t("phoneBridge.shareFile")}</span>
								</button>
								<button
									type="button"
									className="flex cursor-pointer items-center gap-1 rounded-lg bg-white/7 px-2 py-1 text-[11px] font-semibold text-text-dim transition-colors hover:bg-white/12 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
									onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "share_clipboard")}
								>
									<ClipboardIcon size={11} />
									<span>{t("phoneBridge.shareClipboard")}</span>
								</button>
							</div>
						</div>
						{state?.outgoing.length ? (
							<div className="flex flex-col gap-1">
								{state.outgoing.map((item) => (
									<div
										key={item.id}
										className="flex items-center justify-between gap-2 rounded-lg bg-white/4 px-2 py-1 text-[11.5px]"
									>
										<span className="min-w-0 truncate font-semibold text-text">{item.label}</span>
										<div className="flex flex-none items-center gap-1.5">
											{item.kind === "file" && (
												<span className="text-[10.5px] text-text-dim tabular-nums">{formatBytes(item.size)}</span>
											)}
											<button
												type="button"
												aria-label={t("common.phoneRemoveItem")}
												title={t("common.phoneRemoveItem")}
												className="grid size-5 cursor-pointer place-items-center rounded-md text-text-dim hover:bg-white/10 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
												onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "remove_outgoing", item.id)}
											>
												<XIcon size={11} />
											</button>
										</div>
									</div>
								))}
							</div>
						) : (
							<span className="text-[11px] text-text-dim">{t("phoneBridge.outgoingEmpty")}</span>
						)}
					</div>

					{/* Received from Phone */}
					<div className="flex flex-col gap-1.5 rounded-[16px] bg-card px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--hairline)]">
						<div className="flex items-center justify-between gap-2">
							<SectionLabel>{t("phoneBridge.received")}</SectionLabel>
							<button
								type="button"
								className="flex cursor-pointer items-center gap-1 rounded-lg bg-white/6 px-2 py-0.5 text-[10.5px] font-semibold text-text-dim hover:bg-white/12 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
								onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "open_download_dir")}
							>
								<FolderOpenIcon size={11} />
								<span>{t("phoneBridge.openFolder")}</span>
							</button>
						</div>
						{state?.incoming.length ? (
							<div className="flex flex-col gap-1">
								{state.incoming.map((item) => (
									<div
										key={item.id}
										className="flex items-center justify-between gap-2 rounded-lg bg-white/4 px-2 py-1.5 text-[11.5px]"
									>
										<div className="flex min-w-0 flex-1 flex-col">
											<span className="truncate font-semibold text-text">{item.text ?? item.name}</span>
											<span className="text-[10px] text-text-dim tabular-nums">
												{item.kind === "file"
													? `${formatBytes(item.size)} · ${t("phoneBridge.stagedOnShelf")}`
													: t("phoneBridge.inClipboard")}
											</span>
										</div>
										{item.kind === "text" && (
											<div className="flex flex-none items-center gap-1">
												<button
													type="button"
													title={t("phoneBridge.copy")}
													aria-label={t("phoneBridge.copy")}
													className="grid size-6 cursor-pointer place-items-center rounded-md bg-white/8 text-text-dim hover:bg-white/14 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
													onClick={() => void copyIncoming(item.id)}
												>
													{copiedId === item.id ? <CheckIcon size={11} className="text-ok" /> : <CopyIcon size={11} />}
												</button>
												{item.url && (
													<button
														type="button"
														title={t("phoneBridge.openLink")}
														aria-label={t("phoneBridge.openLink")}
														className="grid size-6 cursor-pointer place-items-center rounded-md bg-accent/18 text-accent hover:bg-accent/28 focus-visible:outline-2 focus-visible:outline-accent"
														onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "open_incoming_link", item.id)}
													>
														<ExternalLinkIcon size={11} />
													</button>
												)}
											</div>
										)}
									</div>
								))}
							</div>
						) : (
							<span className="text-[11px] text-text-dim">{t("phoneBridge.incomingEmpty")}</span>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
