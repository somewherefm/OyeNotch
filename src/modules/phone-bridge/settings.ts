import type { SettingDef } from "../../core/settings";

export const phoneBridgeSettings = {
	port: {
		key: "bridge.port",
		label: "phoneBridge.settings.port.label",
		description: "phoneBridge.settings.port.desc",
		default: 5201,
	} satisfies SettingDef<number>,
	autoStopMinutes: {
		key: "bridge.autoStopMinutes",
		label: "phoneBridge.settings.autoStop.label",
		description: "phoneBridge.settings.autoStop.desc",
		default: 15,
	} satisfies SettingDef<number>,
	downloadDir: {
		key: "bridge.downloadDir",
		label: "phoneBridge.settings.downloadDir.label",
		description: "phoneBridge.settings.downloadDir.desc",
		default: "" as string,
	} satisfies SettingDef<string>,
	maxFileMb: {
		key: "bridge.maxFileMb",
		label: "phoneBridge.settings.maxFileMb.label",
		description: "phoneBridge.settings.maxFileMb.desc",
		default: 50,
	} satisfies SettingDef<number>,
};
