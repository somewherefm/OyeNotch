import { motion, useReducedMotion } from "motion/react";
import { Badge } from "../../../components/Glyph";
import { Marquee } from "../../../components/Marquee";
import type { Activity } from "../types";

/** Left slot of the compact pill: badge + title (or nothing for a level). */
export function ActivityCompactLeft({ activity: a }: { activity: Activity }) {
	return (
		<>
			<Badge icon={a.icon} image={a.image} color={a.color ?? "var(--accent)"} size={24} glyphSize={12} />
			{a.style !== "level" && <Marquee text={a.title} className="max-w-50 text-[13px] font-semibold" />}
		</>
	);
}

/** Right slot: a level bar (volume), or the progress in %. */
export function ActivityCompactRight({ activity: a }: { activity: Activity }) {
	const reducedMotion = useReducedMotion();
	const color = a.color ?? "var(--accent)";
	const progress = a.progress != null ? Math.min(1, Math.max(0, a.progress)) : null;
	if (a.style === "level" && progress != null) {
		return (
			<>
				<div className="relative h-1.5 w-24 flex-none overflow-hidden rounded-full bg-white/14">
					<motion.div
						className="absolute inset-0 origin-left rounded-[inherit]"
						style={{ background: color }}
						initial={false}
						animate={{ scaleX: progress }}
						transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }}
					/>
				</div>
				<span className="min-w-5.5 text-right text-[12px] font-semibold text-text-dim tabular-nums">
					{Math.round(progress * 100)}
				</span>
			</>
		);
	}
	return progress != null ? (
		<span className="min-w-5.5 text-right text-[12px] font-semibold text-text-dim tabular-nums">
			{Math.round(progress * 100)}%
		</span>
	) : null;
}
