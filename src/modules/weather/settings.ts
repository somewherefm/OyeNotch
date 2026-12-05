import type { SettingDef } from "../../core/settings";
import type { WeatherLocation, WeatherUnit } from "./types";

export const weatherSettings = {
	location: {
		key: "weather.location",
		label: "weather.settings.location.label",
		description: "weather.settings.location.desc",
		default: null as WeatherLocation | null,
	} satisfies SettingDef<WeatherLocation | null>,
	unit: {
		key: "weather.unit",
		label: "weather.settings.unit.label",
		description: "weather.settings.unit.desc",
		default: "c" as WeatherUnit,
	} satisfies SettingDef<WeatherUnit>,
	animations: {
		key: "weather.animations",
		label: "weather.settings.animations.label",
		description: "weather.settings.animations.desc",
		default: true,
	} satisfies SettingDef<boolean>,
};
