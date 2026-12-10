import { AnimatePresence, motion, type TargetAndTransition, type Transition } from "motion/react";
import { useEffect, useState } from "react";
import { PET_POSES, type PetPose, petSettings, petSkinUrl, type SpriteFrame } from "../core/petSkins";
import { type PetLiveState, type PetMood, poseForMood } from "../core/petState";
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
 * Mood-specific body physics — strictly horizontal / seated motion (`y: 0`, no
 * up/down running or jumping) so the cat only looks and moves left or right.
 */
function moodMotion(mood: PetMood): { animate: TargetAndTransition; transition: Transition } {
	switch (mood) {
		case "groom":
		case "hud-mute":
			return {
				animate: { scaleX: 1, scaleY: 1, x: 0, y: 0, rotate: [0, -3.5, 2, 0], opacity: 1 },
				transition: { duration: 0.78, repeat: Infinity, ease: "easeInOut" },
			};
		case "yawn":
		case "hud-brightness":
			return {
				animate: {
					scaleX: [1, 0.96, 1.04, 1],
					scaleY: [1, 1.05, 0.98, 1],
					x: 0,
					y: 0,
					rotate: 0,
					opacity: 1,
				},
				transition: { duration: 1.8, repeat: Infinity, ease: "easeInOut" },
			};
		case "sleep":
			return {
				animate: { scaleX: [1, 1.03, 1], scaleY: [1, 0.97, 1], x: 0, y: 0, rotate: 0, opacity: 1 },
				transition: { duration: 2.6, repeat: Infinity, ease: "easeInOut" },
			};
		case "walk-left":
		case "walk-right":
			return {
				animate: { scaleX: 1, scaleY: 1, x: 0, y: 0, rotate: 0, opacity: 1 },
				transition: { duration: 0.25, ease: "easeOut" },
			};
		case "scratch-left":
			return {
				animate: { scaleX: 1, scaleY: 1, x: [0, -1.5, 0], y: 0, rotate: [0, -2.5, 0], opacity: 1 },
				transition: { duration: 0.48, repeat: Infinity, ease: "easeInOut" },
			};
		case "scratch-right":
			return {
				animate: { scaleX: 1, scaleY: 1, x: [0, 1.5, 0], y: 0, rotate: [0, 2.5, 0], opacity: 1 },
				transition: { duration: 0.48, repeat: Infinity, ease: "easeInOut" },
			};
		case "typing":
			return {
				animate: { scaleX: 1, scaleY: 1, x: [0, 0.9, 0], y: 0, rotate: [0, 1.5, 0], opacity: 1 },
				transition: { duration: 0.26, repeat: Infinity, ease: "easeInOut" },
			};
		case "curious":
			return {
				animate: {
					scaleX: 1,
					scaleY: 1,
					x: [-2, 0, 2, 0],
					y: 0,
					rotate: [-3, 0, 3, 0],
					opacity: 1,
				},
				transition: { duration: 2.16, repeat: Infinity, ease: "easeInOut" },
			};
		case "shocked":
		case "alert":
		case "hud-volume":
			return {
				animate: {
					scaleX: [1, 1.09, 0.96, 1],
					scaleY: [1, 1.04, 0.98, 1],
					x: [0, -2, 2, -1, 1, 0],
					y: 0,
					rotate: 0,
					opacity: 1,
				},
				transition: { duration: 0.5, ease: "easeOut" },
			};
		case "angry":
			return {
				animate: {
					scaleX: [1, 1.06, 1],
					scaleY: [1, 0.96, 1],
					x: [0, -2, 1.5, -1.6, 1.2, 0],
					y: 0,
					rotate: [0, -3, 2, -2, 1.5, 0],
					opacity: 1,
				},
				transition: { duration: 0.36, repeat: Infinity, ease: "easeInOut" },
			};
		case "sad":
			return {
				animate: {
					scaleX: 1.06,
					scaleY: 0.88,
					x: [-0.6, 0.6, -0.6],
					y: 0,
					rotate: [-2.5, 2.5, -2.5],
					opacity: [0.86, 0.78, 0.86],
				},
				transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" },
			};
		case "happy":
		case "music":
			return {
				animate: {
					scaleX: 1,
					scaleY: 1,
					x: [-2, 2, -2],
					y: 0,
					rotate: [-4, 4, -4],
					opacity: 1,
				},
				transition: { duration: 0.64, repeat: Infinity, ease: "easeInOut" },
			};
		case "working":
			return {
				animate: { scaleX: 1, scaleY: 1, x: [0, 1, 0], y: 0, rotate: 0, opacity: 1 },
				transition: { duration: 0.72, repeat: Infinity, ease: "easeInOut" },
			};
		default:
			return {
				animate: { scaleX: 1, scaleY: [1, 1.02, 1], x: 0, y: 0, rotate: 0, opacity: 1 },
				transition: { duration: 2.8, repeat: Infinity, ease: "easeInOut" },
			};
	}
}

