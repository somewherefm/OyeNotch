import type { SettingDef } from "../../core/settings";
import type { QuickActionDef } from "./types";

export const devCockpitSettings = {
	buildAlerts: {
		key: "devCockpit.buildAlerts",
		label: "devCockpit.settings.buildAlerts.label",
		description: "devCockpit.settings.buildAlerts.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	portFilter: {
		key: "devCockpit.portFilter",
		label: "devCockpit.settings.portFilter.label",
		description: "devCockpit.settings.portFilter.desc",
		default: "dev" as "dev" | "all",
	} satisfies SettingDef<"dev" | "all">,
	projectPath: {
		key: "devCockpit.projectPath",
		label: "devCockpit.settings.projectPath.label",
		description: "devCockpit.settings.projectPath.desc",
		default: null as string | null,
	} satisfies SettingDef<string | null>,
	quickActions: {
		key: "devCockpit.quickActions",
		label: "devCockpit.settings.quickActions.label",
		description: "devCockpit.settings.quickActions.desc",
		default: [] as QuickActionDef[],
	} satisfies SettingDef<QuickActionDef[]>,
};
