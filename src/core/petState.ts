/**
 * Autonomous choreography state machine, roaming controller, expressive mood
 * resolver, time-aware speech bubble selector, and Phase 7 Option C HUD
 * reaction hook for `<DesktopPet />`.
 */
import { useEffect, useRef, useState } from "react";
import type { ActivitiesState, Activity } from "../modules/activities/types";
import type { UnifiedAgentState } from "../modules/ai-agents/common/useActiveAgent";
import { command, isTauri, useProvider, useTauriEvent } from "./bridge";
import { createStore } from "./island";
import { PET_POSES, type PetPose, petSettings, type SpriteFrame } from "./petConfig";
import { useSetting, useSettings } from "./settings";

export type PetMood =
	| "idle"
	| "groom"
	| "yawn"
	| "sleep"
	| "walk-left"
	| "walk-right"
	| "scratch-left"
	| "scratch-right"
	| "curious"
	| "shocked"
	| "angry"
	| "sad"
	| "happy"
	| "typing"
	| "music"
	| "working"
	| "alert"
	| "hud-volume"
	| "hud-mute"
	| "hud-brightness";

export type IdleBehavior =
	| "idle"
	| "groom"
	| "yawn"
	| "sleep"
	| "walk"
	| "scratch-left"
	| "scratch-right"
	| "curious"
	| "shocked"
	| "angry"
	| "sad"
	| "happy";

export interface ChoreoStep {
	kind: IdleBehavior;
	/** Step duration in milliseconds (walk steps compute duration from distance when omitted). */
	durationMs: number;
	/** Target normalized horizontal position in `[-1, 1]` for `"walk"` steps. */
	targetX?: number;
}

export type PetHudReactionKind = "volume" | "mute" | "brightness";
export type PetAlertKind = "shocked" | "angry";
export type AgentPetMood = "alert" | "shocked" | "curious" | "typing" | "working";

/** Maps live agent hook telemetry, pending approvals, and high-context warnings into TwoCode-style pet reactions. */
export function classifyAgentToolMood(
	pendingApprovals: number,
	liveTool: { category: string; inProgress: boolean } | null | undefined,
	sessionsWorking: boolean,
	highContext = false,
): AgentPetMood | null {
	if (pendingApprovals > 0) return "alert";
	if (liveTool?.inProgress) {
		if (liveTool.category === "reading") return "curious";
		if (liveTool.category === "editing") return "typing";
		return "working";
	}
	if (highContext) return "shocked";
	if (sessionsWorking) return "working";
	return null;
}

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

/**
 * Builds the full autonomous choreography loop.
 * - Cycles through sit (10s), curious, groom (5s), yawn transition, 1-minute
 *   catnap, wake-up yawn, shocked, angry, sad, happy, and smooth transitions.
 * - When `canRoam` is `true` (`idleClock` OFF), weaves in walks across the notch
 *   and playful left/right edge scratches.
 * - When `canRoam` is `false` (`idleClock` ON), stays anchored in one spot with
 *   zero walking or edge-scratching.
 */
export function buildIdleChoreography(canRoam: boolean): ChoreoStep[] {
	const full: ChoreoStep[] = [
		{ kind: "idle", durationMs: 10_000 },
		{ kind: "curious", durationMs: 3_800 },
		{ kind: "walk", durationMs: 2_200, targetX: -0.82 },
		{ kind: "scratch-left", durationMs: 3_200 },
		{ kind: "groom", durationMs: 5_000 },
		{ kind: "walk", durationMs: 2_600, targetX: 0.28 },
		{ kind: "yawn", durationMs: 2_400 },
		{ kind: "sleep", durationMs: 60_000 },
		{ kind: "yawn", durationMs: 2_400 },
		{ kind: "idle", durationMs: 10_000 },
		{ kind: "shocked", durationMs: 2_800 },
		{ kind: "walk", durationMs: 1_800, targetX: 0.82 },
		{ kind: "scratch-right", durationMs: 3_200 },
		{ kind: "angry", durationMs: 3_400 },
		{ kind: "sad", durationMs: 4_000 },
		{ kind: "groom", durationMs: 5_000 },
		{ kind: "walk", durationMs: 2_200, targetX: 0 },
		{ kind: "happy", durationMs: 4_200 },
		{ kind: "yawn", durationMs: 2_200 },
	];
	if (canRoam) return full;
	return full.filter((s) => s.kind !== "walk" && s.kind !== "scratch-left" && s.kind !== "scratch-right");
}

