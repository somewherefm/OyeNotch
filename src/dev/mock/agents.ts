import { defineMock, provider } from "./kit";

const ANTIGRAVITY_MODES = ["connected", "stale", "not-running", "service-unavailable", "not installed"] as const;
type AntigravityMode = (typeof ANTIGRAVITY_MODES)[number];

const CLI_STATES = ["default", "working", "done", "idle", "none"] as const;
type CliState = (typeof CLI_STATES)[number];

const DEFAULT_ANTIGRAVITY = String.raw`C:\Users\me\AppData\Local\Programs\Antigravity\Antigravity.exe`;
const now = Date.now();

const antigravityLimits = [
	{ id: "antigravity-0-5h", label: "Gemini Models", window: "5h", usedPct: 38, resetsAt: now + 2 * 3600_000 },
	{ id: "antigravity-0-weekly", label: "Gemini Models", window: "weekly", usedPct: 12, resetsAt: now + 5 * 86400_000 },
];

interface MockSession {
	id: string;
	project: string;
	cwd: string | null;
	status: string;
	activity: { kind: string; arg?: string } | null;
	turnStartedAt: number | null;
	finishedAt: number | null;
	lastEventAt: number;
	model: string | null;
	summary: string | null;
	prompt: string | null;
}

export const antigravitySessions: MockSession[] = [
	{
		id: "ag-1",
		project: "MyIsland",
		cwd: String.raw`C:\Users\me\projects\MyIsland`,
		status: "working",
		activity: { kind: "edit", arg: "AgentCard.tsx" },
		turnStartedAt: now - 54_000,
		finishedAt: null,
		lastEventAt: now,
		model: "gemini-4-neon-high",
		summary: null,
		prompt: "Rework AI Agents panel for Antigravity only",
	},
	{
		id: "ag-2",
		project: "portfolio-site",
		cwd: String.raw`C:\Users\me\projects\portfolio-site`,
		status: "done",
		activity: null,
		turnStartedAt: now - 620_000,
		finishedAt: now - 480_000,
		lastEventAt: now - 480_000,
		model: "gemini-4-neon-high",
		summary: "Updated responsive grid and verified production build.",
		prompt: "Fix mobile spacing on hero cards",
	},
];

let antigravityMode: AntigravityMode = "connected";
let cliState: CliState = "default";

export const antigravityState = provider("antigravity", {
	available: true,
	desktopAvailable: true,
	cliAvailable: true,
	cliRunning: true,
	exe: DEFAULT_ANTIGRAVITY,
	defaultExe: DEFAULT_ANTIGRAVITY,
	connected: true,
	error: null as string | null,
	limits: antigravityLimits,
	quotaUpdatedAt: now as number | null,
	quotaStale: false,
	limitsResetAt: null as number | null,
	model: "Gemini 4 Neon (High)" as string | null,
	sessions: antigravitySessions,
	tokensToday: { input: 64_200, output: 18_400, cacheRead: 420_000, cacheWrite: 0, messages: 24 },
});

const setAntigravity = (mode: string) => {
	antigravityMode = mode as AntigravityMode;
	const connected = mode === "connected";
	const stale = mode === "stale";
	antigravityState.set((s) => ({
		...s,
		available: mode !== "not installed" || s.cliAvailable,
		desktopAvailable: mode !== "not installed",
		connected,
		error: connected || mode === "not installed" ? null : stale ? "not-running" : mode,
		limits: connected || stale ? antigravityLimits : [],
		quotaUpdatedAt: connected ? Date.now() : stale ? Date.now() - 42 * 60_000 : null,
		quotaStale: stale,
	}));
};

const setCliState = (next: string) => {
	cliState = next as CliState;
	const t = Date.now();
	const [lead] = antigravitySessions;
	const sessions =
		cliState === "default"
			? antigravitySessions
			: cliState === "none"
				? []
				: [
						{
							...lead,
							status: cliState,
							activity: cliState === "working" ? lead.activity : null,
							turnStartedAt: t - 36_000,
							finishedAt: cliState === "done" ? t : null,
							lastEventAt: t,
							summary: cliState === "done" ? "Done: all checks passed." : null,
						},
					];
	antigravityState.set((s) => ({ ...s, cliRunning: cliState === "working" || cliState === "default", sessions }));
};

export const antigravity = defineMock({
	label: "Antigravity",
	start: () => antigravityState.publish(),
	controls: [
		{ kind: "select", label: "Desktop", options: ANTIGRAVITY_MODES, value: () => antigravityMode, set: setAntigravity },
		{ kind: "select", label: "CLI", options: CLI_STATES, value: () => cliState, set: setCliState },
		{
			kind: "button",
			label: "Quota reset",
			run: () => {
				const resetLimits = antigravityLimits.map((l) => ({ ...l, usedPct: 0 }));
				antigravityState.set((s) => ({
					...s,
					connected: true,
					quotaStale: false,
					quotaUpdatedAt: Date.now(),
					limits: resetLimits,
					limitsResetAt: Date.now(),
				}));
				setTimeout(() => antigravityState.set((s) => ({ ...s, limitsResetAt: null })), 6_000);
			},
		},
	],
	actions: {
		antigravity: {
			launch: () => setAntigravity("connected"),
			refreshLimits: () => {},
			openProject: () => {},
			pickExe: () => String.raw`D:\Apps\Antigravity\Antigravity.exe`,
			setExe: (exe) => antigravityState.set((s) => ({ ...s, exe: (exe as string | null) ?? DEFAULT_ANTIGRAVITY })),
		},
	},
});
