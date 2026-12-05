import {
	CloudDrizzleIcon,
	CloudFogIcon,
	CloudIcon,
	CloudLightningIcon,
	CloudRainIcon,
	CloudSnowIcon,
	CloudSunIcon,
	DropletsIcon,
	LoaderCircleIcon,
	MapPinIcon,
	MoonStarIcon,
	RefreshCwIcon,
	SearchIcon,
	SunIcon,
	WindIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { command, providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useLocale, useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { useSetting } from "../../../core/settings";
import {
	conditionKeyForCode,
	formatDayLabel,
	formatHourLabel,
	formatLocationSubtitle,
	formatTemp,
	formatWind,
	sceneAccent,
} from "../sceneModel";
import { weatherSettings } from "../settings";
import { WEATHER_PROVIDER, type WeatherLocation, type WeatherSceneKind, type WeatherState } from "../types";
import { WeatherScene } from "./WeatherScene";

export function WeatherGlyph({
	scene,
	size = 16,
	className,
}: {
	scene?: WeatherSceneKind;
	size?: number;
	className?: string;
}) {
	switch (scene) {
		case "clear-day":
			return <SunIcon size={size} className={className} style={{ color: "#f6c177" }} />;
		case "clear-night":
			return <MoonStarIcon size={size} className={className} style={{ color: "#c4a7e7" }} />;
		case "partly-cloudy":
			return <CloudSunIcon size={size} className={className} style={{ color: "#ebbcba" }} />;
		case "fog":
			return <CloudFogIcon size={size} className={className} style={{ color: "#908caa" }} />;
		case "rain":
			return <CloudRainIcon size={size} className={className} style={{ color: "#9ccfd8" }} />;
		case "snow":
			return <CloudSnowIcon size={size} className={className} style={{ color: "#e0def4" }} />;
		case "storm":
			return <CloudLightningIcon size={size} className={className} style={{ color: "#eb6f92" }} />;
		default:
			return <CloudIcon size={size} className={className} style={{ color: "#908caa" }} />;
	}
}

export function WeatherPanel({ state }: { state?: WeatherState }) {
	const t = useT();
	const locale = useLocale();
	const island = useIsland();
	const unit = useSetting(weatherSettings.unit);
	const animations = useSetting(weatherSettings.animations);

	const [pickingCity, setPickingCity] = useState(false);
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [results, setResults] = useState<WeatherLocation[]>([]);
	const [searchError, setSearchError] = useState<string | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	const loc = state?.location ?? null;
	const current = state?.current ?? null;
	const showPicker = !loc || pickingCity;

	const takeKeyboard = () => {
		island.keepOpen(true, "weather");
		command("focus_island");
		window.setTimeout(() => inputRef.current?.focus(), 30);
	};

	const releaseKeyboard = () => {
		inputRef.current?.blur();
		island.keepOpen(false, "weather");
		command("restore_focus");
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: unmount cleanup only
	useEffect(() => () => island.keepOpen(false, "weather"), []);

	// Grab Win32 keyboard focus automatically whenever the city search opens
	// (the island uses WS_EX_NOACTIVATE so plain clicks never activate it).
	// biome-ignore lint/correctness/useExhaustiveDependencies: run only when picker toggles
	useEffect(() => {
		if (showPicker) takeKeyboard();
	}, [showPicker]);

	const runSearch = async (e: React.FormEvent) => {
		e.preventDefault();
		const q = query.trim();
		if (q.length < 2) return;
		setSearching(true);
		setSearchError(null);
		try {
			const res = await providerAction<{ results?: WeatherLocation[] }>(WEATHER_PROVIDER, "searchCity", { query: q });
			const list = res?.results ?? [];
			setResults(list);
			if (list.length === 0) setSearchError(t("weather.search.empty"));
		} catch (err) {
			setSearchError(err instanceof Error ? err.message : String(err));
		} finally {
			setSearching(false);
		}
	};

	const chooseCity = async (city: WeatherLocation) => {
		await providerAction(WEATHER_PROVIDER, "setLocation", city);
		releaseKeyboard();
		setPickingCity(false);
		setQuery("");
		setResults([]);
		setSearchError(null);
	};

	if (showPicker) {
		return (
			<div className="flex size-full flex-col gap-2.5" onClick={(e) => e.stopPropagation()}>
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<span className="grid size-7 place-items-center rounded-lg bg-ok/16 text-ok">
							<MapPinIcon size={14} />
						</span>
						<div className="flex flex-col">
							<span className="text-[13px] font-bold text-text">{t("weather.pickCity.title")}</span>
							<span className="text-[11px] text-text-dim">{t("weather.pickCity.desc")}</span>
						</div>
					</div>
					{loc && (
						<button
							type="button"
							className="cursor-pointer rounded-lg bg-white/8 px-2.5 py-1 text-[11.5px] font-semibold text-text-dim transition-colors hover:bg-white/14 hover:text-text"
							onClick={() => {
								releaseKeyboard();
								setPickingCity(false);
							}}
						>
							{t("weather.cancel")}
						</button>
					)}
				</div>

				<form onSubmit={(e) => void runSearch(e)} className="flex gap-2" data-no-drag>
					<div className="relative flex-1">
						<SearchIcon
							size={13}
							className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-text-faint"
						/>
						<input
							ref={inputRef}
							type="text"
							value={query}
							spellCheck={false}
							onChange={(e) => setQuery(e.target.value)}
							onMouseDown={takeKeyboard}
							onFocus={() => island.keepOpen(true, "weather")}
							onKeyDown={(e) => {
								if (e.key === "Escape") {
									e.preventDefault();
									releaseKeyboard();
									if (loc) setPickingCity(false);
								}
							}}
							placeholder={t("weather.search.placeholder")}
							className="w-full rounded-lg border border-white/10 bg-white/6 py-1.5 pr-3 pl-8 text-[12.5px] text-text outline-none select-text placeholder:text-text-faint focus:border-accent"
						/>
					</div>
					<button
						type="submit"
						onMouseDown={(e) => e.preventDefault()}
						disabled={searching || query.trim().length < 2}
						className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-[#191724] transition-opacity hover:opacity-90 disabled:opacity-45"
					>
						{searching ? <LoaderCircleIcon size={14} className="animate-spin" /> : t("weather.search.go")}
					</button>
				</form>

				{searchError && <div className="text-[11.5px] text-danger">{searchError}</div>}

				<div data-scroll className="min-h-0 flex-1 overflow-y-auto pr-0.5">
					<div className="flex flex-col gap-1">
						{results.map((city) => {
							const sub = formatLocationSubtitle(city);
							return (
								<button
									type="button"
									key={`${city.latitude}-${city.longitude}-${city.name}`}
									onClick={() => void chooseCity(city)}
									className="flex cursor-pointer items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-left transition-colors hover:bg-accent/18"
								>
									<div className="min-w-0">
										<div className="truncate text-[12.5px] font-semibold text-text">{city.name}</div>
										{sub && <div className="truncate text-[11px] text-text-dim">{sub}</div>}
									</div>
									<span className="shrink-0 font-mono text-[10.5px] text-text-faint tabular-nums">
										{city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
									</span>
								</button>
							);
						})}
					</div>
				</div>
			</div>
		);
	}

	const scene = current?.scene ?? "cloudy";
	const accent = sceneAccent(scene);
	const staleTime =
		state?.stale && state.updatedAt != null
			? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(state.updatedAt)
			: null;

	const daily = state?.daily ?? [];
	const globalMin = daily.length ? Math.min(...daily.map((d) => d.minC)) : 0;
	const globalMax = daily.length ? Math.max(...daily.map((d) => d.maxC)) : 1;
	const span = Math.max(1, globalMax - globalMin);

	return (
		<div className="relative flex size-full min-h-0 flex-col gap-2.5 overflow-hidden rounded-2xl bg-card/85 p-3 shadow-[inset_0_0_0_1px_var(--hairline)]">
			<WeatherScene scene={scene} animated={animations} />

			{/* Header + Hero Current Weather */}
			<div className="relative z-10 flex items-start justify-between gap-3">
				<div className="flex min-w-0 flex-col gap-0.5">
					<div className="flex items-center gap-1.5">
						<button
							type="button"
							onClick={() => setPickingCity(true)}
							className="flex min-w-0 cursor-pointer items-center gap-1 rounded-md bg-white/7 px-2 py-0.5 text-[12px] font-bold text-text transition-colors hover:bg-white/14"
						>
							<MapPinIcon size={11} style={{ color: accent }} className="shrink-0" />
							<span className="max-w-44 truncate">{loc.name}</span>
						</button>
						{staleTime && (
							<span className="rounded-full bg-warn/16 px-2 py-0.5 text-[10.5px] font-semibold text-warn tabular-nums">
								{t("antigravity.staleAsOf", { time: staleTime })}
							</span>
						)}
						<button
							type="button"
							aria-label={t("weather.refresh")}
							title={t("weather.refresh")}
							onClick={() => void providerAction(WEATHER_PROVIDER, "refresh")}
							className="grid size-6 cursor-pointer place-items-center rounded-md bg-white/6 text-text-dim transition-colors hover:bg-white/14 hover:text-text"
						>
							<RefreshCwIcon size={11} className={cn(state?.fetching && "animate-spin")} />
						</button>
					</div>

					{current ? (
						<div className="mt-1 flex items-baseline gap-2.5">
							<span className="text-[36px] leading-none font-bold tracking-[-0.03em] text-text tabular-nums">
								{formatTemp(current.tempC, unit)}
							</span>
							<div className="flex flex-col">
								<span className="text-[12.5px] font-semibold text-text">
									{t(conditionKeyForCode(current.code, current.isDay))}
								</span>
								<span className="text-[11px] text-text-dim tabular-nums">
									{t("weather.feelsLike", { temp: formatTemp(current.feelsLikeC, unit) })}
								</span>
							</div>
						</div>
					) : (
						<div className="mt-2 flex items-center gap-2 text-[12px] text-text-dim">
							<LoaderCircleIcon size={14} className="animate-spin text-accent" />
							<span>{state?.error ?? t("weather.loading")}</span>
						</div>
					)}
				</div>

				{current && (
					<div className="flex shrink-0 flex-col items-end gap-1.5">
						<WeatherGlyph scene={scene} size={30} />
						<div className="flex items-center gap-2.5 text-[11px] text-text-dim tabular-nums">
							<span className="flex items-center gap-1">
								<DropletsIcon size={11} className="text-ok" />
								{current.humidity}%
							</span>
							<span className="flex items-center gap-1">
								<WindIcon size={11} className="text-accent" />
								{formatWind(current.windKph, unit)}
							</span>
						</div>
					</div>
				)}
			</div>

			{/* Next 6 hours strip */}
			{state && state.hourly.length > 0 && (
				<div className="relative z-10 grid grid-cols-6 gap-1.5 rounded-xl bg-black/28 px-2 py-2 ring-1 ring-white/6">
					{state.hourly.slice(0, 6).map((h, i) => (
						<div key={h.time} className="flex flex-col items-center gap-1 text-center">
							<span className="text-[10px] font-medium text-text-dim tabular-nums">
								{i === 0 ? t("weather.now") : formatHourLabel(h.time)}
							</span>
							<WeatherGlyph scene={h.scene} size={15} />
							<span className="text-[12px] font-bold text-text tabular-nums">{formatTemp(h.tempC, unit)}</span>
							{h.precipProb >= 15 ? (
								<span className="flex items-center gap-0.5 text-[9.5px] font-semibold text-ok tabular-nums">
									<CloudDrizzleIcon size={9} />
									{h.precipProb}%
								</span>
							) : (
								<span className="h-[13px]" />
							)}
						</div>
					))}
				</div>
			)}

			{/* 4-day outlook */}
			{daily.length > 0 && (
				<div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between gap-1 rounded-xl bg-black/22 px-2.5 py-2 ring-1 ring-white/6">
					{daily.slice(0, 4).map((d, idx) => {
						const leftPct = ((d.minC - globalMin) / span) * 100;
						const widthPct = Math.max(12, ((d.maxC - d.minC) / span) * 100);
						return (
							<div
								key={d.date}
								className="grid grid-cols-[54px_22px_36px_32px_1fr_32px] items-center gap-1.5 text-[11.5px]"
							>
								<span className="truncate font-semibold text-text">
									{idx === 0 ? t("weather.today") : formatDayLabel(d.date, idx, locale)}
								</span>
								<WeatherGlyph scene={d.scene} size={14} />
								<span className="text-right text-[10.5px] font-semibold text-ok tabular-nums">
									{d.precipProb >= 15 ? `${d.precipProb}%` : ""}
								</span>
								<span className="text-right text-text-dim tabular-nums">{formatTemp(d.minC, unit)}</span>
								<div className="relative h-1.5 overflow-hidden rounded-full bg-white/10">
									<span
										className="absolute inset-y-0 rounded-full"
										style={{
											left: `${leftPct}%`,
											width: `${Math.min(100 - leftPct, widthPct)}%`,
											background: "linear-gradient(90deg, #9ccfd8, #f6c177)",
										}}
									/>
								</div>
								<span className="font-semibold text-text tabular-nums">{formatTemp(d.maxC, unit)}</span>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
