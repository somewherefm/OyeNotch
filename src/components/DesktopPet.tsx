import { AnimatePresence, motion } from "motion/react";
import { PET_POSES, type PetPose, petSettings, petSkinUrl, type SpriteFrame } from "../core/petSkins";
import type { PetLiveState } from "../core/petState";
import { useSetting } from "../core/settings";

const SHEET_COLS = 8;
const SHEET_ROWS = 4;

/** Renders a single crisp 32×32 pixel-art frame from a 256×128 coat sheet. */
export function PetSprite({
	skin,
	frame,
	size = 24,
	className,
}: {
	skin: string;
	frame: SpriteFrame;
	size?: number;
	className?: string;
}) {
	const url = petSkinUrl(skin);
	if (!url) return null;
	const [col, row] = frame;
	return (
		<span
			aria-hidden="true"
			className={className}
			style={{
				display: "inline-block",
				width: size,
				height: size,
				backgroundImage: `url(${url})`,
				backgroundRepeat: "no-repeat",
				backgroundSize: `${size * SHEET_COLS}px ${size * SHEET_ROWS}px`,
				backgroundPosition: `${-col * size}px ${-row * size}px`,
				imageRendering: "pixelated",
				pointerEvents: "none",
				flexShrink: 0,
			}}
		/>
	);
}

/**
 * Stepped-frame desktop pet rendered inside the idle notch's reserved 24×24 slot.
 * Strictly `pointer-events: none` so it never causes layout shift or steals clicks.
 */
export function DesktopPet({ pet, pose = "sit", size = 24 }: { pet?: PetLiveState; pose?: PetPose; size?: number }) {
	const fallbackEnabled = useSetting(petSettings.enabled);
	const fallbackSkin = useSetting(petSettings.skin);

	const enabled = pet ? pet.enabled : fallbackEnabled;
	if (!enabled) return null;

	const skin = pet ? pet.skin : fallbackSkin;
	const frame = pet ? pet.frame : PET_POSES[pose][0];
	const bob = pet?.bob ?? false;

	return (
		<motion.span
			aria-hidden="true"
			className="pointer-events-none grid place-items-center"
			animate={bob ? { y: [0, -1.5, 0] } : { y: 0 }}
			transition={bob ? { duration: 0.68, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
		>
			<PetSprite skin={skin} frame={frame} size={size} />
		</motion.span>
	);
}

/**
 * Floating time-aware speech bubble rendered outside `Surface` (never clipped,
 * strictly `pointer-events: none`, no `data-hit` so clicks pass straight through).
 */
export function PetBubble({ text }: { text: string | null }) {
	return (
		<AnimatePresence>
			{text && (
				<motion.div
					aria-hidden="true"
					className="pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#1f1d2e]/95 px-2.5 py-0.5 text-[11px] font-semibold text-text shadow-[0_6px_16px_-6px_rgba(25,23,36,0.85),inset_0_0_0_1px_var(--hairline)]"
					initial={{ opacity: 0, y: -4, scale: 0.92 }}
					animate={{ opacity: 1, y: 0, scale: 1 }}
					exit={{ opacity: 0, y: -3, scale: 0.94 }}
					transition={{ duration: 0.22, ease: "easeOut" }}
				>
					<span className="mr-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" />
					{text}
				</motion.div>
			)}
		</AnimatePresence>
	);
}
