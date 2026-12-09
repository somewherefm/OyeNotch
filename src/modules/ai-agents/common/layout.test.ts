import { describe, expect, test } from "bun:test";
import { agentsExpandedHeight, MAX_AGENTS_PANEL_HEIGHT } from "./layout";

const NOW = 1_700_000_000_000;

describe("agentsExpandedHeight", () => {
	test("gives enough room for 4 quota bars (2 with countdowns) and 1 session without clipping", () => {
		const height = agentsExpandedHeight(
			{
				limits: [
					{ id: "g5", label: "Gemini Models · 5h", usedPct: 51, resetsAt: NOW + 3_600_000 },
					{ id: "gw", label: "Gemini Models · Weekly", usedPct: 71, resetsAt: NOW + 86_400_000 },
					{ id: "c5", label: "Claude and GPT · 5h", usedPct: 0, resetsAt: null },
					{ id: "cw", label: "Claude and GPT · Weekly", usedPct: 0, resetsAt: null },
				],
				tokensToday: { input: 2_000_000, output: 224_000, cacheRead: 42_000_000, cacheWrite: 0, messages: 147 },
			},
			1,
			false,
			NOW,
		);
		// Total rendered content ~312px + 28px net shell overhead = 340px+ (never the old 268px).
		expect(height).toBeGreaterThanOrEqual(340);
		expect(height).toBeLessThanOrEqual(MAX_AGENTS_PANEL_HEIGHT);
	});

	test("stays compact with 2 limits and 1 session, and grows by 30px per additional session", () => {
		const base = {
			limits: [
				{ id: "5h", label: "5h", usedPct: 20, resetsAt: NOW + 3_600_000 },
				{ id: "wk", label: "Weekly", usedPct: 10, resetsAt: NOW + 86_400_000 },
			],
		};
		const one = agentsExpandedHeight(base, 1, false, NOW);
		const three = agentsExpandedHeight(base, 3, false, NOW);
		expect(one).toBe(344);
		expect(three - one).toBe(60);
	});

	test("clamps cleanly at MAX_AGENTS_PANEL_HEIGHT when approvals and multiple sessions stack", () => {
		const height = agentsExpandedHeight(
			{
				limits: [
					{ id: "1", label: "A", usedPct: 50, resetsAt: NOW + 10_000 },
					{ id: "2", label: "B", usedPct: 50, resetsAt: NOW + 10_000 },
					{ id: "3", label: "C", usedPct: 50, resetsAt: NOW + 10_000 },
					{ id: "4", label: "D", usedPct: 50, resetsAt: NOW + 10_000 },
				],
			},
			4,
			true,
			NOW,
		);
		expect(height).toBe(MAX_AGENTS_PANEL_HEIGHT);
	});
});
