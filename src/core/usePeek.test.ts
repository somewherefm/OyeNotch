import { describe, expect, it } from "bun:test";
import { collectPeekTrigger, type PeekEntry, resolvePeekState } from "./usePeek";

function makeEntry(
	id: string,
	opts: { active?: boolean; backgroundOnly?: boolean; peekSticky?: boolean; activityKey?: string } = {},
): PeekEntry {
	return {
		module: {
			id,
			backgroundOnly: opts.backgroundOnly,
		},
		view: {
			active: opts.active ?? false,
			peekSticky: opts.peekSticky,
			activityKey: opts.activityKey,
		},
	};
}

describe("usePeek state resolution", () => {
	it("clears prior transient peek when a sticky approval card takes over (regression)", () => {
		// 1. A build/notification alert triggered a transient peek on `activities`.
		const duringActivities = [
			makeEntry("activities", { active: true, backgroundOnly: true, activityKey: "dev-build-cargo:1" }),
			makeEntry("ai-agents", { active: true, peekSticky: false }),
		];
		expect(resolvePeekState(duringActivities, "activities")).toEqual({
			stickyId: null,
			transientId: "activities",
			activeId: "activities",
		});

		// 2. An interactive approval (`peekSticky: true`) takes over while `rawPeekId` was "activities".
		//    Previously usePeek cancelled the timer without clearing `transientId`, stranding `"activities"`.
		const duringApproval = [
			makeEntry("activities", { active: false, backgroundOnly: true }),
			makeEntry("ai-agents", { active: true, peekSticky: true }),
		];
		const takenOver = resolvePeekState(duringApproval, "activities");
		expect(takenOver).toEqual({
			stickyId: "ai-agents",
			transientId: null,
			activeId: "ai-agents",
		});

		// 3. Once the approval resolves, nothing resurrects `"Nothing going on right now"`.
		const afterApproval = [
			makeEntry("activities", { active: false, backgroundOnly: true }),
			makeEntry("ai-agents", { active: false, peekSticky: false }),
		];
		expect(resolvePeekState(afterApproval, takenOver.transientId)).toEqual({
			stickyId: null,
			transientId: null,
			activeId: null,
		});
	});

	it("drops an active transient peek immediately if a backgroundOnly module empties out", () => {
		const expiredActivities = [makeEntry("activities", { active: false, backgroundOnly: true })];
		expect(resolvePeekState(expiredActivities, "activities")).toEqual({
			stickyId: null,
			transientId: null,
			activeId: null,
		});

		// Non-background panels (e.g. PiP returning to `music`) can still peek when inactive.
		const musicIdle = [makeEntry("music", { active: false, backgroundOnly: false })];
		expect(resolvePeekState(musicIdle, "music")).toEqual({
			stickyId: null,
			transientId: "music",
			activeId: "music",
		});
	});

	it("tracks activityKey changes without queuing a transient peek underneath a sticky card", () => {
		const lastKeys = new Map<string, string | undefined>();
		const initial = [
			makeEntry("activities", { active: false, backgroundOnly: true }),
			makeEntry("ai-agents", { active: true, peekSticky: true }),
		];
		expect(collectPeekTrigger(initial, lastKeys, "ai-agents", false)).toBeNull();

		// Build finishes during the sticky approval: key is recorded, no transient peek starts.
		const whileSticky = [
			makeEntry("activities", { active: true, backgroundOnly: true, activityKey: "dev-build:2" }),
			makeEntry("ai-agents", { active: true, peekSticky: true }),
		];
		expect(collectPeekTrigger(whileSticky, lastKeys, "ai-agents", false)).toBeNull();

		// When the sticky card clears with the same key, it doesn't fire retroactively.
		const afterSticky = [
			makeEntry("activities", { active: true, backgroundOnly: true, activityKey: "dev-build:2" }),
			makeEntry("ai-agents", { active: false, peekSticky: false }),
		];
		expect(collectPeekTrigger(afterSticky, lastKeys, null, false)).toBeNull();
	});
});
