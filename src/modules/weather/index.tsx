/**
 * Adaptive Weather module — keyless Open-Meteo forecasts with live Rosé Pine
 * ambient weather animations (launcher-only by default).
 * Backend: `src-tauri/src/providers/weather.rs`.
 */
import { CloudSunIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import type { IslandModule, ModuleView } from "../../core/types";
import { WeatherGlyph, WeatherPanel } from "./components/WeatherPanel";
import { WeatherSettings } from "./components/WeatherSettings";
import { sceneAccent } from "./sceneModel";
import { WEATHER_PROVIDER, type WeatherState } from "./types";

export const weatherModule: IslandModule = {
	id: "weather",
	title: "weather.title",
	settingsIcon: <CloudSunIcon size={15} />,
	SettingsSection: WeatherSettings,
	useView(): ModuleView {
		const state = useProvider<WeatherState>(WEATHER_PROVIDER);
		const scene = state?.current?.scene;
		const accent = sceneAccent(scene);
		const hasLocation = !!state?.location;

		return {
			active: false,
			priority: 0,
			accent,
			icon: scene ? <WeatherGlyph scene={scene} size={15} /> : <CloudSunIcon size={15} color="#9ccfd8" />,
			expanded: <WeatherPanel state={state} />,
			expandedSize: hasLocation ? { width: 560, height: 356 } : { width: 500, height: 248 },
		};
	},
};
