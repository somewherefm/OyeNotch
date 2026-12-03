export type QuickActionShell = "powershell" | "pwsh" | "cmd";
export type QuickActionIcon = "terminal" | "play" | "hammer" | "flask" | "rocket" | "refresh";

export interface QuickActionDef {
	id: string;
	label: string;
	command: string;
	cwd?: string | null;
	shell: QuickActionShell;
	icon?: QuickActionIcon;
	confirm: boolean;
}

export interface ProjectItem {
	path: string;
	name: string;
	lastUsedAt: number | null;
	source: "history" | "trusted" | "manual";
}

export interface GitStatus {
	isRepo: boolean;
	branch: string | null;
	detached: boolean;
	ahead: number;
	behind: number;
	staged: number;
	unstaged: number;
	untracked: number;
	conflicted: number;
	clean: boolean;
}

export interface ListeningPort {
	port: number;
	pid: number;
	processName: string;
	processStem: string;
	bindAddr: string;
	lanExposed: boolean;
	url: string;
	lanUrl: string | null;
}

export interface ActiveBuild {
	tool: string;
	startedAt: number;
}

export interface ActionRunState {
	id: string;
	running: boolean;
	startedAt: number | null;
	finishedAt: number | null;
	durationMs: number | null;
	exitCode: number | null;
	ok: boolean | null;
	timedOut: boolean;
	output: string | null;
}

/** Mirrors `CockpitState` in `src-tauri/src/providers/dev_cockpit/mod.rs`. */
export interface DevCockpitState {
	activeProject: ProjectItem | null;
	recentProjects: ProjectItem[];
	git: GitStatus;
	lanIp: string | null;
	ports: ListeningPort[];
	activeBuilds: ActiveBuild[];
	actionStates: ActionRunState[];
}

export const DEV_COCKPIT_PROVIDER = "dev-cockpit";
