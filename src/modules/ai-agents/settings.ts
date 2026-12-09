import type { SettingDef } from "../../core/settings";

export type ActiveAgentProvider = "antigravity" | "claude" | "codex";
export type AgentSurface = "auto" | "cli" | "app";
export type HookApprovalMode = "commands" | "writes_and_commands" | "all" | "telemetry_only";

export const ACTIVE_AGENT_PROVIDER_KEY = "agents.activeProvider";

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
	peekOnHighContext: {
		key: "agents.peekOnHighContext",
		label: "agentsContextWatcher.peekOnHighContext.label",
		description: "agentsContextWatcher.peekOnHighContext.desc",
		default: true,
	},
} satisfies Record<string, SettingDef>;

export const providerSwitcherSettings = {
	activeProvider: {
		key: ACTIVE_AGENT_PROVIDER_KEY,
		label: "agents.switcher.provider.label",
		description: "agents.switcher.provider.desc",
		default: "antigravity" as ActiveAgentProvider,
	} satisfies SettingDef<ActiveAgentProvider>,
	surface: {
		key: "agents.surface",
		label: "agents.switcher.surface.label",
		description: "agents.switcher.surface.desc",
		default: "auto" as AgentSurface,
	} satisfies SettingDef<AgentSurface>,
};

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
