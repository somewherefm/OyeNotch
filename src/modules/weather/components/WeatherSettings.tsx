import { LoaderCircleIcon, MapPinIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { Block, Desc, Row } from "../../../components/ui/card";
import { Input, Segmented } from "../../../components/ui/form";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../core/settings";
import { ToggleRow } from "../../../settings/components/Toggle";
import { formatLocationSubtitle } from "../sceneModel";
import { weatherSettings } from "../settings";
import { WEATHER_PROVIDER, type WeatherLocation, type WeatherUnit } from "../types";

export function WeatherSettings() {
	const t = useT();
	const values = useSettings();

	const loc = readSetting(values, weatherSettings.location);
	const unit = readSetting(values, weatherSettings.unit);
	const animations = readSetting(values, weatherSettings.animations);

	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [results, setResults] = useState<WeatherLocation[]>([]);
	const [error, setError] = useState<string | null>(null);

	const runSearch = async (e: React.FormEvent) => {
		e.preventDefault();
		const q = query.trim();
		if (q.length < 2) return;
		setSearching(true);
		setError(null);
		try {
			const res = await providerAction<{ results?: WeatherLocation[] }>(WEATHER_PROVIDER, "searchCity", { query: q });
			const list = res?.results ?? [];
			setResults(list);
			if (list.length === 0) setError(t("weather.search.empty"));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setSearching(false);
		}
	};

	const pick = async (city: WeatherLocation) => {
		await providerAction(WEATHER_PROVIDER, "setLocation", city);
		setQuery("");
		setResults([]);
		setError(null);
	};

	return (
		<>
			<Block>
				<Row label={t(weatherSettings.location.label)} desc={t(weatherSettings.location.description)} />
				{loc && (
					<div className="flex items-center justify-between gap-2 rounded-lg bg-white/4 px-3 py-2 text-[12px]">
						<div className="flex min-w-0 items-center gap-2">
							<MapPinIcon size={13} className="shrink-0 text-ok" />
							<span className="truncate font-semibold text-text">
								{loc.name}
								{formatLocationSubtitle(loc) ? `, ${formatLocationSubtitle(loc)}` : ""}
							</span>
						</div>
						<span className="shrink-0 font-mono text-[11px] text-text-faint tabular-nums">
							{loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)}
						</span>
					</div>
				)}
				<form className="flex gap-2" onSubmit={(e) => void runSearch(e)}>
					<Input
						aria-label={t("weather.search.placeholder")}
						className="flex-1"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder={t("weather.search.placeholder")}
					/>
					<Button type="submit" variant="primary" disabled={searching || query.trim().length < 2}>
						{searching ? <LoaderCircleIcon size={13} className="animate-spin" /> : <SearchIcon size={13} />}
						<span>{t("weather.search.go")}</span>
					</Button>
				</form>
				{error && <Desc tone="error">{error}</Desc>}
				{results.length > 0 && (
					<div className="flex flex-col gap-1">
						{results.map((city) => (
							<button
								type="button"
								key={`${city.latitude}-${city.longitude}-${city.name}`}
								onClick={() => void pick(city)}
								className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-left text-[12px] transition-colors hover:bg-accent/18 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
							>
								<span className="truncate font-medium text-text">
									{city.name}
									{formatLocationSubtitle(city) ? ` · ${formatLocationSubtitle(city)}` : ""}
								</span>
								<span className="shrink-0 font-mono text-[10.5px] text-text-faint tabular-nums">
									{city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
								</span>
							</button>
						))}
					</div>
				)}
				<Desc>{t("weather.settings.privacyNote")}</Desc>
			</Block>

			<Row label={t(weatherSettings.unit.label)} desc={t(weatherSettings.unit.description)}>
				<Segmented<WeatherUnit>
					aria-label={t(weatherSettings.unit.label)}
					options={[
						{ value: "c", label: "°C" },
						{ value: "f", label: "°F" },
					]}
					value={unit}
					onChange={(u) => setSetting(weatherSettings.unit, u)}
				/>
			</Row>

			<ToggleRow def={weatherSettings.animations} value={animations} />
		</>
	);
}
