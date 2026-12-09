import { motion, useReducedMotion } from "motion/react";
import { DesktopPet } from "../../../components/DesktopPet";
import { Badge } from "../../../components/Glyph";
import { useT } from "../../../core/i18n";
import { petSettings } from "../../../core/petConfig";
import { useSetting } from "../../../core/settings";
import { classifyLevelHud, resolveHudLayout } from "../hudModel";
import type { Activity } from "../types";

/** Full-bleed Rosé Pine liquid-fill layer rendered inside the compact notch pill. */
export function LevelHudBackground({ activity }: { activity: Activity }) {
	const reducedMotion = useReducedMotion();
	const hud = classifyLevelHud(activity);
	const fillScale = hud.muted ? 1 : hud.progress;

	return (
		<div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
			<motion.div
				className="absolute inset-y-0 left-0 w-full origin-left"
				style={{
					background: hud.muted
						? `linear-gradient(90deg, color-mix(in srgb, ${hud.accent} 22%, transparent), color-mix(in srgb, ${hud.accent} 10%, transparent))`
						: `linear-gradient(90deg, color-mix(in srgb, ${hud.accent} 16%, transparent), color-mix(in srgb, ${hud.accent} 34%, transparent))`,
					boxShadow:
						!hud.muted && hud.progress > 0.01
							? `inset -2px 0 0 ${hud.accent}, 0 0 12px color-mix(in srgb, ${hud.accent} 42%, transparent)`
							: undefined,
				}}
				initial={false}
				animate={{ scaleX: fillScale }}
				transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 460, damping: 36 }}
			/>
		</div>
	);
}

/** Left HUD slot: Rosé Pine glyph badge + Option C reacting mini pet (omitted in Option A fallback). */
export function LevelHudLeft({ activity }: { activity: Activity }) {
	const petEnabled = useSetting(petSettings.enabled);
	const hud = classifyLevelHud(activity);
	const { showPet } = resolveHudLayout(petEnabled);

	return (
		<div className="flex items-center gap-1.5">
			<Badge icon={activity.icon} image={activity.image} color={hud.accent} size={24} glyphSize={12} />
			{showPet && (
				<span data-hud-pet={hud.kind} className="pointer-events-none grid size-6 flex-none place-items-center">
					<DesktopPet pose={hud.petPose} size={22} />
				</span>
			)}
		</div>
	);
}

/** Right HUD slot: crisp precision bar + tabular readout (`68%` or `Muted`). */
export function LevelHudRight({ activity }: { activity: Activity }) {
	const t = useT();
	const reducedMotion = useReducedMotion();
	const hud = classifyLevelHud(activity);

	return (
		<div className="flex items-center gap-2">
			<div className="relative h-1.5 w-24 flex-none overflow-hidden rounded-full bg-white/14">
				<motion.div
					className="absolute inset-0 origin-left rounded-[inherit]"
					style={{ background: hud.accent }}
					initial={false}
					animate={{ scaleX: hud.muted ? 0 : hud.progress }}
					transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }}
				/>
			</div>
			<span
				className="min-w-8 shrink-0 whitespace-nowrap text-right text-[12px] font-bold tabular-nums"
				style={{ color: hud.muted ? hud.accent : "var(--text)" }}
			>
				{hud.muted ? t("system.volume.muted") : `${hud.percent}%`}
			</span>
		</div>
	);
}
