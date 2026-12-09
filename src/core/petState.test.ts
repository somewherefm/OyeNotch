import { describe, expect, it } from "bun:test";
import { PET_POSES } from "./petConfig";
import {
	buildIdleChoreography,
	classifyAgentToolMood,
	classifyAlertActivity,
	type PetMood,
	pickPetLine,
	poseForMood,
	resolvePetMood,
	timeBucketForHour,
	walkDurationForDistance,
} from "./petState";

const BASE = {
	paused: false,
	hudReaction: null,
	alertKind: null,
	typing: false,
	sleepTransition: null,
	osSleeping: false,
	musicPlaying: false,
	agentWorking: false,
	choreoMood: "idle" as PetMood,
};

/** Vertical/diagonal up-or-down sprite coordinates that should never be used. */
const FORBIDDEN_VERTICAL_FRAMES = new Set([
	"0,0",
	"0,1",
	"1,0",
	"1,1",
	"0,2",
	"0,3",
	"1,2",
	"1,3",
	"5,1",
	"6,1",
	"7,1",
	"5,2",
	"6,2",
	"7,2",
	"5,3",
	"6,3",
]);

describe("petState", () => {
	it("resolves mood priority cleanly (paused > HUD > alert > typing > yawn bridge > osSleep > music > working > choreo)", () => {
		expect(resolvePetMood({ ...BASE, paused: true, hudReaction: "volume", typing: true })).toBe("idle");
		expect(resolvePetMood({ ...BASE, hudReaction: "mute", alertKind: "shocked", typing: true })).toBe("hud-mute");
		expect(resolvePetMood({ ...BASE, hudReaction: "volume", musicPlaying: true })).toBe("hud-volume");
		expect(resolvePetMood({ ...BASE, hudReaction: "brightness", agentWorking: true })).toBe("hud-brightness");
		expect(resolvePetMood({ ...BASE, alertKind: "angry", typing: true })).toBe("angry");
		expect(resolvePetMood({ ...BASE, alertKind: "shocked", typing: true })).toBe("shocked");
		expect(resolvePetMood({ ...BASE, typing: true, osSleeping: true, musicPlaying: true })).toBe("typing");
		expect(resolvePetMood({ ...BASE, sleepTransition: "entering", osSleeping: true })).toBe("yawn");
		expect(resolvePetMood({ ...BASE, sleepTransition: "waking", musicPlaying: true })).toBe("yawn");
		expect(resolvePetMood({ ...BASE, osSleeping: true, musicPlaying: true })).toBe("sleep");
		expect(resolvePetMood({ ...BASE, musicPlaying: true, agentWorking: true })).toBe("music");
		expect(resolvePetMood({ ...BASE, agentWorking: true, choreoMood: "curious" })).toBe("working");
		expect(resolvePetMood({ ...BASE, choreoMood: "curious" })).toBe("curious");
		expect(resolvePetMood({ ...BASE, choreoMood: "sad" })).toBe("sad");
		expect(resolvePetMood({ ...BASE, choreoMood: "walk-left" })).toBe("walk-left");
		expect(resolvePetMood(BASE)).toBe("idle");
	});

	it("cycles all animations with smooth yawn bridges and roams only when idleClock is off", () => {
		const roaming = buildIdleChoreography(true);
		const kinds = roaming.map((s) => s.kind);
		expect(kinds).toContain("idle");
		expect(kinds).toContain("groom");
		expect(kinds).toContain("yawn");
		expect(kinds).toContain("sleep");
		expect(kinds).toContain("walk");
		expect(kinds).toContain("scratch-left");
		expect(kinds).toContain("scratch-right");
		expect(kinds).toContain("curious");
		expect(kinds).toContain("shocked");
		expect(kinds).toContain("angry");
		expect(kinds).toContain("sad");
		expect(kinds).toContain("happy");

		// Verify canonical durations & yawn transitions bracketing the 1-minute sleep
		expect(roaming.find((s) => s.kind === "idle")?.durationMs).toBe(10_000);
		expect(roaming.find((s) => s.kind === "groom")?.durationMs).toBe(5_000);
		const sleepIdx = roaming.findIndex((s) => s.kind === "sleep");
		expect(roaming[sleepIdx]?.durationMs).toBe(60_000);
		expect(roaming[sleepIdx - 1]?.kind).toBe("yawn");
		expect(roaming[sleepIdx + 1]?.kind).toBe("yawn");

		// Stationary mode (`idleClock` ON): zero walk or wall-scratch steps, all other moods preserved
		const stationary = buildIdleChoreography(false);
		const stationaryKinds = stationary.map((s) => s.kind);
		expect(stationaryKinds).not.toContain("walk");
		expect(stationaryKinds).not.toContain("scratch-left");
		expect(stationaryKinds).not.toContain("scratch-right");
		expect(stationaryKinds).toContain("curious");
		expect(stationaryKinds).toContain("shocked");
		expect(stationaryKinds).toContain("angry");
		expect(stationaryKinds).toContain("sad");
		expect(stationaryKinds).toContain("happy");
		expect(stationaryKinds).toContain("sleep");
	});

	it("maps every mood to valid horizontal/front poses with zero up/down sprites", () => {
		const allMoods: PetMood[] = [
			"idle",
			"groom",
			"yawn",
			"sleep",
			"walk-left",
			"walk-right",
			"scratch-left",
			"scratch-right",
			"curious",
			"shocked",
			"angry",
			"sad",
			"happy",
			"typing",
			"music",
			"working",
			"alert",
			"hud-volume",
			"hud-mute",
			"hud-brightness",
		];
		for (const m of allMoods) {
			const { pose } = poseForMood(m);
			const frames = PET_POSES[pose];
			expect(frames.length).toBeGreaterThan(0);
			for (const [col, row] of frames) {
				expect(col).toBeGreaterThanOrEqual(0);
				expect(col).toBeLessThan(8);
				expect(row).toBeGreaterThanOrEqual(0);
				expect(row).toBeLessThan(4);
				expect(FORBIDDEN_VERTICAL_FRAMES.has(`${col},${row}`)).toBe(false);
			}
		}
		expect(poseForMood("typing").intervalMs).toBe(130);
		expect(poseForMood("sleep").intervalMs).toBeGreaterThan(0);

		// Ensure idle, curious, sad, happy, and angry each have a distinct frame sequence.
		const signatures = new Set(
			(["sit", "curious", "sad", "happy", "angry"] as const).map((k) => JSON.stringify(PET_POSES[k])),
		);
		expect(signatures.size).toBe(5);
	});

	it("classifies error alerts as angry and clamps walk duration cleanly", () => {
		const baseActivity = {
			id: "a1",
			title: "Cargo build",
			subtitle: "failed with exit code 1",
			caption: null,
			icon: null,
			image: null,
			color: null,
			progress: null,
			expiresAt: null,
			priority: 1,
			action: null,
			style: "standard" as const,
			expand: false,
			source: "dev",
			updatedAt: 1,
		};
		expect(classifyAlertActivity(baseActivity)).toBe("angry");
		expect(classifyAlertActivity({ ...baseActivity, subtitle: "succeeded" })).toBe("shocked");
		expect(classifyAlertActivity({ ...baseActivity, subtitle: null, color: "#eb6f92" })).toBe("angry");

		expect(walkDurationForDistance(0, 0)).toBe(900);
		expect(walkDurationForDistance(-0.8, 0.8)).toBe(3_800);
		expect(walkDurationForDistance(0, 0.5)).toBeGreaterThanOrEqual(900);
	});

	it("selects time-of-day buckets, expressive mood quips, and mixes in custom lines", () => {
		expect(timeBucketForHour(8)).toBe("morning");
		expect(timeBucketForHour(14)).toBe("afternoon");
		expect(timeBucketForHour(20)).toBe("evening");
		expect(timeBucketForHour(2)).toBe("night");

		expect(pickPetLine("idle", 9, "stay hydrated ~\n\nship it!", 0)).toBe("stay hydrated ~");
		expect(pickPetLine("idle", 9, "stay hydrated ~\nship it!", 1)).toBe("ship it!");
		expect(pickPetLine("sleep", 9, "custom line", 0)).toBe("zzz...");
		expect(pickPetLine("typing", 9, "custom line", 0)).toBe("tippy tappy ~");
		expect(pickPetLine("curious", 9, "custom line", 0)).toBe("hmm?");
		expect(pickPetLine("angry", 9, "custom line", 0)).toBe("hmph!");
		expect(pickPetLine("sad", 9, "custom line", 0)).toBe("sigh...");
	});

	it("maps Antigravity hook tool events and pending approvals into TwoCode-style pet reactions", () => {
		expect(classifyAgentToolMood(1, { category: "reading", inProgress: true }, true)).toBe("alert");
		expect(classifyAgentToolMood(0, { category: "reading", inProgress: true }, false)).toBe("curious");
		expect(classifyAgentToolMood(0, { category: "editing", inProgress: true }, false)).toBe("typing");
		expect(classifyAgentToolMood(0, { category: "command", inProgress: true }, false)).toBe("working");
		expect(classifyAgentToolMood(0, { category: "reading", inProgress: false }, true)).toBe("working");
		expect(classifyAgentToolMood(0, null, true, true)).toBe("shocked");
		expect(classifyAgentToolMood(1, null, true, true)).toBe("alert");
		expect(classifyAgentToolMood(0, null, false)).toBeNull();

		// Pending approval alert takes priority over music and idle sleep.
		expect(resolvePetMood({ ...BASE, musicPlaying: true, osSleeping: true, agentMood: "alert" })).toBe("alert");
		expect(resolvePetMood({ ...BASE, agentMood: "curious" })).toBe("curious");
		expect(resolvePetMood({ ...BASE, agentMood: "typing" })).toBe("typing");
	});
});