/**
 * Tiny Rosé Pine emotion emblem & typing keyboard tucked beside the cat (fits
 * cleanly inside the 28px notch, never mirrored when the cat looks left/right).
 */
function PetEmblem({ mood, size }: { mood: PetMood; size: number }) {
	const left = size - 1;
	let node: React.ReactNode = null;
	let positionClass = "top-0";

	if (mood === "curious") {
		node = (
			<motion.span
				key="curious"
				className="font-extrabold text-[11px] leading-none text-[#f6c177] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.5 }}
				animate={{ opacity: 1, scale: [1, 1.12, 1], rotate: [-6, 6, -6] }}
				exit={{ opacity: 0, scale: 0.6 }}
				transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
			>
				?
			</motion.span>
		);
	} else if (mood === "shocked") {
		node = (
			<motion.span
				key="shocked"
				className="font-extrabold text-[10px] leading-none tracking-tight text-[#eb6f92] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.4 }}
				animate={{ opacity: 1, scale: [1.15, 1, 1.1] }}
				exit={{ opacity: 0, scale: 0.5 }}
				transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut" }}
			>
				!?
			</motion.span>
		);
	} else if (mood === "angry") {
		node = (
			<motion.svg
				key="angry"
				width="11"
				height="11"
				viewBox="0 0 12 12"
				fill="none"
				className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.5 }}
				animate={{ opacity: 1, scale: [0.95, 1.16, 0.95] }}
				exit={{ opacity: 0, scale: 0.5 }}
				transition={{ duration: 0.42, repeat: Infinity, ease: "easeInOut" }}
			>
				<path
					d="M2 4.5H4.5V2M10 4.5H7.5V2M2 7.5H4.5V10M10 7.5H7.5V10"
					stroke="#eb6f92"
					strokeWidth="1.6"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</motion.svg>
		);
	} else if (mood === "sad") {
		// Gloomy mini raincloud + Foam teardrop so the sad mood is unmistakable.
		node = (
			<motion.svg
				key="sad"
				width="14"
				height="14"
				viewBox="0 0 16 16"
				fill="none"
				className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.7 }}
				animate={{ opacity: [0.75, 1, 0.75] }}
				exit={{ opacity: 0, scale: 0.6 }}
				transition={{ duration: 2.0, repeat: Infinity, ease: "easeInOut" }}
			>
				<path d="M4.5 8.5h7a2.2 2.2 0 0 0 .3-4.38A3.2 3.2 0 0 0 5.6 3.5a2.5 2.5 0 0 0-1.1 5Z" fill="#6e6a86" />
				<path d="M5.5 10.2c0 0-1.2 1.5-1.2 2.4a1.2 1.2 0 0 0 2.4 0c0-.9-1.2-2.4-1.2-2.4Z" fill="#9ccfd8" />
				<path d="M10.2 10.8c0 0-1 1.3-1 2a1 1 0 0 0 2 0c0-.7-1-2-1-2Z" fill="#9ccfd8" opacity="0.85" />
			</motion.svg>
		);
	} else if (mood === "happy") {
		node = (
			<motion.svg
				key="happy"
				width="11"
				height="11"
				viewBox="0 0 12 12"
				fill="none"
				className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.5 }}
				animate={{ opacity: [0.82, 1, 0.82], scale: [0.92, 1.14, 0.92], rotate: [-8, 8, -8] }}
				exit={{ opacity: 0, scale: 0.5 }}
				transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
			>
				<path d="M6 10.2S1.5 7.3 1.5 4.3A2.4 2.4 0 0 1 6 3a2.4 2.4 0 0 1 4.5 1.3c0 3-4.5 5.9-4.5 5.9Z" fill="#ebbcba" />
			</motion.svg>
		);
	} else if (mood === "music") {
		node = (
			<motion.span
				key="music"
				className="font-bold text-[10.5px] leading-none text-[#c4a7e7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.5 }}
				animate={{ opacity: [0.75, 1, 0.75], rotate: [-10, 10, -10] }}
				exit={{ opacity: 0, scale: 0.5 }}
				transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}
			>
				♪
			</motion.span>
		);
	} else if (mood === "typing") {
		// Tiny Rosé Pine keyboard right in front of the cat's tapping paws.
		positionClass = "bottom-0.5";
		node = (
			<motion.svg
				key="typing"
				width="15"
				height="10"
				viewBox="0 0 16 11"
				fill="none"
				className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
				initial={{ opacity: 0, scale: 0.6 }}
				animate={{ opacity: 1, scale: 1 }}
				exit={{ opacity: 0, scale: 0.6 }}
				transition={{ duration: 0.18 }}
			>
				<rect
					x="0.75"
					y="1.5"
					width="14.5"
					height="8.5"
					rx="2"
					fill="var(--overlay)"
					stroke="var(--text-dim)"
					strokeWidth="1"
				/>
				<motion.rect
					x="2.5"
					y="3.3"
					width="2.2"
					height="1.7"
					rx="0.4"
					fill="var(--accent)"
					animate={{ opacity: [1, 0.35, 1] }}
					transition={{ duration: 0.28, repeat: Infinity }}
				/>
				<motion.rect
					x="5.7"
					y="3.3"
					width="2.2"
					height="1.7"
					rx="0.4"
					fill="var(--rose)"
					animate={{ opacity: [0.35, 1, 0.35] }}
					transition={{ duration: 0.28, repeat: Infinity }}
				/>
				<motion.rect
					x="8.9"
					y="3.3"
					width="2.2"
					height="1.7"
					rx="0.4"
					fill="#9ccfd8"
					animate={{ opacity: [1, 0.4, 1] }}
					transition={{ duration: 0.34, repeat: Infinity }}
				/>
				<rect x="12.1" y="3.3" width="1.6" height="1.7" rx="0.4" fill="#908caa" />
				<rect x="4" y="6.6" width="8" height="1.6" rx="0.6" fill="#c4a7e7" opacity="0.8" />
			</motion.svg>
		);
	}

	return (
		<span
			aria-hidden="true"
			className={`pointer-events-none absolute flex items-center justify-center ${positionClass}`}
			style={{ left }}
		>
			<AnimatePresence mode="wait">{node}</AnimatePresence>
		</span>
	);
}