/** Calculates a natural walk duration from normalized distance in `[-1, 1]`. */
export function walkDurationForDistance(fromX: number, toX: number): number {
	const dist = Math.abs(toX - fromX);
	const ms = Math.round((dist / 0.42) * 1000);
	return Math.max(900, Math.min(3_800, ms));
}

export function classifyAlertActivity(item: Activity | undefined): PetAlertKind {
	if (!item) return "shocked";
	const text = `${item.title} ${item.subtitle ?? ""}`;
	if (item.color?.toLowerCase() === "#eb6f92" || /\b(fail|failed|error|crash|crashed|panic|exited)\b/i.test(text)) {
		return "angry";
	}
	return "shocked";
}

interface MoodInputs {
	paused: boolean;
	hudReaction: PetHudReactionKind | null;
	alertKind: PetAlertKind | null;
	typing: boolean;
	sleepTransition: "entering" | "waking" | null;
	osSleeping: boolean;
	musicPlaying: boolean;
	agentWorking: boolean;
	agentMood?: AgentPetMood | null;
	choreoMood: PetMood;
}

/** Deterministic priority resolver for the pet's current mood. */
export function resolvePetMood(input: MoodInputs): PetMood {
	if (input.paused) return "idle";
	if (input.hudReaction === "mute") return "hud-mute";
	if (input.hudReaction === "volume") return "hud-volume";
	if (input.hudReaction === "brightness") return "hud-brightness";
	if (input.agentMood === "alert") return "alert";
	if (input.alertKind === "angry") return "angry";
	if (input.alertKind === "shocked") return "shocked";
	if (input.typing) return "typing";
	if (input.sleepTransition !== null) return "yawn";
	if (input.osSleeping) return "sleep";
	if (input.musicPlaying) return "music";
	if (input.agentMood) return input.agentMood;
	if (input.agentWorking) return "working";
	return input.choreoMood;
}

