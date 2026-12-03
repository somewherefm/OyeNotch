/**
 * Google Antigravity: live plan quota from the Desktop app's local language server
 * (with labelled stale persistence when Desktop is closed) plus live Antigravity CLI
 * (`agy`) sessions, workspaces, model, and today's token totals.
 * Backend: `src-tauri/src/providers/antigravity.rs`.
 */
import { providerAction } from "../../../core/bridge";
import type { AgentDefinition } from "../common/types";
import { AntigravityIcon } from "./AntigravityIcon";
import { AntigravitySettings } from "./AntigravitySettings";
import { PROVIDER, useAntigravity } from "./useAntigravity";

export const antigravityAgent: AgentDefinition = {
	id: "antigravity",
	name: "Antigravity",
	color: "#c4a7e7",
	Icon: AntigravityIcon,
	useAgent: useAntigravity,
	openApp: () => providerAction(PROVIDER, "launch"),
	openSession: (session) => {
		if (session.cwd) void providerAction(PROVIDER, "openProject", session.cwd).catch(console.error);
	},
	SettingsSection: AntigravitySettings,
};
