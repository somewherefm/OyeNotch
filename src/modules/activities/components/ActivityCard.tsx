import { XIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Badge } from "../../../components/Glyph";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { ACTIVITIES_PROVIDER, type Activity } from "../types";

/** Opens what an activity points to: its link or app, or the module it came from. */
export function useOpenActivity() {
	const island = useIsland();
	return (a: Activity) => {
		if (a.source === "ask") island.expand("ask");
		else if (a.action) providerAction(ACTIVITIES_PROVIDER, "open", a.id);
	};
}

/** One activity, large: badge, caption, title, subtitle and progress. */
export function ActivityCard({ activity: a, compact = false }: { activity: Activity; compact?: boolean }) {
	const t = useT();
	const open = useOpenActivity();
	const reducedMotion = useReducedMotion();
	const color = a.color ?? "var(--accent)";
	const clickable = !!a.action || a.source === "ask";
	const hasDismiss = !compact && a.expiresAt == null;
	const progress = a.progress != null ? Math.min(1, Math.max(0, a.progress)) : null;

	const body = (
		<>
			<Badge icon={a.icon} image={a.image} color={color} size={compact ? 34 : 46} />
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				{a.caption && <span className="truncate text-[11.5px] font-semibold text-text-dim">{a.caption}</span>}
				<span className={cn("truncate text-[15px] font-[650]", compact && "text-[13.5px]")}>{a.title || " "}</span>
				{a.subtitle && (
					<span className={cn("line-clamp-2 text-[13px]/[1.35] text-text-dim", compact && "line-clamp-1 text-[12px]")}>
						{a.subtitle}
					</span>
				)}
				{progress != null && (
					<div className="mt-2 flex items-center gap-2.5">
						<div className="relative h-1.25 flex-1 overflow-hidden rounded-full bg-white/14">
							<motion.div
								className="absolute inset-0 origin-left rounded-[inherit]"
								style={{ background: color }}
								initial={false}
								animate={{ scaleX: progress }}
								transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 30 }}
							/>
						</div>
						<span className="text-[12px] font-semibold text-text-dim tabular-nums">{Math.round(progress * 100)}%</span>
					</div>
				)}
			</div>
		</>
	);

	const innerClass = cn(
		"flex w-full items-start gap-3.5 rounded-[14px] px-2.5 py-2 text-left",
		compact && "items-center gap-3 px-2 py-1.5",
		hasDismiss && "pr-8",
	);

	return (
		<div className="relative rounded-[14px] bg-card/70 shadow-[inset_0_0_0_1px_var(--hairline)]">
			{clickable ? (
				<button
					type="button"
					className={cn(
						innerClass,
						"cursor-pointer transition-colors hover:bg-white/6 focus-visible:outline-2 focus-visible:outline-accent",
					)}
					onClick={(e) => {
						e.stopPropagation();
						open(a);
					}}
				>
					{body}
				</button>
			) : (
				<div className={innerClass}>{body}</div>
			)}
			{hasDismiss && (
				<button
					type="button"
					className="absolute top-2 right-2 grid size-5.5 flex-none cursor-pointer place-items-center rounded-full text-text-dim transition-colors hover:bg-white/10 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
					aria-label={t("common.dismiss")}
					title={t("common.dismiss")}
					onClick={(e) => {
						e.stopPropagation();
						providerAction(ACTIVITIES_PROVIDER, "remove", a.id);
					}}
				>
					<XIcon size={12} />
				</button>
			)}
		</div>
	);
}
