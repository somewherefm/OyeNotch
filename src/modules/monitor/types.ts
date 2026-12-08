/** Mirrors `MonitorState` in `src-tauri/src/providers/monitor/mod.rs`. */
export interface MonitorState {
	/** Percent. */
	cpu: number | null;
	gpu: number | null;
	/** Active GPU adapter memory used in bytes (Dedicated + Shared). */
	gpuMemoryUsed: number | null;
	/** Bytes. */
	memoryUsed: number | null;
	memoryTotal: number | null;
	/** Bytes per second. */
	down: number | null;
	up: number | null;
	/** Physical disk read/write bytes per second. */
	diskRead: number | null;
	diskWrite: number | null;
	/** System/SoC thermal zone temperature in °C when exposed by ACPI. */
	tempC: number | null;
	/** Oldest first, one value per second (percentages, bytes/s for disk & network). */
	history: { cpu: number[]; memory: number[]; gpu: number[]; down: number[]; up: number[]; disk: number[] };
	/** Logical processors. */
	cores: number;
}

export const MONITOR_PROVIDER = "monitor";
export const MONITOR_GREEN = "#30D158";
export const NETWORK_BLUE = "#0A84FF";
export const DISK_GOLD = "#f6c177";

/** Green, then orange, then red as a percentage climbs. */
export function levelColor(percent: number): string {
	if (percent >= 85) return "#FF453A";
	if (percent >= 60) return "#FF9F0A";
	return MONITOR_GREEN;
}

/** Green, then gold, then red as system temperature climbs. */
export function tempColor(celsius: number): string {
	if (celsius >= 85) return "#eb6f92";
	if (celsius >= 70) return "#f6c177";
	return "#9ccfd8";
}