export function poseForMood(mood: PetMood): { pose: PetPose; intervalMs: number; bob: boolean } {
	switch (mood) {
		case "hud-volume":
		case "alert":
			return { pose: "alert", intervalMs: 0, bob: false };
		case "shocked":
			return { pose: "shocked", intervalMs: 0, bob: false };
		case "hud-mute":
			return { pose: "groom", intervalMs: 300, bob: false };
		case "hud-brightness":
		case "yawn":
			return { pose: "yawn", intervalMs: 950, bob: false };
		case "sleep":
			return { pose: "sleep", intervalMs: 780, bob: false };
		case "music":
		case "happy":
			return { pose: "happy", intervalMs: 320, bob: false };
		case "typing":
			return { pose: "typing", intervalMs: 130, bob: false };
		case "working":
			return { pose: "working", intervalMs: 360, bob: false };
		case "groom":
			return { pose: "groom", intervalMs: 260, bob: false };
		case "walk-left":
			return { pose: "walkLeft", intervalMs: 185, bob: false };
		case "walk-right":
			return { pose: "walkRight", intervalMs: 185, bob: false };
		case "scratch-left":
			return { pose: "scratchLeft", intervalMs: 240, bob: false };
		case "scratch-right":
			return { pose: "scratchRight", intervalMs: 240, bob: false };
		case "curious":
			return { pose: "curious", intervalMs: 540, bob: false };
		case "angry":
			return { pose: "angry", intervalMs: 170, bob: false };
		case "sad":
			return { pose: "sad", intervalMs: 0, bob: false };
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
	typing: ["tippy tappy ~", "coding together!", "*clack clack*"],
	music: ["vibing ♪", "good track ~", "paw tap ♪"],
	happy: ["purr ~", "happy paws!", "yay ~"],
	working: ["shipping code...", "watching agy", "compiling vibes"],
	alert: ["ooh!"],
	shocked: ["woah!", "eep!", "what was that!?"],
	curious: ["hmm?", "what's that?", "ooh?"],
	angry: ["hmph!", "grr...", "hey!"],
	sad: ["sigh...", "pet me?", "*pouts*"],
	"walk-left": ["patrol mode", "tip-toe ~", "exploring"],
	"walk-right": ["patrol mode", "tip-toe ~", "exploring"],
	"scratch-left": ["*scratch*", "sharp claws ~"],
	"scratch-right": ["*scratch*", "sharp claws ~"],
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
const SLEEP_TRANSITION_MS = 2_000;

export interface PetLiveState {
	enabled: boolean;
	skin: string;
	mood: PetMood;
	frame: SpriteFrame;
	bob: boolean;
	/** Normalized horizontal position in `[-1, 1]` (`0` = center / anchored). */
	posX: number;
	/** Smooth horizontal travel duration in ms for the current move. */
	moveDurationMs: number;
	/** True while actively walking (`walk-left` / `walk-right`) for linear stride motion. */
	walking: boolean;
	bubble: string | null;
}

/**
 * Drives the desktop pet's full choreography cycle, smooth roaming, stepped-frame
 * animations, and speech bubble. Pauses all timers whenever `paused` is true.
 * When `canRoam` is false (e.g. `idleClock` is ON), the pet stays anchored at `posX = 0`.
 */
export function usePetState(paused: boolean, canRoam = true): PetLiveState {
	const enabled = useSetting(petSettings.enabled);
	const skin = useSetting(petSettings.skin);
	const sleepAfterMinutes = useSetting(petSettings.sleepAfterMinutes);
	const bubblesEnabled = useSetting(petSettings.bubbles);
	const customMessages = useSetting(petSettings.customMessages);

	const active = enabled && !paused;
	const allSettings = useSettings();
	const rawAgent = allSettings["agents.activeProvider"];
	const activeAgentProvider = rawAgent === "claude" || rawAgent === "codex" ? rawAgent : "antigravity";
	const music = useProvider<MusicLike>("music");
	const ag = useProvider<UnifiedAgentState>(activeAgentProvider);
	const activities = useProvider<ActivitiesState>("activities");
	const hud = petHudReaction.use();

	const [idleMs, setIdleMs] = useState(0);
	const [typing, setTyping] = useState(false);
	const [alertKind, setAlertKind] = useState<PetAlertKind | null>(null);
	const [sleepTransition, setSleepTransition] = useState<"entering" | "waking" | null>(null);
	const [choreoMood, setChoreoMood] = useState<PetMood>("idle");
	const [posX, setPosX] = useState(0);
	const [moveDurationMs, setMoveDurationMs] = useState(320);
	const [frameIndex, setFrameIndex] = useState(0);
	const [bubble, setBubble] = useState<string | null>(null);
	const [hudKind, setHudKind] = useState<PetHudReactionKind | null>(null);

	const posXRef = useRef(0);
	posXRef.current = posX;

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

	// 1b. Listen to edge-triggered keyboard typing activity (`island://typing`, boolean only).
	useTauriEvent<boolean>("island://typing", (isTyping) => {
		setTyping(Boolean(isTyping));
	});
	useEffect(() => {
		if (!active) setTyping(false);
	}, [active]);

	// 2. Poll Windows OS idle time (`get_idle_ms`) for OS-idle sleep state.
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

	// Smooth yawn bridge when entering or waking from OS-idle sleep.
	const osSleeping = sleepAfterMinutes > 0 && idleMs >= sleepAfterMinutes * 60_000;
	const prevOsSleeping = useRef(false);
	useEffect(() => {
		if (!active) {
			prevOsSleeping.current = false;
			setSleepTransition(null);
			return;
		}
		if (osSleeping === prevOsSleeping.current) return;
		const entering = osSleeping;
		prevOsSleeping.current = osSleeping;
		setSleepTransition(entering ? "entering" : "waking");
		const timer = window.setTimeout(() => setSleepTransition(null), SLEEP_TRANSITION_MS);
		return () => window.clearTimeout(timer);
	}, [active, osSleeping]);

	// 3. Brief expressive reaction when a new notification / build / activity alert arrives.
	const lastAlertTs = useRef(0);
	const newestActivity = activities?.items[0];
	const newestAlertTs = newestActivity?.updatedAt ?? 0;
	useEffect(() => {
		if (!active || !newestAlertTs) return;
		if (lastAlertTs.current === 0) {
			lastAlertTs.current = newestAlertTs;
			return;
		}
		if (newestAlertTs <= lastAlertTs.current) return;
		lastAlertTs.current = newestAlertTs;
		setAlertKind(classifyAlertActivity(newestActivity));
		const timer = window.setTimeout(() => setAlertKind(null), ALERT_BURST_MS);
		return () => window.clearTimeout(timer);
	}, [active, newestAlertTs, newestActivity]);

	const musicPlaying = !!(music?.available && music?.playing);
	const agentWorking = !!ag?.sessions.some((s) => s.status === "working");
	const agentHighContext = !!ag?.sessions.some(
		(s) => (s.contextPct ?? 0) >= 85 && (s.status === "working" || Date.now() - s.lastEventAt < 30 * 60_000),
	);
	const agentMood = classifyAgentToolMood(
		ag?.pendingApprovals?.length ?? 0,
		ag?.liveTool,
		agentWorking,
		agentHighContext,
	);
	const choreoPaused =
		!active ||
		typing ||
		osSleeping ||
		sleepTransition !== null ||
		musicPlaying ||
		agentWorking ||
		agentMood !== null ||
		alertKind !== null ||
		hudKind !== null;

	// 4. Full autonomous choreography cycle (roams when `canRoam`, stays anchored when `idleClock` is ON).
	const stepIndexRef = useRef(0);
	useEffect(() => {
		if (!canRoam) {
			setPosX(0);
			setMoveDurationMs(320);
		}
	}, [canRoam]);

	useEffect(() => {
		if (choreoPaused) {
			if (!active) setChoreoMood("idle");
			return;
		}
		const steps = buildIdleChoreography(canRoam);
		stepIndexRef.current = stepIndexRef.current % steps.length;
		let timer: number | undefined;

		const runStep = () => {
			const step = steps[stepIndexRef.current % steps.length];
			stepIndexRef.current = (stepIndexRef.current + 1) % steps.length;

			if (step.kind === "walk" && canRoam) {
				const target = step.targetX ?? 0;
				const from = posXRef.current;
				const dir: PetMood = target < from ? "walk-left" : "walk-right";
				const dur = walkDurationForDistance(from, target);
				setChoreoMood(dir);
				setMoveDurationMs(dur);
				setPosX(target);
				timer = window.setTimeout(runStep, dur);
				return;
			}

			setChoreoMood(step.kind === "walk" ? "idle" : step.kind);
			timer = window.setTimeout(runStep, step.durationMs);
		};

		runStep();
		return () => window.clearTimeout(timer);
	}, [active, canRoam, choreoPaused]);

	const mood = resolvePetMood({
		paused: !active,
		hudReaction: hudKind,
		alertKind,
		typing,
		sleepTransition,
		osSleeping,
		musicPlaying,
		agentWorking,
		agentMood,
		choreoMood,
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
		const initial = window.setTimeout(showOnce, 8_000);
		const loop = window.setInterval(showOnce, BUBBLE_INTERVAL_MS);
		return () => {
			window.clearTimeout(initial);
			window.clearInterval(loop);
			window.clearTimeout(hideTimer);
		};
	}, [active, bubblesEnabled]);

	const walking = active && canRoam && (mood === "walk-left" || mood === "walk-right");

	return {
		enabled,
		skin,
		mood,
		frame: frames[frameIndex % frames.length],
		bob: active && bob,
		posX: canRoam ? posX : 0,
		moveDurationMs,
		walking,
		bubble: active && bubblesEnabled ? bubble : null,
	};
}
