import { AlertCircleIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useMemo, useState, type WheelEvent } from "react";
import { command } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useLocale, useT } from "../../../core/i18n";
import { useNow } from "../../ai-agents/common/format";
import { DAY_MS, dayDots, eventsOn, sameDay, startOfDay } from "../events";
import type { CalEvent, CalendarState } from "../types";

/** The wheel over the calendar flips months at most this often. */
const WHEEL_STEP_MS = 220;
/** Event rows under the date; more become "+N". */
const MAX_ROWS = 3;
/** "Join" shows from this long before a call. */
const JOIN_LEAD_MS = 15 * 60_000;

/** First day of the week for a locale (1 = Monday … 7 = Sunday). */
function firstDayOfWeek(locale: string): number {
	try {
		const l = new Intl.Locale(locale) as Intl.Locale & {
			getWeekInfo?: () => { firstDay: number };
			weekInfo?: { firstDay: number };
		};
		return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1;
	} catch {
		return 1;
	}
}

/** ISO week number (Monday weeks; week 1 holds the first Thursday). */
function isoWeek(d: Date): number {
	const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
	t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
	const week1 = new Date(t.getFullYear(), 0, 4);
	return 1 + Math.round(((t.getTime() - week1.getTime()) / DAY_MS - 3 + ((week1.getDay() + 6) % 7)) / 7);
}

/** Six rows of seven days covering `month`, starting on the locale's first weekday. */
function monthGrid(month: Date, firstDay: number): Date[] {
	const first = new Date(month.getFullYear(), month.getMonth(), 1);
	const offset = (first.getDay() - (firstDay % 7) + 7) % 7;
	return Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - offset + i));
}

const openLink = (url: string | null) => {
	if (url?.startsWith("https://")) command("open_external", { url });
};

