import { defineMock, provider } from "./kit";

const QUOTA_MODES = ["connected", "stale", "fetching", "service-unavailable", "cli-not-found"] as const;
type QuotaMode = (typeof QUOTA_MODES)[number];

const CLI_STATES = ["default", "working", "done", "idle", "none"] as const;
type CliState = (typeof CLI_STATES)[number];

const DEFAULT_CLI = String.raw`C:\Users\me\AppData\Local\agy\bin\agy.exe`;
const now = Date.now();

const antigravityLimits = [
	{ id: "gemini-5h", label: "Gemini Models", window: "5h", usedPct: 26, resetsAt: now + 4 * 3600_000 },
	{ id: "gemini-weekly", label: "Gemini Models", window: "weekly", usedPct: 28, resetsAt: now + 5 * 86400_000 },
	{ id: "3p-5h", label: "Claude and GPT models", window: "5h", usedPct: 0, resetsAt: null },
	{ id: "3p-weekly", label: "Claude and GPT models", window: "weekly", usedPct: 0, resetsAt: null },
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
	contextUsed?: number | null;
	contextWindow?: number | null;
	contextPct?: number | null;
	contextCompactedAt?: number | null;
	summary: string | null;
	prompt: string | null;
}

export const antigravitySessions: MockSession[] = [
	{
		id: "ag-1",
		project: "OyeNotch",
		cwd: String.raw`C:\Users\me\projects\OyeNotch`,
		status: "working",
		activity: { kind: "edit", arg: "AgentCard.tsx" },
		turnStartedAt: now - 54_000,
		finishedAt: null,
		lastEventAt: now,
		model: "gemini-4-neon-high",
		contextUsed: 382_000,
		contextWindow: 1_000_000,
		contextPct: 38.2,
		contextCompactedAt: null,
		summary: null,
		prompt: "Read Antigravity quota directly from agy CLI",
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
		contextUsed: 184_000,
		contextWindow: 1_000_000,
		contextPct: 18.4,
		contextCompactedAt: now - 300_000,
		summary: "Updated responsive grid and verified production build.",
		prompt: "Fix mobile spacing on hero cards",
	},
];

let quotaMode: QuotaMode = "connected";
let cliState: CliState = "default";

export const antigravityState = provider("antigravity", {
	available: true,
	cliAvailable: true,
	cliRunning: true,
	exe: DEFAULT_CLI,
	defaultExe: DEFAULT_CLI,
	connected: true,
	fetching: false,
	error: null as string | null,
	limits: antigravityLimits,
	quotaUpdatedAt: now as number | null,
	quotaStale: false,
	limitsResetAt: null as number | null,
	model: "Gemini 4 Neon (High)" as string | null,
	sessions: antigravitySessions,
	tokensToday: { input: 64_200, output: 18_400, cacheRead: 420_000, cacheWrite: 0, messages: 24 },
	pendingApprovals: [] as {
		id: string;
		conversationId: string;
		project: string;
		cwd: string | null;
		toolName: string;
		category: string;
		preview: string;
		createdAt: number;
		expiresAt: number;
		isTest: boolean;
	}[],
	liveTool: null as {
		conversationId: string;
		project: string;
		toolName: string;
		category: string;
		preview: string;
		inProgress: boolean;
		updatedAt: number;
	} | null,
	hooks: {
		installed: false,
		hooksPath: String.raw`C:\Users\me\.gemini\config\hooks.json`,
		hasBackup: false,
		port: 5199,
		previewJson: '{\n  "myisland": { "enabled": true }\n}',
	},
});

const claudeState = provider("claude", {
	available: true,
	cliAvailable: true,
	cliRunning: false,
	connected: true,
	fetching: false,
	error: null as string | null,
	limits: [
		{ id: "claude-5h", label: "Claude", window: "5h", usedPct: 18, resetsAt: now + 3 * 3600_000 },
		{ id: "claude-weekly", label: "Claude", window: "weekly", usedPct: 32, resetsAt: now + 4 * 86400_000 },
	],
	quotaUpdatedAt: now as number | null,
	quotaStale: false,
	limitsResetAt: null as number | null,
	model: "claude-sonnet-4-6" as string | null,
	sessions: [
		{
			id: "cl-1",
			project: "MyIsland",
			cwd: String.raw`C:\Users\me\projects\MyIsland`,
			status: "done",
			activity: null,
			turnStartedAt: now - 120_000,
			finishedAt: now - 60_000,
			lastEventAt: now - 60_000,
			model: "claude-sonnet-4-6",
			contextUsed: 142_000,
			contextWindow: 200_000,
			contextPct: 71,
			contextCompactedAt: null,
			summary: "Refactored switcher settings and verified tests.",
			prompt: "Add multi-agent provider switcher",
		},
	],
	tokensToday: { input: 28_400, output: 9_100, cacheRead: 195_000, cacheWrite: 14_200, messages: 12 },
	pendingApprovals: [] as {
		id: string;
		conversationId: string;
		project: string;
		cwd: string | null;
		toolName: string;
		category: string;
		preview: string;
		createdAt: number;
		expiresAt: number;
		isTest: boolean;
	}[],
	liveTool: null,
	hooks: {
		installed: false,
		hooksPath: String.raw`C:\Users\me\.claude\settings.json`,
		hasBackup: false,
		port: 5199,
		previewJson: '{\n  "hooks": { "PreToolUse": [] }\n}',
	},
});

