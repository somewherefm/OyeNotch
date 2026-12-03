import type { DevCockpitState } from "../../modules/dev-cockpit/types";
import { defineMock, provider } from "./kit";

const now = Date.now();

const devCockpitState = provider<DevCockpitState>("dev-cockpit", {
	activeProject: {
		path: String.raw`C:\Users\me\projects\MyIsland`,
		name: "MyIsland",
		lastUsedAt: now - 30_000,
		source: "history",
	},
	recentProjects: [
		{ path: String.raw`C:\Users\me\projects\MyIsland`, name: "MyIsland", lastUsedAt: now - 30_000, source: "history" },
		{
			path: String.raw`C:\Users\me\projects\Portfolio-Tasya`,
			name: "Portfolio-Tasya",
			lastUsedAt: now - 3_600_000,
			source: "history",
		},
		{ path: String.raw`C:\Users\me\projects\Anniversary`, name: "Anniversary", lastUsedAt: null, source: "trusted" },
	],
	git: {
		isRepo: true,
		branch: "customize/rosepine",
		detached: false,
		ahead: 2,
		behind: 0,
		staged: 1,
		unstaged: 3,
		untracked: 1,
		conflicted: 0,
		clean: false,
	},
	lanIp: "192.168.1.42",
	ports: [
		{
			port: 5173,
			pid: 4210,
			processName: "Vite / Bun",
			processStem: "bun",
			bindAddr: "0.0.0.0",
			lanExposed: true,
			url: "http://localhost:5173",
			lanUrl: "http://192.168.1.42:5173",
		},
		{
			port: 3000,
			pid: 8812,
			processName: "Node.js",
			processStem: "node",
			bindAddr: "127.0.0.1",
			lanExposed: false,
			url: "http://localhost:3000",
			lanUrl: null,
		},
	],
	activeBuilds: [] as { tool: string; startedAt: number }[],
	actionStates: [] as {
		id: string;
		running: boolean;
		startedAt: number | null;
		finishedAt: number | null;
		durationMs: number | null;
		exitCode: number | null;
		ok: boolean | null;
		timedOut: boolean;
		output: string | null;
	}[],
});

export const devCockpit = defineMock({
	label: "Developer Cockpit",
	start: () => devCockpitState.publish(),
	actions: {
		"dev-cockpit": {
			viewing: () => {},
			refresh: () => devCockpitState.publish(),
			pickProject: () => String.raw`C:\Users\me\projects\MyIsland`,
			selectProject: (path) => {
				const p = typeof path === "string" ? path : null;
				if (!p) return;
				const match = devCockpitState.get().recentProjects.find((x) => x.path === p);
				devCockpitState.set((s) => ({
					...s,
					activeProject: match ?? { path: p, name: p.split(/[\\/]/).pop() ?? p, lastUsedAt: null, source: "manual" },
				}));
			},
			openProject: () => {},
			openTerminal: () => {},
			openPort: () => {},
			stopPort: (pid) => {
				devCockpitState.set((s) => ({ ...s, ports: s.ports.filter((x) => x.pid !== pid) }));
			},
			runQuickAction: (id) => {
				const actionId = String(id ?? "");
				devCockpitState.set((s) => ({
					...s,
					actionStates: [
						...s.actionStates.filter((a) => a.id !== actionId),
						{
							id: actionId,
							running: true,
							startedAt: Date.now(),
							finishedAt: null,
							durationMs: null,
							exitCode: null,
							ok: null,
							timedOut: false,
							output: null,
						},
					],
				}));
				setTimeout(() => {
					devCockpitState.set((s) => ({
						...s,
						actionStates: s.actionStates.map((a) =>
							a.id === actionId
								? {
										...a,
										running: false,
										finishedAt: Date.now(),
										durationMs: 1200,
										exitCode: 0,
										ok: true,
										output: "OK",
									}
								: a,
						),
					}));
				}, 1200);
			},
			cancelQuickAction: () => {},
		},
	},
});
