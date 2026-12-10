import { AnimatePresence, motion, type Transition } from "motion/react";
import type { ReactNode } from "react";
import { type Appearance, openedGlassTint } from "../../core/appearance";
import { cn } from "../../core/cn";
import { GlassProbes } from "./GlassProbes";
import { cornerRadius, type Geo } from "./geometry";
import { glowStyle } from "./Rim";

/**
 * The island's body: solid `#000` while collapsed/idle, transitioning to the
 * Rosé Pine acrylic tint + native frosted glass only when opened (`big`).
 * Content blurs out and in whenever `contentKey` changes.
 */
export function Surface({
	g,
	big,
	glassEnabled,
	look,
	transition,
	contentKey,
	rim,
	children,
}: {
	g: Geo;
	big: boolean;
	glassEnabled: boolean;
	look: Appearance;
	transition: Transition;
	contentKey: string;
	rim: ReactNode;
	children: ReactNode;
}) {
	const windows = look.style === "windows";
	const openedGlass = big && glassEnabled;
	return (
		<motion.div
			{...(openedGlass ? { "data-glass": true } : {})}
			className={cn(
				"absolute inset-0 overflow-hidden shadow-[0_10px_24px_-12px_rgba(0,0,0,0.65)] transition-shadow duration-400 ease-[ease]",
				big &&
					"shadow-[0_24px_56px_-16px_rgba(0,0,0,0.88),0_8px_24px_-10px_rgba(0,0,0,0.65),inset_0_-1px_0_rgba(255,255,255,0.07)]",
			)}
			style={rim ? glowStyle(look, big) : undefined}
			initial={false}
			animate={{
				...cornerRadius(g, windows),
				backgroundColor: openedGlass ? openedGlassTint(look.glass, look.theme) : big ? "var(--base)" : "var(--island)",
			}}
			transition={transition}
		>
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.div
					key={contentKey}
					className="absolute top-0 left-1/2 origin-top -translate-x-1/2"
					style={{ width: g.width, height: g.height }}
					initial={{ opacity: 0, scale: 0.9, filter: "blur(10px)" }}
					animate={{
						opacity: 1,
						scale: 1,
						filter: "blur(0px)",
						transition: { duration: 0.32, delay: 0.06, ease: [0.2, 0.9, 0.3, 1] },
					}}
					exit={{
						opacity: 0,
						scale: 0.94,
						filter: "blur(8px)",
						transition: { duration: 0.16, ease: "easeIn" },
					}}
				>
					{children}
				</motion.div>
			</AnimatePresence>
			{rim}
			{openedGlass && <GlassProbes />}
		</motion.div>
	);
}
