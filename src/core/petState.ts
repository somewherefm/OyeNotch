/**
 * Lightweight stepped-frame state machine, time-aware speech bubble selector,
 * and Phase 7 Option C HUD reaction hook for `<DesktopPet />`.
 */
import { useEffect, useRef, useState } from "react";
import type { ActivitiesState } from "../modules/activities/types";
import type { AntigravityState } from "../modules/ai-agents/antigravity/useAntigravity";
import { command, isTauri, useProvider } from "./bridge";
import { createStore } from "./island";
import { PET_POSES, type PetPose, petSettings, type SpriteFrame } from "./petConfig";
import { useSetting } from "./settings";

export type PetMood =
	| "idle"
	| "groom"
	| "yawn"
	| "sleep"
	| "music"
	| "working"
	| "alert"
	| "hud-volume"
	| "hud-mute"
	| "hud-brightness";

export type PetHudReactionKind = "volume" | "mute" | "brightness";

interface HudReaction {
	kind: PetHudReactionKind;
	until: number;
}

/**
 * Lightweight hook for Phase 7's Option C Volume/Brightness HUD so the pet can
 * perk ears on volume, tuck ears on mute, or squint on brightness changes.
 */
export const petHudReaction = createStore<HudReaction | null>(null);

export function triggerPetHudReaction(kind: PetHudReactionKind, durationMs = 1500) {
	petHudReaction.set({ kind, until: Date.now() + durationMs });
}

interface MoodInputs {
	paused: boolean;
	hudReaction: PetHudReactionKind | null;
	alerting: boolean;
	sleeping: boolean;
	musicPlaying: boolean;
	agentWorking: boolean;
	idleAction: "sit" | "groom" | "yawn";
}

/** Deterministic priority resolver for the pet's current mood. */
export function resolvePetMood(input: MoodInputs): PetMood {
	if (input.paused) return "idle";
	if (input.hudReaction === "mute") return "hud-mute";
	if (input.hudReaction === "volume") return "hud-volume";
	if (input.hudReaction === "brightness") return "hud-brightness";
	if (input.alerting) return "alert";
	if (input.sleeping) return "sleep";
	if (input.musicPlaying) return "music";
	if (input.agentWorking) return "working";
	if (input.idleAction === "groom") return "groom";
	if (input.idleAction === "yawn") return "yawn";
	return "idle";
}

export function poseForMood(mood: PetMood): { pose: PetPose; intervalMs: number; bob: boolean } {
	switch (mood) {
		case "hud-volume":
		case "alert":
			return { pose: "alert", intervalMs: 0, bob: false };
		case "hud-mute":
			return { pose: "groom", intervalMs: 320, bob: false };
		case "hud-brightness":
		case "yawn":
			return { pose: "yawn", intervalMs: 0, bob: false };
		case "sleep":
			return { pose: "sleep", intervalMs: 780, bob: false };
		case "music":
			return { pose: "happy", intervalMs: 340, bob: true };
		case "working":
			return { pose: "working", intervalMs: 420, bob: false };
		case "groom":
			return { pose: "groom", intervalMs: 260, bob: false };
		default:
			return { pose: "sit", intervalMs: 0, bob: false };
	}
}

export type TimeBucket = "morning" | "afternoon" | "evening" | "night";

export function timeBucketForHour(hour: number): TimeBucket {
	if (hour >= 5 && hour < 12) return "morning";
	if (hour >= 12 && hour < 18) return "afternoon";
	if (hour >= 18 && hour < 23) return "evening";
	return "night";
}

const TIME_LINES: Record<TimeBucket, readonly string[]> = {
	morning: ["good morning ~", "coffee + pixels", "fresh start!", "stretch time"],
	afternoon: ["staying focused", "hydrate check ~", "purr-ductive", "nice pace!"],
	evening: ["cozy evening", "winding down ~", "golden hour vibes", "almost done?"],
	night: ["late night coding", "don't forget sleep", "quiet night ~", "midnight paws"],
};

