import { motion } from "motion/react";
import { cn } from "../../../../core/cn";
import { useT } from "../../../../core/i18n";
import { formatIn } from "../format";
import type { UsageLimit } from "../types";

/** Plan-limit meter: label, % used, animated bar and reset countdown. */
export function LimitBar({
	limit,
	color,
	now,
	stale = false,
}: {
	limit: UsageLimit;
	color: string;
	now: number;
	stale?: boolean;
}) {
	const t = useT();
	const pct = Math.max(0, Math.min(100, limit.usedPct));
	const tone = pct >= 90 ? "var(--color-danger)" : pct >= 75 ? "var(--color-warn)" : color;

	return (
		<div className={cn(stale && "opacity-80")}>
			<div className="mb-1.25 flex justify-between gap-2 text-[12.5px] font-semibold">
				<span className="truncate text-text-dim">{limit.label}</span>
				<span className="shrink-0 tabular-nums" style={{ color: tone }}>
					{Math.round(pct)}%
				</span>
			</div>
			<div className="h-1.75 overflow-hidden rounded-full bg-hairline">
				<motion.div
					className="h-full origin-left rounded-[inherit]"
					style={{ background: tone }}
					initial={{ scaleX: 0 }}
					animate={{ scaleX: pct / 100 }}
					transition={{ type: "spring", stiffness: 120, damping: 20 }}
				/>
			</div>
			{limit.resetsAt && limit.resetsAt > now && (
				<span className="mt-1 block text-[11px] text-text-dim tabular-nums">
					{t("agents.limit.resetsIn", { time: formatIn(t, limit.resetsAt, now) })}
				</span>
			)}
		</div>
	);
}
