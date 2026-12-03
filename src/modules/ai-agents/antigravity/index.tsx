/**
 * Google Antigravity CLI (`agy`): live plan quota via `agy usage --json`
 * (with labelled stale persistence when fetching or offline) plus live CLI
 * sessions, workspaces, model, and today's token totals.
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
	openSession: (session) => {
		if (session.cwd) void providerAction(PROVIDER, "openProject", session.cwd).catch(console.error);
	},
	SettingsSection: AntigravitySettings,
};