/** Clock, the focused day's events, and the month with a dot per calendar on busy days. */
export function ClockPanel({ calendar, highlight }: { calendar?: CalendarState; highlight?: string }) {
	const t = useT();
	const locale = useLocale();
	const now = useNow(1000);
	const today = new Date(now);
	const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
	const [selected, setSelected] = useState<Date | null>(null);

	const events = calendar?.events;
	const calendars = calendar?.calendars;
	const dots = useMemo(() => dayDots(events ?? [], calendars ?? []), [events, calendars]);
	const colors = useMemo(() => new Map((calendars ?? []).map((c) => [c.key, c.color])), [calendars]);
	const hasSources = !!calendars?.length;
	const hasSyncError = Boolean(
		calendar?.google.error ||
			calendar?.feeds.some((f) => f.error !== null) ||
			calendar?.calendars.some((c) => c.error !== null),
	);

	const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(now);
	const seconds = String(today.getSeconds()).padStart(2, "0");
	const firstDay = firstDayOfWeek(locale);
	const days = monthGrid(month, firstDay);
	// Trim a trailing week that belongs entirely to the next month.
	const rows = days.slice(35).every((d) => d.getMonth() !== month.getMonth()) ? 5 : 6;
	const weekdays = days.slice(0, 7).map((d) => new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(d));
	const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);
	const fullDateFormat = new Intl.DateTimeFormat(locale, {
		weekday: "long",
		year: "numeric",
		month: "long",
		day: "numeric",
	});
	const onCurrentMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();

	// Left side: today, or the picked day and how far away it is.
	const focus = selected ?? today;
	const longDate = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(focus);
	const distance = Math.round((startOfDay(focus).getTime() - startOfDay(today).getTime()) / DAY_MS);
	const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(distance, "day");
	// Today lists what's left of it; other days list everything.
	const dayEvents = eventsOn(events ?? [], focus).filter((e) => !sameDay(focus, today) || e.allDay || e.end > now);
	const shown = dayEvents.slice(0, dayEvents.length > MAX_ROWS ? MAX_ROWS - 1 : MAX_ROWS);
	const hourFormat = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });

	const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
	const goToday = () => {
		setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
		setSelected(null);
	};

	const [lastWheel, setLastWheel] = useState(0);
	const onWheel = (e: WheelEvent) => {
		if (Math.abs(e.deltaY) < 4 || e.timeStamp - lastWheel < WHEEL_STEP_MS) return;
		setLastWheel(e.timeStamp);
		shift(Math.sign(e.deltaY));
	};

	const row = (e: CalEvent) => {
		const live = e.start <= now && now < e.end;
		const joinable = !!e.meetingUrl && !e.allDay && e.start - JOIN_LEAD_MS <= now && now < e.end;
		const clickable = !!e.url?.startsWith("https://");
		const tooltip = [e.title, e.location].filter(Boolean).join("\n");
		const content = (
			<>
				<span
					className={cn(
						"min-w-9.5 flex-none text-[11px] font-[650] text-text-dim tabular-nums",
						live && "text-(--cal-color)",
					)}
				>
					{e.allDay ? t("calendar.allDay") : e.start < startOfDay(focus).getTime() ? "…" : hourFormat.format(e.start)}
				</span>
				<span className="min-w-0 flex-1 truncate font-[550] text-text-dim">{e.title || t("calendar.untitled")}</span>
			</>
		);
		return (
			<li
				key={e.id}
				className={cn(
					"flex h-6 items-center gap-1 rounded-[7px] bg-card/70 pr-1 pl-2 text-[12px] shadow-[inset_2.5px_0_0_var(--cal-color)] transition-colors hover:bg-card",
					e.id === highlight &&
						"bg-[color-mix(in_srgb,var(--cal-color)_18%,transparent)] hover:bg-[color-mix(in_srgb,var(--cal-color)_18%,transparent)]",
				)}
				style={{ "--cal-color": colors.get(e.calendar) ?? "#908caa" } as React.CSSProperties}
			>
				{clickable ? (
					<button
						type="button"
						className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[5px] text-left focus-visible:outline-2 focus-visible:outline-accent"
						title={tooltip}
						onClick={() => openLink(e.url)}
					>
						{content}
					</button>
				) : (
					<div className="flex h-full min-w-0 flex-1 cursor-default items-center gap-2" title={tooltip}>
						{content}
					</div>
				)}
				{joinable && (
					<button
						type="button"
						className="h-4.5 flex-none cursor-pointer rounded-[9px] bg-(--cal-color) px-2 text-[10.5px] font-bold text-base focus-visible:outline-2 focus-visible:outline-accent"
						onClick={(ev) => {
							ev.stopPropagation();
							openLink(e.meetingUrl);
						}}
					>
						{t("calendar.join")}
					</button>
				)}
			</li>
		);
	};

	return (
		<div className="flex h-full items-stretch justify-between gap-6 px-1" onClick={(e) => e.stopPropagation()}>
			<div
				className={cn(
					"flex min-w-0 flex-col justify-center gap-1",
					(hasSources || hasSyncError) && "flex-1 justify-start gap-0.75 pt-1.5",
				)}
			>
				<span
					className={cn(
						"text-[44px]/none font-[650] tracking-[-0.02em] tabular-nums",
						(hasSources || hasSyncError) && "text-[36px]/none",
					)}
				>
					{time}
					<span className="ml-1 text-[16px] font-semibold text-text-dim">{seconds}</span>
				</span>
				<span className="min-w-0 truncate text-[13.5px] font-semibold text-text-dim first-letter:uppercase">
					{longDate}
				</span>
				<span className="min-w-0 truncate text-[12px] text-text-dim first-letter:uppercase">
					{selected && !sameDay(selected, today) ? relative : t("clock.week", { n: isoWeek(focus) })}
				</span>
				{hasSyncError && (
					<span className="mt-0.5 inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-warn">
						<AlertCircleIcon size={11} className="shrink-0" aria-hidden="true" />
						<span className="truncate">{t("common.calendarSyncError")}</span>
					</span>
				)}
				{hasSources && (
					<ul className="mt-1.5 flex min-w-0 list-none flex-col gap-0.5">
						{shown.map(row)}
						{dayEvents.length > shown.length && (
							<li className="pl-2 text-[11px] text-text-dim tabular-nums">
								{t("calendar.more", { n: dayEvents.length - shown.length })}
							</li>
						)}
						{dayEvents.length === 0 && (
							<li className="pl-2 text-[11px] text-text-dim">
								{calendar?.loading ? t("common.calendarLoading") : t("calendar.free")}
							</li>
						)}
					</ul>
				)}
			</div>

			<div className="flex w-63 flex-none flex-col justify-center gap-1" data-scroll onWheel={onWheel}>
				<div className="flex h-5.5 items-center gap-1">
					<span className="min-w-0 flex-1 truncate text-[13px] font-[650] first-letter:uppercase">{monthLabel}</span>
					{(!onCurrentMonth || selected) && (
						<button
							type="button"
							className="h-5 shrink-0 cursor-pointer rounded-[10px] bg-danger/16 px-2 text-[11px] font-[650] text-danger transition-colors hover:bg-danger/24 focus-visible:outline-2 focus-visible:outline-accent"
							onClick={goToday}
						>
							{t("clock.today")}
						</button>
					)}
					<button
						type="button"
						className="grid size-5.5 shrink-0 cursor-pointer place-items-center rounded-full text-text-dim transition-colors hover:bg-white/8 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
						title={t("clock.prev")}
						aria-label={t("clock.prev")}
						onClick={() => shift(-1)}
					>
						<ChevronLeftIcon size={14} />
					</button>
					<button
						type="button"
						className="grid size-5.5 shrink-0 cursor-pointer place-items-center rounded-full text-text-dim transition-colors hover:bg-white/8 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
						title={t("clock.next")}
						aria-label={t("clock.next")}
						onClick={() => shift(1)}
					>
						<ChevronRightIcon size={14} />
					</button>
				</div>
				<div className="grid grid-cols-7 gap-x-0.5 gap-y-px">
					{weekdays.map((w, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: weekday labels can repeat (narrow format), and the order is fixed
						<span key={`w${i}`} className="h-3.5 text-center text-[10px] font-[650] text-text-dim uppercase">
							{w}
						</span>
					))}
					{days.slice(0, rows * 7).map((d) => {
						const isToday = sameDay(d, today);
						const isSelected = !!(selected && sameDay(d, selected));
						const classes = cn(
							"relative h-5.25 cursor-pointer rounded-[7px] text-[11.5px] font-[550] text-text-dim tabular-nums hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-accent",
							d.getMonth() !== month.getMonth() && "opacity-50",
							isSelected && "text-text shadow-[inset_0_0_0_1.5px_var(--accent)]",
							isToday && "bg-danger font-[750] text-base hover:bg-danger",
						);
						const marks = dots.get(d.toDateString());
						return (
							<button
								type="button"
								key={d.toDateString()}
								aria-label={fullDateFormat.format(d)}
								aria-current={isToday ? "date" : undefined}
								aria-pressed={isSelected}
								className={classes}
								onClick={() => {
									setSelected(isToday ? null : d);
									if (d.getMonth() !== month.getMonth()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
								}}
							>
								{d.getDate()}
								{marks && (
									<span className="pointer-events-none absolute inset-x-0 bottom-px flex justify-center gap-0.5">
										{marks.map((c) => (
											<i
												key={c}
												className="size-0.75 rounded-full"
												style={{ background: isToday ? "var(--base)" : c }}
											/>
										))}
									</span>
								)}
							</button>
						);
					})}
				</div>
			</div>
		</div>
	);
}
