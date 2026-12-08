import { providerAction } from "../../core/bridge";

export type PowerMode = "quiet" | "balanced" | "performance";

/** Mirrors `ControlCenterState` in `src-tauri/src/providers/control_center.rs`. */
export interface ControlCenterState {
	wifiAvailable: boolean;
	wifiOn: boolean;
	bluetoothAvailable: boolean;
	bluetoothOn: boolean;
	keepAwake: boolean;
	powerMode: PowerMode | null;
	/** 0..=100 when an internal backlight panel is available. */
	brightness: number | null;
	/** 0..=1 */
	volume: number;
	muted: boolean;
	/** Battery percentage (0..=100) and plugged-in state when a battery is present. */
	batteryPercent: number | null;
	batteryPlugged: boolean;
}

export const CONTROL_CENTER_PROVIDER = "control-center";
export const CONTROL_CENTER_IRIS = "#c4a7e7";
export const QUIET_MODE_KEY = "controlCenter.quietMode";

export const ccAction = <T = unknown>(action: string, payload?: unknown) =>
	providerAction<T>(CONTROL_CENTER_PROVIDER, action, payload);