/**
 * Stepped-frame desktop pet rendered inside the idle notch.
 * Smoothly glides horizontally when `roamRangePx > 0` (`idleClock` OFF) and
 * stays anchored in place when `roamRangePx === 0` (`idleClock` ON).
 * Strictly `pointer-events: none` so it never steals clicks.
 */
export function DesktopPet({
	pet,
	pose = "sit",
	size = 24,
	roamRangePx = 0,
}: {
	pet?: PetLiveState;
	pose?: PetPose;
	size?: number;
	/** Max horizontal roam distance from center in px (`0` = anchored in place). */
	roamRangePx?: number;
}) {
	const fallbackEnabled = useSetting(petSettings.enabled);
	const fallbackSkin = useSetting(petSettings.skin);

	const enabled = pet ? pet.enabled : fallbackEnabled;
	if (!enabled) return null;

	const skin = pet ? pet.skin : fallbackSkin;
	const mood: PetMood = pet ? pet.mood : "idle";
	const frame = pet ? pet.frame : PET_POSES[pose][0];
	const roamOffsetPx = pet && roamRangePx > 0 ? Math.round(pet.posX * roamRangePx) : 0;
	const walking = pet?.walking ?? false;
	const moveDurationSec = (pet?.moveDurationMs ?? 320) / 1000;
	const body = moodMotion(mood);

	return (
		<motion.div
			aria-hidden="true"
			className="pointer-events-none relative grid place-items-center"
			animate={{ x: roamOffsetPx }}
			transition={
				walking
					? { duration: moveDurationSec, ease: "easeInOut" }
					: { type: "spring", stiffness: 260, damping: 24, mass: 0.8 }
			}
		>
			<motion.span
				key={mood}
				className="pointer-events-none relative grid origin-bottom place-items-center"
				initial={{ scaleX: 1.06, scaleY: 0.94, opacity: 0.9 }}
				animate={body.animate}
				transition={body.transition}
			>
				<PetSprite skin={skin} frame={frame} size={size} />
				{mood === "sad" && (
					<motion.span
						aria-hidden="true"
						className="pointer-events-none absolute rounded-full bg-[#9ccfd8] shadow-[0_0_3px_#9ccfd8]"
						style={{
							width: Math.max(2, size * 0.11),
							height: Math.max(3, size * 0.16),
							left: size * 0.62,
							top: size * 0.44,
						}}
						animate={{ opacity: [0.35, 1, 0.35] }}
						transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
					/>
				)}
			</motion.span>
			<PetEmblem mood={mood} size={size} />
		</motion.div>
	);
}

