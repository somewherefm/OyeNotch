/**
 * Pure formatting and Rosé Pine scene helpers for the Adaptive Weather module.
 * Zero Vite/browser dependencies so `bun test` verifies them directly.
 */
import type { WeatherLocation, WeatherSceneKind, WeatherUnit } from "./types";

export function formatTemp(tempC: number, unit: WeatherUnit): string {
	const value = unit === "f" ? (tempC * 9) / 5 + 32 : tempC;
	return `${Math.round(value)}°`;
}

export function formatWind(windKph: number, unit: WeatherUnit): string {
	if (unit === "f") {
		return `${Math.round(windKph * 0.621371)} mph`;
	}
	return `${Math.round(windKph)} km/h`;
}

export function formatLocationSubtitle(loc: WeatherLocation): string {
	return [loc.admin1, loc.country].filter((s): s is string => !!s && s.trim().length > 0).join(", ");
}

export function formatHourLabel(isoTime: string): string {
	const t = isoTime.split("T")[1];
	return t ? t.slice(0, 5) : isoTime;
}

export function formatDayLabel(isoDate: string, index: number, locale = "en"): string {
	if (index === 0) return "Today";
	const parsed = new Date(`${isoDate}T12:00:00`);
	if (Number.isNaN(parsed.getTime())) return isoDate;
	return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(parsed);
}

/** Semantic Rosé Pine accent color for each weather scene. */
export function sceneAccent(scene: WeatherSceneKind | undefined): string {
	switch (scene) {
		case "clear-day":
			return "#f6c177"; // Gold
		case "clear-night":
			return "#c4a7e7"; // Iris
		case "rain":
			return "#9ccfd8"; // Foam
		case "snow":
			return "#e0def4"; // Text snow-white
		case "storm":
			return "#eb6f92"; // Love
		case "partly-cloudy":
			return "#ebbcba"; // Rose
		default:
			return "#908caa"; // Subtle mist
	}
}

export function conditionKeyForCode(
	code: number,
	isDay: boolean,
):
	| "weather.cond.clear"
	| "weather.cond.clearNight"
	| "weather.cond.partlyCloudy"
	| "weather.cond.cloudy"
	| "weather.cond.fog"
	| "weather.cond.drizzle"
	| "weather.cond.rain"
	| "weather.cond.snow"
	| "weather.cond.storm" {
	if (code === 0) return isDay ? "weather.cond.clear" : "weather.cond.clearNight";
	if (code === 1 || code === 2) return "weather.cond.partlyCloudy";
	if (code === 3) return "weather.cond.cloudy";
	if (code === 45 || code === 48) return "weather.cond.fog";
	if (code >= 51 && code <= 57) return "weather.cond.drizzle";
	if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "weather.cond.rain";
	if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "weather.cond.snow";
	if (code === 95 || code === 96 || code === 99) return "weather.cond.storm";
	return "weather.cond.cloudy";
}
