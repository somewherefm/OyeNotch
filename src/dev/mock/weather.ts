import { publishLocal } from "../../core/bridge";
import {
	WEATHER_PROVIDER,
	type WeatherLocation,
	type WeatherSceneKind,
	type WeatherState,
} from "../../modules/weather/types";
import { defineMock } from "./kit";

const MOCK_CITIES: WeatherLocation[] = [
	{ name: "Kuala Lumpur", admin1: "Kuala Lumpur", country: "Malaysia", latitude: 3.1412, longitude: 101.6865 },
	{ name: "Tokyo", admin1: "Tokyo", country: "Japan", latitude: 35.6895, longitude: 139.6917 },
	{ name: "London", admin1: "England", country: "United Kingdom", latitude: 51.5085, longitude: -0.1257 },
	{ name: "Reykjavik", admin1: "Capital Region", country: "Iceland", latitude: 64.1355, longitude: -21.8954 },
	{ name: "Singapore", admin1: "Central Singapore", country: "Singapore", latitude: 1.2897, longitude: 103.8501 },
];

const SCENES: {
	scene: WeatherSceneKind;
	code: number;
	isDay: boolean;
	tempC: number;
	humidity: number;
	windKph: number;
}[] = [
	{ scene: "rain", code: 63, isDay: true, tempC: 27, humidity: 84, windKph: 14 },
	{ scene: "clear-day", code: 0, isDay: true, tempC: 32, humidity: 58, windKph: 9 },
	{ scene: "clear-night", code: 0, isDay: false, tempC: 25, humidity: 72, windKph: 6 },
	{ scene: "storm", code: 95, isDay: true, tempC: 26, humidity: 91, windKph: 28 },
	{ scene: "snow", code: 73, isDay: true, tempC: -2, humidity: 78, windKph: 16 },
	{ scene: "fog", code: 45, isDay: true, tempC: 19, humidity: 95, windKph: 5 },
	{ scene: "partly-cloudy", code: 2, isDay: true, tempC: 29, humidity: 66, windKph: 11 },
];

let sceneIdx = 0;

function buildState(location: WeatherLocation, idx: number): WeatherState {
	const preset = SCENES[idx % SCENES.length];
	return {
		location,
		current: {
			tempC: preset.tempC,
			feelsLikeC: preset.tempC + 2,
			humidity: preset.humidity,
			windKph: preset.windKph,
			code: preset.code,
			isDay: preset.isDay,
			scene: preset.scene,
		},
		hourly: [
			{
				time: "2026-12-05T14:00",
				tempC: preset.tempC,
				code: preset.code,
				isDay: preset.isDay,
				precipProb: 65,
				scene: preset.scene,
			},
			{ time: "2026-12-05T15:00", tempC: preset.tempC + 1, code: 80, isDay: true, precipProb: 70, scene: "rain" },
			{ time: "2026-12-05T16:00", tempC: preset.tempC - 1, code: 95, isDay: true, precipProb: 80, scene: "storm" },
			{
				time: "2026-12-05T17:00",
				tempC: preset.tempC - 2,
				code: 2,
				isDay: true,
				precipProb: 25,
				scene: "partly-cloudy",
			},
			{
				time: "2026-12-05T18:00",
				tempC: preset.tempC - 3,
				code: 0,
				isDay: false,
				precipProb: 10,
				scene: "clear-night",
			},
			{ time: "2026-12-05T19:00", tempC: preset.tempC - 4, code: 0, isDay: false, precipProb: 5, scene: "clear-night" },
		],
		daily: [
			{
				date: "2026-12-05",
				minC: preset.tempC - 4,
				maxC: preset.tempC + 3,
				code: preset.code,
				precipProb: 75,
				scene: preset.scene,
			},
			{ date: "2026-12-06", minC: preset.tempC - 5, maxC: preset.tempC + 2, code: 61, precipProb: 60, scene: "rain" },
			{
				date: "2026-12-07",
				minC: preset.tempC - 3,
				maxC: preset.tempC + 4,
				code: 2,
				precipProb: 20,
				scene: "partly-cloudy",
			},
			{
				date: "2026-12-08",
				minC: preset.tempC - 3,
				maxC: preset.tempC + 5,
				code: 0,
				precipProb: 10,
				scene: "clear-day",
			},
		],
		updatedAt: Date.now(),
		stale: false,
		fetching: false,
		error: null,
	};
}

let currentState: WeatherState = buildState(MOCK_CITIES[0], 0);

export const weather = defineMock({
	label: "Weather",
	start() {
		publishLocal(WEATHER_PROVIDER, currentState);
	},
	actions: {
		[WEATHER_PROVIDER]: {
			searchCity(payload) {
				const q = String((payload as { query?: string })?.query ?? "")
					.trim()
					.toLowerCase();
				const results = MOCK_CITIES.filter(
					(c) =>
						c.name.toLowerCase().includes(q) ||
						(c.country?.toLowerCase().includes(q) ?? false) ||
						(c.admin1?.toLowerCase().includes(q) ?? false),
				);
				return { results: results.length ? results : MOCK_CITIES };
			},
			setLocation(payload) {
				const loc = payload as WeatherLocation | undefined;
				if (!loc?.name) return null;
				currentState = buildState(loc, sceneIdx);
				publishLocal(WEATHER_PROVIDER, currentState);
				return null;
			},
			refresh() {
				sceneIdx = (sceneIdx + 1) % SCENES.length;
				if (currentState.location) {
					currentState = buildState(currentState.location, sceneIdx);
					publishLocal(WEATHER_PROVIDER, currentState);
				}
				return null;
			},
		},
	},
});
