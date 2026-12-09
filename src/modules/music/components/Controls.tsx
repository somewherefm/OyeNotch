import { PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { type MusicState, musicAction } from "../hooks/useMusic";

export function Controls({ music }: { music: MusicState }) {
	const t = useT();
	const playPauseLabel = t(music.playing ? "common.musicPause" : "common.musicPlay");
	return (
		<div className="flex items-center gap-3.5">
			<CtrlButton label={t("common.musicPrev")} disabled={!music.canPrevious} onClick={() => musicAction("previous")}>
				<SkipBackIcon size={20} fill="currentColor" />
			</CtrlButton>
			<CtrlButton label={playPauseLabel} big onClick={() => musicAction("toggle")}>
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span
						key={music.playing ? "pause" : "play"}
						initial={{ scale: 0.4, opacity: 0, rotate: -30 }}
						animate={{ scale: 1, opacity: 1, rotate: 0 }}
						exit={{ scale: 0.4, opacity: 0, rotate: 30 }}
						transition={{ type: "spring", stiffness: 500, damping: 28 }}
						style={{ display: "grid" }}
					>
						{music.playing ? <PauseIcon size={26} fill="currentColor" /> : <PlayIcon size={26} fill="currentColor" />}
					</motion.span>
				</AnimatePresence>
			</CtrlButton>
			<CtrlButton label={t("common.musicNext")} disabled={!music.canNext} onClick={() => musicAction("next")}>
				<SkipForwardIcon size={20} fill="currentColor" />
			</CtrlButton>
		</div>
	);
}

function CtrlButton({
	label,
	children,
	onClick,
	disabled,
	big,
}: {
	label: string;
	children: ReactNode;
	onClick: () => void;
	disabled?: boolean;
	big?: boolean;
}) {
	return (
		<motion.button
			type="button"
			aria-label={label}
			title={label}
			className={cn(
				"grid size-9 place-items-center rounded-full text-text transition-[background,opacity] duration-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-30",
				big && "size-10.5",
			)}
			disabled={disabled}
			whileHover={{ scale: 1.08 }}
			whileTap={{ scale: 0.86 }}
			transition={{ type: "spring", stiffness: 600, damping: 22 }}
			onClick={(e) => {
				e.stopPropagation();
				onClick();
			}}
		>
			{children}
		</motion.button>
	);
}
