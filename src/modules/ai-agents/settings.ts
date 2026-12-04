import type { SettingDef } from "../../core/settings";

export type HookApprovalMode = "commands" | "writes_and_commands" | "all" | "telemetry_only";

export const agentSettings = {
	peekOnDone: {
		key: "agents.peekOnDone.label",
		label: "agents.peekOnDone.label",
		default: false,
	},
	peekOnLimitsReset: {
		key: "agents.peekOnLimitsReset.label",
		label: "agents.peekOnLimitsReset.label",
		description: "agents.peekOnLimitsReset.desc",
		default: true,
	},
} satisfies Record<string, SettingDef>;

export const hookSettings = {
	approvalMode: {
		key: "agents.hooks.approvalMode",
		label: "antigravity.hooks.approvalMode.label",
		description: "antigravity.hooks.approvalMode.desc",
		default: "commands" as HookApprovalMode,
	} satisfies SettingDef<HookApprovalMode>,
	mirrorToPhone: {
		key: "agents.hooks.mirrorToPhone",
		label: "antigravity.hooks.mirrorToPhone.label",
		description: "antigravity.hooks.mirrorToPhone.desc",
		default: true,
	} satisfies SettingDef<boolean>,
};
