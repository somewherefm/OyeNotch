import { describe, expect, test } from "bun:test";
import { sanitizeAgentsProviderState } from "./sanitize";

describe("sanitizeAgentsProviderState", () => {
	test("keeps quota, token totals, and session context fields while stripping prompts, summaries, and paths", () => {
		const sanitized = sanitizeAgentsProviderState("claude", {
			available: true,
			cliRunning: true,
			connected: true,
			fetching: false,
			model: "claude-sonnet-4-5",
			limits: [{ id: "5h", label: "Session", window: "5h", usedPct: 32, resetsAt: 1796839200000 }],
			tokensToday: { input: 1200, output: 300, cacheRead: 4000, cacheWrite: 100, messages: 4 },
			pendingApprovals: [{ id: "a1", preview: "rm -rf /tmp/x" }],
			sessions: [
				{
					id: "sess-1",
					project: "OyeNotch",
					cwd: "C:/secret/path",
					prompt: "secret user prompt",
					summary: "secret summary",
					status: "working",
					contextUsed: 165_000,
					contextWindow: 200_000,
					contextPct: 82.5,
					contextCompactedAt: null,
					lastEventAt: 1796832000000,
				},
			],
		});

		expect(sanitized.provider).toBe("claude");
		expect(sanitized.pendingApprovalCount).toBe(1);
		const sessions = sanitized.sessions as Record<string, unknown>[];
		expect(sessions).toHaveLength(1);
		expect(sessions[0]).toMatchObject({
			id: "sess-1",
			project: "OyeNotch",
			status: "working",
			contextPct: 82.5,
		});
		expect("cwd" in sessions[0]).toBe(false);
		expect("prompt" in sessions[0]).toBe(false);
		expect("summary" in sessions[0]).toBe(false);
	});
});
