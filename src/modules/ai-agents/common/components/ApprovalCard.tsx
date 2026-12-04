import { CheckIcon, ShieldAlertIcon, TerminalIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "../../../../core/cn";
import { useT } from "../../../../core/i18n";
import { useNow } from "../format";
import type { ApprovalDecision, PendingApproval } from "../types";

/**
 * Snug Rosé Pine approval card for Antigravity `PreToolUse` hooks.
 * Rendered both inside the notch peek and at the top of the expanded panel so
 * Allow / Deny / CLI fallback work with one click in either state.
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

	return (
		<div
			data-no-drag
			className={cn(
				"flex flex-col gap-2 rounded-2xl border border-accent/35 bg-card/95",
				compact ? "h-full justify-between px-3 py-2.5" : "px-3.5 py-3 shadow-[0_0_24px_-12px_rgba(196,167,231,0.5)]",
			)}
		>
			<div className="flex items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-1.5">
					<ShieldAlertIcon size={14} className="shrink-0 text-warn" />
					<span className="shrink-0 rounded-md bg-warn/16 px-1.5 py-0.5 font-mono text-[11px] font-bold text-warn">
						{approval.toolName}
					</span>
					<span className="truncate text-[11.5px] font-medium text-text-dim">{approval.project}</span>
					{extraCount > 0 && (
						<span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-text-dim">
							+{extraCount}
						</span>
					)}
				</div>
				<span className="shrink-0 font-mono text-[11px] text-text-faint tabular-nums">{remainingSec}s</span>
			</div>

			<div className="truncate rounded-lg bg-black/45 px-2.5 py-1.5 font-mono text-[11.5px] text-text ring-1 ring-white/8">
				{approval.preview}
			</div>

			<div className="flex items-center gap-1.5">
				<button
					type="button"
					disabled={busy}
					onClick={(e) => void decide(e, "allow")}
					className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-[#191724] transition-opacity hover:opacity-90 disabled:opacity-50"
				>
					<CheckIcon size={13} strokeWidth={3} />
					<span>{t("antigravity.hooks.allow")}</span>
				</button>
				<button
					type="button"
					disabled={busy}
					onClick={(e) => void decide(e, "deny")}
					className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-err/18 px-3 py-1.5 text-[12px] font-bold text-err transition-colors hover:bg-err/28 disabled:opacity-50"
				>
					<XIcon size={13} strokeWidth={3} />
					<span>{t("antigravity.hooks.deny")}</span>
				</button>
				<button
					type="button"
					disabled={busy}
					title={t("antigravity.hooks.askCliDesc")}
					onClick={(e) => void decide(e, "ask")}
					className="flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg bg-white/8 px-2.5 py-1.5 text-[11.5px] font-semibold text-text-dim transition-colors hover:bg-white/14 hover:text-text disabled:opacity-50"
				>
					<TerminalIcon size={12} />
					<span>{t("antigravity.hooks.askCli")}</span>
				</button>
			</div>
		</div>
	);
}
