export const WEATHER_PROVIDER = "weather";

export type WeatherUnit = "c" | "f";
export type WeatherSceneKind =
	| "clear-day"
	| "clear-night"
	| "partly-cloudy"
	| "cloudy"
	| "fog"
	| "rain"
	| "snow"
	| "storm";

export interface WeatherLocation {
	name: string;
	country?: string | null;
	admin1?: string | null;
	latitude: number;
	longitude: number;
}

export interface CurrentWeather {
	tempC: number;
	feelsLikeC: number;
	humidity: number;
	windKph: number;
	code: number;
	isDay: boolean;
	scene: WeatherSceneKind;
}

export interface HourlyPoint {
	time: string;
	tempC: number;
	code: number;
	isDay: boolean;
	precipProb: number;
	scene: WeatherSceneKind;
}

export interface DailyPoint {
	date: string;
	minC: number;
	maxC: number;
	code: number;
	precipProb: number;
	scene: WeatherSceneKind;
}

export interface WeatherState {
	location: WeatherLocation | null;
	current: CurrentWeather | null;
	hourly: HourlyPoint[];
	daily: DailyPoint[];
	updatedAt: number | null;
	stale: boolean;
	fetching: boolean;
	error: string | null;
}