const MOOD_LINES: Partial<Record<PetMood, readonly string[]>> = {
	sleep: ["zzz...", "dreaming of tuna", "nap mode"],
	music: ["vibing ♪", "good track ~", "paw tap ♪"],
	working: ["shipping code...", "watching agy", "compiling vibes"],
	alert: ["ooh!"],
};

export function parseCustomLines(raw: string): string[] {
	return raw
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
}

/** Picks a time- or mood-aware speech bubble line, mixing in user custom lines when provided. */
export function pickPetLine(mood: PetMood, hour: number, customRaw: string, seed: number): string {
	const custom = parseCustomLines(customRaw);
	const moodPool = MOOD_LINES[mood];
	if (moodPool && mood !== "idle" && mood !== "groom" && mood !== "yawn") {
		return moodPool[Math.abs(seed) % moodPool.length];
	}
	const base = TIME_LINES[timeBucketForHour(hour)];
	const pool = custom.length > 0 ? [...custom, ...base] : base;
	return pool[Math.abs(seed) % pool.length];
}

interface MusicLike {
	available?: boolean;
	playing?: boolean;
}

const ALERT_BURST_MS = 3_200;
const IDLE_POLL_MS = 5_000;
const BUBBLE_SHOW_MS = 3_800;
const BUBBLE_INTERVAL_MS = 55_000;

export interface PetLiveState {
	enabled: boolean;
	skin: string;
	mood: PetMood;
	frame: SpriteFrame;
	bob: boolean;
	bubble: string | null;
}

/**
 * Drives the desktop pet's stepped-frame animation and speech bubble.
 * Pauses all timers whenever `paused` is true (hidden, fullscreen, swallowed, or disabled).
 */
