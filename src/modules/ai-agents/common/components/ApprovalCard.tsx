import { CheckIcon, ShieldAlertIcon, TerminalIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "../../../../core/cn";
import { useT } from "../../../../core/i18n";
import { useNow } from "../format";
import type { ApprovalDecision, PendingApproval } from "../types";

/**
 * Antigravity `PreToolUse` approval UI:
 * - `compact` (minimized notch peek): clean single-row notification with tool
 *   name, project/timer, and Allow / Reject buttons — no cramped command box.
 * - full (`expanded` panel): shows the complete command/file preview alongside
 *   Allow, Reject, and CLI fallback buttons.
 */
export function ApprovalCard({
	approval,
	extraCount = 0,
	compact = false,
	onDecide,
}: {
	approval: PendingApproval;
	extraCount?: number;
	compact?: boolean;
	onDecide: (id: string, decision: ApprovalDecision) => Promise<unknown> | undefined;
}) {
	const t = useT();
	const now = useNow(500, true);
	const [busy, setBusy] = useState(false);

	const remainingSec = Math.max(0, Math.ceil((approval.expiresAt - now) / 1000));

	const decide = async (e: React.MouseEvent, decision: ApprovalDecision) => {
		e.stopPropagation();
		if (busy) return;
		setBusy(true);
		try {
			await onDecide(approval.id, decision);
		} finally {
			setBusy(false);
		}
	};

	if (compact) {
		return (
			<div data-no-drag className="flex h-full items-center justify-between gap-2.5 px-1">
				<div className="flex min-w-0 flex-1 items-center gap-2.5">
					<span className="grid size-9 flex-none place-items-center rounded-full bg-warn/18 text-warn">
						<ShieldAlertIcon size={17} />
					</span>
					<div className="flex min-w-0 flex-1 flex-col">
						<div className="flex items-center gap-1.5">
							<span className="truncate font-mono text-[13px] font-bold text-text">{approval.toolName}</span>
							{extraCount > 0 && (
								<span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-text-dim tabular-nums">
									+{extraCount}
								</span>
							)}
						</div>
						<span className="truncate text-[11.5px] text-text-dim tabular-nums">
							{approval.project} · <span className={remainingSec <= 10 ? "text-warn" : undefined}>{remainingSec}s</span>
						</span>
					</div>
				</div>

				<div className="flex shrink-0 items-center gap-1.5">
					<button
						type="button"
						disabled={busy}
						onClick={(e) => void decide(e, "allow")}
						className="flex cursor-pointer items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[12px] font-bold text-base transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
					>
						<CheckIcon size={13} strokeWidth={3} />
						<span>{t("antigravity.hooks.allow")}</span>
					</button>
					<button
						type="button"
						disabled={busy}
						onClick={(e) => void decide(e, "deny")}
						className="flex cursor-pointer items-center gap-1 rounded-full bg-danger/20 px-3 py-1.5 text-[12px] font-bold text-danger transition-colors hover:bg-danger/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-50"
					>
						<XIcon size={13} strokeWidth={3} />
						<span>{t("antigravity.hooks.deny")}</span>
					</button>
				</div>
			</div>
		);
	}

	return (
		<div
			data-no-drag
			className="flex flex-col gap-2.5 rounded-2xl border border-accent/35 bg-card/95 px-3.5 py-3 shadow-[0_0_24px_-12px_rgba(196,167,231,0.5)]"
		>
			<div className="flex items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-1.5">
					<ShieldAlertIcon size={14} className="shrink-0 text-warn" />
					<span className="shrink-0 rounded-md bg-warn/16 px-1.5 py-0.5 font-mono text-[11px] font-bold text-warn">
						{approval.toolName}
					</span>
					<span className="truncate text-[11.5px] font-medium text-text-dim">{approval.project}</span>
					{extraCount > 0 && (
						<span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-text-dim tabular-nums">
							+{extraCount}
						</span>
					)}
				</div>
				<span
					className={cn(
						"shrink-0 font-mono text-[11px] tabular-nums",
						remainingSec <= 10 ? "text-warn" : "text-text-dim",
					)}
				>
					{remainingSec}s
				</span>
			</div>

			<div className="line-clamp-2 break-all rounded-lg bg-base/75 px-2.5 py-2 font-mono text-[11.5px] leading-snug text-text ring-1 ring-hairline">
				{approval.preview}
			</div>

			<div className="flex items-center gap-1.5">
				<button
					type="button"
					disabled={busy}
					onClick={(e) => void decide(e, "allow")}
					className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-base transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
				>
					<CheckIcon size={13} strokeWidth={3} />
					<span>{t("antigravity.hooks.allow")}</span>
				</button>
				<button
					type="button"
					disabled={busy}
					onClick={(e) => void decide(e, "deny")}
					className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-danger/20 px-3 py-1.5 text-[12px] font-bold text-danger transition-colors hover:bg-danger/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-50"
				>
					<XIcon size={13} strokeWidth={3} />
					<span>{t("antigravity.hooks.deny")}</span>
				</button>
				<button
					type="button"
					disabled={busy}
					title={t("antigravity.hooks.askCliDesc")}
					onClick={(e) => void decide(e, "ask")}
					className="flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg bg-white/8 px-2.5 py-1.5 text-[11.5px] font-semibold text-text-dim transition-colors hover:bg-white/14 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
				>
					<TerminalIcon size={12} />
					<span>{t("antigravity.hooks.askCli")}</span>
				</button>
			</div>
		</div>
	);
}
