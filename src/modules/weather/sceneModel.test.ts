import { describe, expect, test } from "bun:test";
import { conditionKeyForCode, formatHourLabel, formatTemp, formatWind, sceneAccent } from "./sceneModel";

describe("weather sceneModel", () => {
	test("converts Celsius and Fahrenheit temperatures and wind speeds cleanly", () => {
		expect(formatTemp(0, "c")).toBe("0°");
		expect(formatTemp(0, "f")).toBe("32°");
		expect(formatTemp(30.4, "c")).toBe("30°");
		expect(formatTemp(100, "f")).toBe("212°");
		expect(formatWind(16.09, "c")).toBe("16 km/h");
		expect(formatWind(16.09, "f")).toBe("10 mph");
	});

	test("maps WMO codes and day/night to condition keys and Rosé Pine accents", () => {
		expect(conditionKeyForCode(0, true)).toBe("weather.cond.clear");
		expect(conditionKeyForCode(0, false)).toBe("weather.cond.clearNight");
		expect(conditionKeyForCode(53, true)).toBe("weather.cond.drizzle");
		expect(conditionKeyForCode(65, true)).toBe("weather.cond.rain");
		expect(conditionKeyForCode(75, false)).toBe("weather.cond.snow");
		expect(conditionKeyForCode(95, true)).toBe("weather.cond.storm");

		expect(sceneAccent("clear-day")).toBe("#f6c177");
		expect(sceneAccent("clear-night")).toBe("#c4a7e7");
		expect(sceneAccent("rain")).toBe("#9ccfd8");
		expect(sceneAccent("storm")).toBe("#eb6f92");
	});

	test("extracts HH:MM labels from Open-Meteo ISO hourly timestamps", () => {
		expect(formatHourLabel("2026-12-05T17:00")).toBe("17:00");
		expect(formatHourLabel("2026-12-05T08:30")).toBe("08:30");
	});
});