const codexState = provider("codex", {
	available: true,
	cliAvailable: true,
	cliRunning: false,
	connected: true,
	fetching: false,
	error: null as string | null,
	limits: [
		{ id: "codex-primary", label: "Codex", window: "5h", usedPct: 14, resetsAt: now + 4 * 3600_000 },
		{ id: "codex-secondary", label: "Codex", window: "weekly", usedPct: 24, resetsAt: now + 6 * 86400_000 },
	],
	quotaUpdatedAt: now as number | null,
	quotaStale: false,
	limitsResetAt: null as number | null,
	model: "gpt-5-codex" as string | null,
	sessions: [
		{
			id: "cx-1",
			project: "MyIsland",
			cwd: String.raw`C:\Users\me\projects\MyIsland`,
			status: "done",
			activity: null,
			turnStartedAt: now - 90_000,
			finishedAt: now - 40_000,
			lastEventAt: now - 40_000,
			model: "gpt-5-codex",
			contextUsed: 72_000,
			contextWindow: 400_000,
			contextPct: 18,
			contextCompactedAt: null,
			summary: "All tests passing.",
			prompt: "Check rollout parser",
		},
	],
	tokensToday: { input: 19_200, output: 6_300, cacheRead: 110_000, cacheWrite: 0, messages: 9 },
	pendingApprovals: [],
	liveTool: null,
});

const setQuotaMode = (mode: string) => {
	quotaMode = mode as QuotaMode;
	const connected = mode === "connected";
	const stale = mode === "stale";
	const fetching = mode === "fetching";
	antigravityState.set((s) => ({
		...s,
		available: mode !== "cli-not-found",
		cliAvailable: mode !== "cli-not-found",
		connected,
		fetching,
		error: mode === "cli-not-found" || mode === "service-unavailable" ? mode : null,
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
	label: "AI Agents",
	start: () => {
		antigravityState.publish();
		claudeState.publish();
		codexState.publish();
	},
	controls: [
		{ kind: "select", label: "Quota", options: QUOTA_MODES, value: () => quotaMode, set: setQuotaMode },
		{ kind: "select", label: "CLI", options: CLI_STATES, value: () => cliState, set: setCliState },
		{
			kind: "button",
			label: "Quota reset",
			run: () => {
				const resetLimits = antigravityLimits.map((l) => ({ ...l, usedPct: 0 }));
				antigravityState.set((s) => ({
					...s,
					connected: true,
					fetching: false,
					quotaStale: false,
					quotaUpdatedAt: Date.now(),
					limits: resetLimits,
					limitsResetAt: Date.now(),
				}));
				setTimeout(() => antigravityState.set((s) => ({ ...s, limitsResetAt: null })), 6_000);
			},
		},
		{
			kind: "button",
			label: "Context 88%",
			run: () => {
				antigravityState.set((s) => ({
					...s,
					sessions: s.sessions.map((sess, idx) =>
						idx === 0 ? { ...sess, contextUsed: 880_000, contextWindow: 1_000_000, contextPct: 88 } : sess,
					),
				}));
			},
		},
		{
			kind: "button",
			label: "Compact context",
			run: () => {
				const t = Date.now();
				antigravityState.set((s) => ({
					...s,
					sessions: s.sessions.map((sess, idx) =>
						idx === 0
							? { ...sess, contextUsed: 210_000, contextWindow: 1_000_000, contextPct: 21, contextCompactedAt: t }
							: sess,
					),
				}));
			},
		},
	],
	actions: {
		antigravity: {
			refreshLimits: () => {},
			openProject: () => {},
			pickExe: () => String.raw`D:\Tools\agy\agy.exe`,
			setExe: (exe) => antigravityState.set((s) => ({ ...s, exe: (exe as string | null) ?? DEFAULT_CLI })),
			installHooks: () =>
				antigravityState.set((s) => ({ ...s, hooks: { ...s.hooks, installed: true, hasBackup: true } })),
			uninstallHooks: () => antigravityState.set((s) => ({ ...s, hooks: { ...s.hooks, installed: false } })),
			testApproval: () => {
				const t = Date.now();
				antigravityState.set((s) => ({
					...s,
					pendingApprovals: [
						{
							id: `test-${t}`,
							conversationId: "ag-1",
							project: "MyIsland",
							cwd: null,
							toolName: "run_command",
							category: "command",
							preview: "cargo test --lib  (test preview)",
							createdAt: t,
							expiresAt: t + 30_000,
							isTest: true,
						},
					],
				}));
			},
			resolveApproval: (payload) => {
				const id = (payload as { id?: string } | undefined)?.id;
				antigravityState.set((s) => ({
					...s,
					pendingApprovals: s.pendingApprovals.filter((p) => p.id !== id),
				}));
			},
		},
		claude: {
			refreshLimits: () => {},
			openProject: () => {},
			installHooks: () => claudeState.set((s) => ({ ...s, hooks: { ...s.hooks, installed: true, hasBackup: true } })),
			uninstallHooks: () => claudeState.set((s) => ({ ...s, hooks: { ...s.hooks, installed: false } })),
			testApproval: () => {
				const t = Date.now();
				claudeState.set((s) => ({
					...s,
					pendingApprovals: [
						{
							id: `claude-test-${t}`,
							conversationId: "cl-1",
							project: "MyIsland",
							cwd: null,
							toolName: "Bash",
							category: "command",
							preview: "bun test  (test preview)",
							createdAt: t,
							expiresAt: t + 30_000,
							isTest: true,
						},
					],
				}));
			},
			resolveApproval: (payload) => {
				const id = (payload as { id?: string } | undefined)?.id;
				claudeState.set((s) => ({
					...s,
					pendingApprovals: s.pendingApprovals.filter((p) => p.id !== id),
				}));
			},
		},
		codex: {
			refreshLimits: () => {},
			openApp: () => {},
			openProject: () => {},
		},
	},
});
