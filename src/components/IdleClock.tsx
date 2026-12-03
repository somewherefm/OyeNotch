import { useLocale } from "../core/i18n";
import type { PetLiveState } from "../core/petState";
import { useNow } from "../modules/ai-agents/common/format";
import { DesktopPet } from "./DesktopPet";

/**
 * Resting island view: pairs the desktop pet on the left with the clock when
 * `showClock` is on (pet stays anchored in one spot), or gives the pet the full
 * notch width to roam around when the idle clock is off.
 */
export function IdleClock({
	showClock,
	pet,
	roamRangePx = 0,
}: {
	showClock: boolean;
	pet?: PetLiveState;
	roamRangePx?: number;
}) {
	const locale = useLocale();
	const now = useNow(5_000, showClock);
	const time = showClock ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(now) : null;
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
				className="pointer-events-none grid size-6 flex-none place-items-center"
				aria-hidden="true"
			>
				<DesktopPet pet={pet} size={24} roamRangePx={showClock ? 0 : roamRangePx} />
			</span>
			{time && <span className="text-[15px] font-semibold tracking-[0.01em] text-text tabular-nums">{time}</span>}
		</div>
	);
}
