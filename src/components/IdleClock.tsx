import { useLocale } from "../core/i18n";
import type { PetLiveState } from "../core/petState";
import { useNow } from "../modules/ai-agents/common/format";
import { DesktopPet } from "./DesktopPet";

/** Time in the resting island, paired with the 24×24 desktop pet slot on the left. */
export function IdleClock({ showClock, pet }: { showClock: boolean; pet?: PetLiveState }) {
	const locale = useLocale();
	const now = useNow(5_000, showClock);
	const time = showClock ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(now) : null;
	return (
		<div
			className={
				showClock ? "flex h-full items-center justify-between px-3.5" : "flex h-full items-center justify-center"
			}
		>
			<span
				data-pet-slot="idle"
				className="pointer-events-none grid size-6 flex-none place-items-center"
				aria-hidden="true"
			>
				<DesktopPet pet={pet} size={24} />
			</span>
			{time && <span className="text-[15px] font-semibold tracking-[0.01em] text-text tabular-nums">{time}</span>}
		</div>
	);
}
