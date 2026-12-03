import { describe, expect, it } from "bun:test";
import { parseCustomLines, pickPetLine, poseForMood, resolvePetMood, timeBucketForHour } from "./petState";

describe("petState", () => {
	it("resolves mood priority cleanly (paused > HUD > alert > sleep > music > working > idle)", () => {
		const base = {
			paused: false,
			hudReaction: null as "volume" | "mute" | "brightness" | null,
			alerting: false,
			sleeping: false,
			musicPlaying: false,
			agentWorking: false,
			idleAction: "sit" as const,
		};

		expect(resolvePetMood({ ...base, paused: true, alerting: true, sleeping: true })).toBe("idle");
		expect(resolvePetMood({ ...base, hudReaction: "mute", alerting: true })).toBe("hud-mute");
		expect(resolvePetMood({ ...base, hudReaction: "volume", sleeping: true })).toBe("hud-volume");
		expect(resolvePetMood({ ...base, hudReaction: "brightness", musicPlaying: true })).toBe("hud-brightness");
		expect(resolvePetMood({ ...base, alerting: true, sleeping: true })).toBe("alert");
		expect(resolvePetMood({ ...base, sleeping: true, musicPlaying: true })).toBe("sleep");
		expect(resolvePetMood({ ...base, musicPlaying: true, agentWorking: true })).toBe("music");
		expect(resolvePetMood({ ...base, agentWorking: true, idleAction: "groom" })).toBe("working");
		expect(resolvePetMood({ ...base, idleAction: "groom" })).toBe("groom");
		expect(resolvePetMood({ ...base, idleAction: "yawn" })).toBe("yawn");
		expect(resolvePetMood(base)).toBe("idle");
	});

	it("maps moods to valid poses and animation flags", () => {
		expect(poseForMood("music")).toEqual({ pose: "happy", intervalMs: 340, bob: true });
		expect(poseForMood("sleep").pose).toBe("sleep");
		expect(poseForMood("working").pose).toBe("working");
		expect(poseForMood("hud-mute").pose).toBe("groom");
		expect(poseForMood("hud-volume").pose).toBe("alert");
		expect(poseForMood("hud-brightness").pose).toBe("yawn");
	});

	it("selects time-of-day buckets and mixes in custom lines", () => {
		expect(timeBucketForHour(8)).toBe("morning");
		expect(timeBucketForHour(14)).toBe("afternoon");
		expect(timeBucketForHour(20)).toBe("evening");
		expect(timeBucketForHour(2)).toBe("night");

		expect(parseCustomLines(" hello \n\n  stay cozy  \r\n")).toEqual(["hello", "stay cozy"]);
		expect(pickPetLine("idle", 9, "custom meow", 0)).toBe("custom meow");
		expect(pickPetLine("sleep", 9, "custom meow", 0)).toBe("zzz...");
	});
});
