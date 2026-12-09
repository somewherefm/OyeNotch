import { CheckIcon, GitBranchIcon, Music2Icon } from "lucide-react";
import { useProvider } from "../core/bridge";
import type { ContextKind } from "../core/foregroundContext";
import { useLocale } from "../core/i18n";
import type { PetLiveState } from "../core/petState";
import { useNow } from "../modules/ai-agents/common/format";
import { DEV_COCKPIT_PROVIDER, type DevCockpitState } from "../modules/dev-cockpit/types";
import { DesktopPet } from "./DesktopPet";

interface MusicSummary {
	available?: boolean;
	playing?: boolean;
	title?: string;
}

/**
 * Resting island view:
 * - In `dev` foreground context (with an active git repo): shows the compact Rosé Pine
 *   branch + dirty status mini-view alongside the pet.
 * - In `media` foreground context (with an active media session): shows the compact
 *   track title + playback dot alongside the pet.
 * - Otherwise (`default` / `quiet` / no context data): pairs the desktop pet on the left
 *   with the clock when `showClock` is on (stationary), or gives the pet the full notch
 *   width to roam around when `showClock` is off.
 */
export function IdleClock({
	showClock,
	pet,
	roamRangePx = 0,
	context = "default",
	petSize = 24,
	contextPetSize = 22,
	clockFontPx = 15,
}: {
	showClock: boolean;
	pet?: PetLiveState;
	roamRangePx?: number;
	context?: ContextKind;
	petSize?: number;
	contextPetSize?: number;
	clockFontPx?: number;
}) {
	const locale = useLocale();
	const devState = useProvider<DevCockpitState>(DEV_COCKPIT_PROVIDER);
	const musicState = useProvider<MusicSummary>("music");

	const git = context === "dev" && devState?.git?.isRepo ? devState.git : null;
	const media = context === "media" && musicState?.available && musicState.title ? musicState : null;
	const showContext = git !== null || media !== null;

	const now = useNow(5_000, showClock && !showContext);
	const time =
		showClock && !showContext
			? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(now)
			: null;

	if (git) {
		const dirtyCount = git.staged + git.unstaged + git.untracked + git.conflicted;
		const branch = git.branch || "HEAD";
		return (
			<div className="flex h-full w-full items-center justify-between gap-2 px-3">
				<div className="flex min-w-0 items-center gap-1.5">
					{pet?.enabled && (
						<span
							data-pet-slot="idle"
							aria-hidden="true"
							className="pointer-events-none grid size-6 flex-none place-items-center"
						>
							<DesktopPet pet={pet} size={contextPetSize} roamRangePx={0} />
						</span>
					)}
					<GitBranchIcon size={12} className="flex-none text-accent" />
					<span className="truncate text-[12px] font-semibold text-text">{branch}</span>
				</div>
				<span
					className={
						dirtyCount > 0
							? "flex flex-none items-center gap-1 text-[11px] font-bold text-warn tabular-nums"
							: "flex flex-none items-center text-ok"
					}
				>
					{dirtyCount > 0 ? (
						<>
							<span className="size-1.5 rounded-full bg-warn" />
							{dirtyCount}
						</>
					) : (
						<CheckIcon size={12} />
					)}
				</span>
			</div>
		);
	}

	if (media) {
		return (
			<div className="flex h-full w-full items-center justify-between gap-2 px-3">
				<div className="flex min-w-0 items-center gap-1.5">
					{pet?.enabled && (
						<span
							data-pet-slot="idle"
							aria-hidden="true"
							className="pointer-events-none grid size-6 flex-none place-items-center"
						>
							<DesktopPet pet={pet} size={contextPetSize} roamRangePx={0} />
						</span>
					)}
					<Music2Icon size={12} className="flex-none text-rose" />
					<span className="truncate text-[12px] font-semibold text-text">{media.title}</span>
				</div>
				<span
					className={
						media.playing
							? "size-1.5 flex-none animate-pulse rounded-full bg-accent"
							: "size-1.5 flex-none rounded-full bg-text-faint"
					}
				/>
			</div>
		);
	}

	return (
		<div
			className={
				showClock
					? "flex h-full items-center justify-between px-3.5"
					: "relative flex h-full w-full items-center justify-center"
			}
		>
			<span
				data-pet-slot="idle"
				className="pointer-events-none grid flex-none place-items-center"
				style={{ width: petSize, height: petSize }}
				aria-hidden="true"
			>
				<DesktopPet pet={pet} size={petSize} roamRangePx={showClock ? 0 : roamRangePx} />
			</span>
			{time && (
				<span
					className="font-semibold tracking-[0.01em] text-text tabular-nums"
					style={{ fontSize: `${clockFontPx}px` }}
				>
					{time}
				</span>
			)}
		</div>
	);
}