export function usePetState(paused: boolean): PetLiveState {
	const enabled = useSetting(petSettings.enabled);
	const skin = useSetting(petSettings.skin);
	const sleepAfterMinutes = useSetting(petSettings.sleepAfterMinutes);
	const bubblesEnabled = useSetting(petSettings.bubbles);
	const customMessages = useSetting(petSettings.customMessages);

	const active = enabled && !paused;
	const music = useProvider<MusicLike>("music");
	const ag = useProvider<AntigravityState>("antigravity");
	const activities = useProvider<ActivitiesState>("activities");
	const hud = petHudReaction.use();

	const [idleMs, setIdleMs] = useState(0);
	const [idleAction, setIdleAction] = useState<"sit" | "groom" | "yawn">("sit");
	const [alerting, setAlerting] = useState(false);
	const [frameIndex, setFrameIndex] = useState(0);
	const [bubble, setBubble] = useState<string | null>(null);
	const [hudKind, setHudKind] = useState<PetHudReactionKind | null>(null);

	// 1. Track Phase 7 HUD reaction expiry cleanly.
	useEffect(() => {
		if (!active || !hud) {
			setHudKind(null);
			return;
		}
		const remain = hud.until - Date.now();
		if (remain <= 0) {
			setHudKind(null);
			return;
		}
		setHudKind(hud.kind);
		const timer = window.setTimeout(() => setHudKind(null), remain);
		return () => window.clearTimeout(timer);
	}, [active, hud]);

	// 2. Poll Windows OS idle time (`get_idle_ms`) for sleep state.
	useEffect(() => {
		if (!active || sleepAfterMinutes <= 0) {
			setIdleMs(0);
			return;
		}
		let cancelled = false;
		const poll = () => {
			if (!isTauri) return;
			void command<number>("get_idle_ms")
				.then((ms) => {
					if (!cancelled && typeof ms === "number") setIdleMs(ms);
				})
				.catch(() => {});
		};
		poll();
		const id = window.setInterval(poll, IDLE_POLL_MS);
		return () => {
			cancelled = true;
			window.clearInterval(id);
		};
	}, [active, sleepAfterMinutes]);

	// 3. Brief alert reaction when a new notification / build / activity alert arrives.
	const lastAlertTs = useRef(0);
	const newestAlertTs = activities?.items[0]?.updatedAt ?? 0;
	useEffect(() => {
		if (!active || !newestAlertTs) return;
		if (lastAlertTs.current === 0) {
			lastAlertTs.current = newestAlertTs;
			return;
		}
		if (newestAlertTs <= lastAlertTs.current) return;
		lastAlertTs.current = newestAlertTs;
		setAlerting(true);
		const timer = window.setTimeout(() => setAlerting(false), ALERT_BURST_MS);
		return () => window.clearTimeout(timer);
	}, [active, newestAlertTs]);

	// 4. Calm awake idle cycle: mostly sitting, occasional short groom or yawn.
	useEffect(() => {
		if (!active) {
			setIdleAction("sit");
			return;
		}
		let stepTimer: number | undefined;
		let resetTimer: number | undefined;
		const schedule = () => {
			const delay = 14_000 + Math.floor(Math.random() * 14_000);
			stepTimer = window.setTimeout(() => {
				const next = Math.random() < 0.6 ? "groom" : "yawn";
				setIdleAction(next);
				resetTimer = window.setTimeout(
					() => {
						setIdleAction("sit");
						schedule();
					},
					next === "groom" ? 1_800 : 1_400,
				);
			}, delay);
		};
		schedule();
		return () => {
			window.clearTimeout(stepTimer);
			window.clearTimeout(resetTimer);
		};
	}, [active]);

	const sleeping = sleepAfterMinutes > 0 && idleMs >= sleepAfterMinutes * 60_000;
	const musicPlaying = !!(music?.available && music?.playing);
	const agentWorking = !!ag?.sessions.some((s) => s.status === "working");

	const mood = resolvePetMood({
		paused: !active,
		hudReaction: hudKind,
		alerting,
		sleeping,
		musicPlaying,
		agentWorking,
		idleAction,
	});

	const { pose, intervalMs, bob } = poseForMood(mood);
	const frames = PET_POSES[pose];

	// 5. Stepped-frame animation ticker (paused when pose has 1 frame or pet is paused).
	useEffect(() => {
		setFrameIndex(0);
		if (!active || frames.length <= 1 || intervalMs <= 0) return;
		const id = window.setInterval(() => {
			setFrameIndex((i) => (i + 1) % frames.length);
		}, intervalMs);
		return () => window.clearInterval(id);
	}, [active, frames.length, intervalMs]);

	// 6. Periodic time- and mood-aware speech bubbles.
	const bubbleSeed = useRef(0);
	const moodRef = useRef(mood);
	moodRef.current = mood;
	const customRef = useRef(customMessages);
	customRef.current = customMessages;

	useEffect(() => {
		if (!active || !bubblesEnabled) {
			setBubble(null);
			return;
		}
		let hideTimer: number | undefined;
		const showOnce = () => {
			bubbleSeed.current += 1;
			const line = pickPetLine(moodRef.current, new Date().getHours(), customRef.current, bubbleSeed.current);
			setBubble(line);
			hideTimer = window.setTimeout(() => setBubble(null), BUBBLE_SHOW_MS);
		};
		// First friendly greeting shortly after settling, then calm periodic cadence.
		const initial = window.setTimeout(showOnce, 8_000);
		const loop = window.setInterval(showOnce, BUBBLE_INTERVAL_MS);
		return () => {
			window.clearTimeout(initial);
			window.clearInterval(loop);
			window.clearTimeout(hideTimer);
		};
	}, [active, bubblesEnabled]);

	return {
		enabled,
		skin,
		mood,
		frame: frames[frameIndex % frames.length],
		bob: active && bob,
		bubble: active && bubblesEnabled ? bubble : null,
	};
}
