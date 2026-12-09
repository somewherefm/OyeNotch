import { MusicIcon } from "lucide-react";
import { motion } from "motion/react";
import { type PointerEvent, useEffect, useState } from "react";
import { Marquee } from "../../../components/Marquee";
import { useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { useSetting } from "../../../core/settings";
import { formatTime, type MusicState, musicAction, useLivePosition } from "../hooks/useMusic";
import { closePip, openPip, usePipOpen } from "../hooks/usePip";
import { musicSettings } from "../settings";
import { Artwork } from "./Artwork";
import { Controls } from "./Controls";
import { Visualizer } from "./Visualizer";
import { VolumeSliders } from "./VolumeSliders";
import { useMirrorVideo, YouTubeMirror } from "./YouTubeMirror";

const SEEK_STEP_MS = 5000;

/** Expanded now-playing panel. */
export function MusicPanel({
	music,
	accent,
	showVisualizer = true,
}: {
	music: MusicState | undefined;
	accent: string;
	showVisualizer?: boolean;
}) {
	const position = useLivePosition(music);
	const t = useT();
	const island = useIsland();
	const pinned = usePipOpen();
	const videoEnabled = useSetting(musicSettings.video);
	const mirror = useMirrorVideo(music?.youtubeId);
	const [scrubMs, setScrubMs] = useState<number | null>(null);
	// While pinned, only the pinned window plays the video.
	const video = videoEnabled && !pinned ? mirror : null;

	useEffect(() => () => island.keepOpen(false, "music-seek"), [island]);

	if (!music?.available) {
		return (
			<div className="flex h-full items-center justify-center gap-2.5 text-[14px] font-semibold text-text-dim">
				<MusicIcon size={26} />
				<span>{t("music.nothingPlaying")}</span>
			</div>
		);
	}

	const duration = music.durationMs ?? 0;
	const shownPos = scrubMs ?? position;
	const progress = duration ? shownPos / duration : 0;
	const subtitle = [music.artist, music.album].filter(Boolean).join(" — ") || music.appName;
	const openPlayer = (e: React.MouseEvent) => {
		e.stopPropagation();
		musicAction("focus");
	};
	const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
		const r = e.currentTarget.getBoundingClientRect();
		if (r.width <= 0) return shownPos;
		const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
		return Math.round(ratio * duration);
	};

	return (
		<div className="flex h-full items-center gap-4.5" style={{ "--accent": accent } as React.CSSProperties}>
			{video ? (
				// YouTube in a browser: the video itself plays here (muted, in sync with the tab).
				<div className="group/video relative h-28 w-50 flex-none overflow-hidden rounded-2xl bg-black">
					<YouTubeMirror videoId={video} positionMs={position} playing={music.playing} live={!music.durationMs} />
					<button
						type="button"
						className="absolute top-1.5 right-1.5 rounded-[11px] bg-base/75 px-2.25 py-0.75 text-[11.5px] font-semibold text-text opacity-0 transition-[opacity,background] duration-200 group-focus-within/video:opacity-100 group-hover/video:opacity-100 hover:bg-base/92 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent"
						onClick={(e) => {
							e.stopPropagation();
							openPip();
						}}
					>
						{t("music.pin")}
					</button>
				</div>
			) : (
				<div className="relative flex-none">
					<button
						type="button"
						className="relative block rounded-[20px] text-left transition-[opacity,color,transform] duration-200 hover:opacity-82 focus-visible:outline-2 focus-visible:outline-accent active:scale-97"
						title={music.appName}
						aria-label={music.appName}
						onClick={openPlayer}
					>
						<Artwork src={music.thumbnail} size={112} radius={20} trackKey={music.title} glow={accent} />
						{music.appIcon && !pinned && (
							<span className="pointer-events-none absolute -right-1 -bottom-1 grid size-6.5 place-items-center rounded-[9px] bg-card shadow-[0_0_0_2.5px_var(--base)]">
								<img src={music.appIcon} alt="" draggable={false} className="size-4" />
							</span>
						)}
					</button>
					{pinned && (
						<button
							type="button"
							className="absolute inset-x-1.5 bottom-1.5 cursor-pointer rounded-[11px] bg-base/75 px-2.25 py-0.75 text-center text-[10.5px] font-semibold text-text transition-[opacity,background] duration-200 hover:bg-base/92 focus-visible:outline-2 focus-visible:outline-accent"
							title={t("music.unpin")}
							aria-label={t("music.unpin")}
							onClick={(e) => {
								e.stopPropagation();
								closePip();
							}}
						>
							{t("music.pinned")}
						</button>
					)}
				</div>
			)}

			<div className="flex h-28 min-w-0 flex-1 flex-col justify-between">
				<div className="flex items-start gap-3">
					<div className="min-w-0 flex-1">
						<button
							type="button"
							className="relative block w-full min-w-0 rounded text-left transition-[opacity,color,transform] duration-200 hover:opacity-82 focus-visible:outline-2 focus-visible:outline-accent active:scale-97"
							title={music.appName}
							onClick={openPlayer}
						>
							<Marquee text={music.title} className="text-[17px]/[1.3] font-[650] tracking-[-0.01em]" />
						</button>
						<Marquee text={subtitle} className="text-[13.5px]/[1.35] text-text-dim" />
					</div>
					{showVisualizer && (
						<Visualizer playing={music.playing} color={accent} height={30} barWidth={4.5} className="mt-1" />
					)}
				</div>

				<div className="flex items-center gap-2.5">
					<span className="min-w-9.5 text-[11px] text-text-dim tabular-nums">{formatTime(shownPos)}</span>
					<div
						data-no-drag
						role="slider"
						tabIndex={0}
						aria-label={t("common.musicSeek")}
						aria-valuemin={0}
						aria-valuemax={Math.round(duration)}
						aria-valuenow={Math.round(shownPos)}
						aria-valuetext={formatTime(shownPos)}
						className="group/seek flex h-4 flex-1 cursor-pointer touch-none items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
						onClick={(e) => e.stopPropagation()}
						onPointerDown={(e) => {
							if (!duration) return;
							e.stopPropagation();
							e.currentTarget.setPointerCapture(e.pointerId);
							island.keepOpen(true, "music-seek");
							const next = seekFromPointer(e);
							setScrubMs(next);
						}}
						onPointerMove={(e) => {
							if (!duration || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
							setScrubMs(seekFromPointer(e));
						}}
						onPointerUp={(e) => {
							if (!duration || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
							const next = seekFromPointer(e);
							setScrubMs(null);
							island.keepOpen(false, "music-seek");
							musicAction("seek", next);
						}}
						onLostPointerCapture={() => {
							setScrubMs(null);
							island.keepOpen(false, "music-seek");
						}}
						onKeyDown={(e) => {
							if (!duration) return;
							if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
								e.preventDefault();
								musicAction("seek", Math.max(0, shownPos - SEEK_STEP_MS));
							} else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
								e.preventDefault();
								musicAction("seek", Math.min(duration, shownPos + SEEK_STEP_MS));
							} else if (e.key === "Home") {
								e.preventDefault();
								musicAction("seek", 0);
							} else if (e.key === "End") {
								e.preventDefault();
								musicAction("seek", duration);
							}
						}}
					>
						<div className="relative h-1.25 w-full overflow-hidden rounded-full bg-white/14 transition-[height] duration-200 ease-[ease] group-hover/seek:h-2 group-focus-visible/seek:h-2">
							<motion.div
								className="absolute inset-0 origin-left rounded-[inherit] bg-[linear-gradient(90deg,color-mix(in_srgb,var(--accent)_70%,var(--text)),var(--text))]"
								initial={false}
								animate={{ scaleX: Math.min(1, progress) }}
								transition={scrubMs !== null ? { duration: 0 } : { type: "tween", ease: "linear", duration: 0.25 }}
							/>
						</div>
					</div>
					<span className="min-w-9.5 text-right text-[11px] text-text-dim tabular-nums">
						{duration ? `-${formatTime(Math.max(0, duration - shownPos))}` : "--:--"}
					</span>
				</div>

				<div className="-ml-1.5 flex items-center justify-between gap-3">
					<Controls music={music} />
					{/* Dragging a slider must not drag the island. */}
					<div className="flex min-w-0 flex-1 justify-end gap-1.5" data-no-drag>
						<VolumeSliders music={music} />
					</div>
				</div>
			</div>
		</div>
	);
}