export type PreviewMoodId =
	| "idle"
	| "groom"
	| "yawn"
	| "sleep"
	| "walk"
	| "typing"
	| "curious"
	| "shocked"
	| "angry"
	| "sad"
	| "happy";

/** Live animated preview bar used in Settings → Appearance → Desktop Pet. */
export function PetLivePreview({ skin, previewMood }: { skin: string; previewMood: PreviewMoodId }) {
	const [walkDir, setWalkDir] = useState<"walk-right" | "walk-left">("walk-right");
	const [frameIndex, setFrameIndex] = useState(0);

	// Ping-pong walk back and forth when inspecting the walk animation.
	useEffect(() => {
		if (previewMood !== "walk") return;
		setWalkDir("walk-right");
		const id = window.setInterval(() => {
			setWalkDir((d) => (d === "walk-right" ? "walk-left" : "walk-right"));
		}, 2_200);
		return () => window.clearInterval(id);
	}, [previewMood]);

	const mood: PetMood = previewMood === "walk" ? walkDir : previewMood;
	const { pose, intervalMs } = poseForMood(mood);
	const frames = PET_POSES[pose];

	useEffect(() => {
		setFrameIndex(0);
		if (frames.length <= 1 || intervalMs <= 0) return;
		const id = window.setInterval(() => {
			setFrameIndex((i) => (i + 1) % frames.length);
		}, intervalMs);
		return () => window.clearInterval(id);
	}, [frames.length, intervalMs]);

	const live: PetLiveState = {
		enabled: true,
		skin,
		mood,
		frame: frames[frameIndex % frames.length],
		bob: false,
		posX: previewMood === "walk" ? (walkDir === "walk-right" ? 0.72 : -0.72) : 0,
		moveDurationMs: 2_100,
		walking: previewMood === "walk",
		bubble: null,
	};

	return (
		<div className="relative flex h-12 w-full items-center justify-center overflow-hidden rounded-xl bg-black px-4 shadow-[inset_0_0_0_1px_var(--hairline)]">
			<DesktopPet pet={live} size={32} roamRangePx={previewMood === "walk" ? 96 : 0} />
		</div>
	);
}

/**
 * Floating time-aware speech bubble rendered outside `Surface` (never clipped,
 * strictly `pointer-events: none`, no `data-hit` so clicks pass straight through).
 */
export function PetBubble({ text, offsetX = 0 }: { text: string | null; offsetX?: number }) {
	const clampedX = Math.max(-44, Math.min(44, Math.round(offsetX)));
	return (
		<AnimatePresence>
			{text && (
				<motion.div
					aria-hidden="true"
					className="pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--card)_95%,transparent)] px-2.5 py-0.5 text-[11px] font-semibold text-text shadow-[0_6px_16px_-6px_rgba(0,0,0,0.8),inset_0_0_0_1px_var(--hairline)]"
					initial={{ opacity: 0, y: -4, scale: 0.92, x: clampedX }}
					animate={{ opacity: 1, y: 0, scale: 1, x: clampedX }}
					exit={{ opacity: 0, y: -3, scale: 0.94, x: clampedX }}
					transition={{ duration: 0.24, ease: "easeOut" }}
				>
					<span className="mr-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" />
					{text}
				</motion.div>
			)}
		</AnimatePresence>
	);
}
