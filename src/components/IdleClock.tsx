import { useLocale } from "../core/i18n";
import { useNow } from "../modules/ai-agents/common/format";

/** Time in the resting island, paired with a reserved 24×24 slot on the left for the desktop pet. */
export function IdleClock({ showClock }: { showClock: boolean }) {
	const locale = useLocale();
	const now = useNow(5_000, showClock);
	const time = showClock ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(now) : null;
	return (
		<div className="flex h-full items-center justify-between px-3.5">
			<span
				data-pet-slot="idle"
				className="pointer-events-none grid size-6 flex-none place-items-center"
				aria-hidden="true"
			/>
			{time && <span className="text-[15px] font-semibold tracking-[0.01em] text-text tabular-nums">{time}</span>}
		</div>
	);
}
