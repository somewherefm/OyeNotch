import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState, type WheelEvent } from "react";
import { QUIET_MODE_KEY } from "../modules/control-center/types";
import { command, isTauri, providerAction, useTauriEvent } from "./bridge";
import { computeVolumeWheelDelta, gestureSettings, SCROLL_SUPPRESS_MS } from "./gestures";
import { usePluginEntries, usePluginModules } from "./plugins/modules";
import {
	behaviorSettings,
	ISLAND_HIDDEN_KEY,
	inOrder,
	layoutSettings,
	moduleEnabled,
	openTrigger,
	readSetting,
	type Values as Settings,
	useSettings,
} from "./settings";
import type { IslandMode, IslandModule, ModuleEntry } from "./types";
import { useForegroundContext } from "./useForegroundContext";
import { useIslandHover } from "./useIslandHover";
import { usePeek } from "./usePeek";
import { useTabMemory } from "./useTabMemory";

export type { ModuleEntry } from "./types";

/** Mouse wheel switches tabs at most this often. */
const WHEEL_STEP_MS = 260;

/** Pseudo tab: the grid with every module. */
export const LAUNCHER = "launcher";

export type IslandController = ReturnType<typeof useIslandController>;

/**
 * Decides what the island shows: which modules are active, which one owns the
 * main slot, and whether the island is idle, compact, peeking or expanded.
 */
export function useIslandController(modules: IslandModule[]) {
	const settings = useSettings();
	const pluginModules = usePluginModules();
	const entries = useModuleEntries(modules, pluginModules, settings);
	const fullscreen = useFullscreen();
	const maximized = useMaximized();
	const foreground = useForegroundContext(fullscreen);

	// Required actions (such as a hydration reminder at zero) take precedence
	// over ordinary attention requests when deciding which tab opens.
	const forcedId = entries.find((e) => e.view.forceExpanded)?.module.id ?? null;
	const attentionId = forcedId ?? entries.find((e) => e.view.attention)?.module.id ?? null;
	const tabMemory = useTabMemory(attentionId);
	const quietMode = settings[QUIET_MODE_KEY] === true;
	const { peekId, peek, endPeek } = usePeek(entries, quietMode);
	const hover = useIslandHover({
		// While a maximized window is open, require a click to open (still collapses on mouse-leave).
		expandOnHover: openTrigger(settings) === "hover" && !maximized,
		collapseOnLeave: readSetting(settings, behaviorSettings.closeOn) === "leave",
		onOpen: tabMemory.onIslandOpen,
		onClose: tabMemory.onIslandClose,
	});

	const { primary, secondary } = useBusiest(entries);
	const forceExpanded = forcedId !== null;
	const mode = islandMode({
		swallowed: settings[ISLAND_HIDDEN_KEY] === true,
		hidden: fullscreen && readSetting(settings, behaviorSettings.hideInFullscreen),
		expanded: hover.open,
		forceExpanded,
		peeking: peekId !== null,
		busy: primary !== undefined,
	});

	// A remembered tab whose module was turned off meanwhile doesn't count.
	const { tab } = tabMemory;
	const openTab = tab === LAUNCHER || entries.some((e) => e.module.id === tab) ? tab : null;
	const focusedId =
		forcedId ??
		(mode === "peek"
			? peekId
			: (openTab ??
				(primary && !primary.module.backgroundOnly ? primary.module.id : undefined) ??
				entries.find((e) => !e.view.hidden && !e.module.backgroundOnly)?.module.id ??
				null));
	const focused = entries.find((e) => e.module.id === focusedId);
	const tabs = tabBar(entries, settings, focusedId);
	const launcherEntries = entries.filter((e) => !e.module.backgroundOnly);

	/** A tab picked by the user: the island may shrink away from the pointer. */
	const selectTab = useCallback(
		(id: string | null) => {
			hover.expectResize();
			tabMemory.setTab(id);
		},
		[hover.expectResize, tabMemory.setTab],
	);

	const expand = useCallback(
		(moduleId?: string) => {
			const preferred =
				!moduleId &&
				!attentionId &&
				foreground.preferredTab &&
				entries.some((e) => e.module.id === foreground.preferredTab)
					? foreground.preferredTab
					: undefined;
			const target = moduleId ?? preferred;
			if (target) tabMemory.openOn(target);
			endPeek();
			hover.expand();
		},
		[attentionId, entries, foreground.preferredTab, tabMemory.openOn, endPeek, hover.expand],
	);

	const collapse = useCallback(() => {
		endPeek();
		hover.collapse();
	}, [endPeek, hover.collapse]);

	// The pinned video went back to the island: show the player for a moment.
	useTauriEvent("pip://return", () => peek("music"));
	// Global shortcuts (`core/shortcuts.ts`) open "Ask Claude" and "Find on screen".
	const enabled = (id: string) => entries.some((e) => e.module.id === id);
	useTauriEvent("island://ask", () => enabled("ask") && expand("ask"));
	useTauriEvent("island://find", () => enabled("find") && expand("find"));
	useTauriEvent<string>("island://open-module", (id) => enabled(id) && expand(id));
	useTauriEvent<boolean>("island://hover", hover.onPointer);
	useTauriEvent("island://press-outside", hover.onPressOutside);
	usePressOutsideInBrowser(hover.onPressOutside);

	const onTabWheel = useWheelTabs(
		mode === "expanded",
		tabs.map((e) => e.module.id),
		focusedId,
		selectTab,
	);
	const scrollVolumeEnabled = readSetting(settings, gestureSettings.scrollVolume);
	const scrollVolumeStep = readSetting(settings, gestureSettings.scrollVolumeStep);
	const lastVolWheel = useRef(0);
	const handleCollapsedVolumeWheel = useCallback(
		(deltaY: number, preventDefault: () => void) => {
			if ((mode !== "idle" && mode !== "compact") || !scrollVolumeEnabled) return;
			const delta = computeVolumeWheelDelta(deltaY, scrollVolumeStep);
			if (delta === 0) return;
			preventDefault();
			// Suppress hover-open FIRST with a sliding window so scrolling never fires the 110ms timer.
			hover.suppressHoverOpen(SCROLL_SUPPRESS_MS);
			const now = performance.now();
			if (now - lastVolWheel.current < 45) return;
			lastVolWheel.current = now;
			void providerAction("music", "volume_step", { delta });
		},
		[mode, scrollVolumeEnabled, scrollVolumeStep, hover.suppressHoverOpen],
	);

	// In Tauri, the transparent overlay only receives wheel events while the cursor
	// is inside a `[data-hit]` rect (which includes the `PAD` halo around the 8px
	// maximized sliver). Listening on `window` ensures scrolling anywhere in that
	// hit zone adjusts volume instead of missing the 8px DOM element.
	useEffect(() => {
		if (!isTauri || (mode !== "idle" && mode !== "compact") || !scrollVolumeEnabled) return;
		const onWindowWheel = (e: globalThis.WheelEvent) => {
			handleCollapsedVolumeWheel(e.deltaY, () => e.preventDefault());
		};
		window.addEventListener("wheel", onWindowWheel, { passive: false });
		return () => window.removeEventListener("wheel", onWindowWheel);
	}, [mode, scrollVolumeEnabled, handleCollapsedVolumeWheel]);

	const onWheel = useCallback(
		(e: WheelEvent) => {
			if (mode === "expanded") {
				onTabWheel(e);
				return;
			}
			if (!isTauri) {
				handleCollapsedVolumeWheel(e.deltaY, () => e.preventDefault());
			}
		},
		[mode, onTabWheel, handleCollapsedVolumeWheel],
	);

	return {
		entries,
		launcherEntries,
		tabs,
		launcher: mode === "expanded" && focusedId === LAUNCHER,
		mode,
		maximized,
		foreground,
		primary,
		secondary,
		focused,
		tab: focusedId,
		setTab: selectTab,
		expand,
		peek,
		collapse,
		keepOpen: hover.keepOpen,
		pinned: hover.pinned,
		setPinned: hover.setPin,
		lockHover: hover.lockHover,
		suppressHoverOpen: hover.suppressHoverOpen,
		onWheel,
		/** Browser-only hover handlers (Tauri uses the backend hit-test). */
		domHover: isTauri
			? {}
			: {
					onMouseEnter: () => hover.onPointer(true),
					// Moving onto a plugin's iframe "leaves" the page; the pointer is still over the island.
					onMouseLeave: (e: MouseEvent<HTMLElement>) => {
						const r = e.currentTarget.getBoundingClientRect();
						const inside = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
						if (!inside) hover.onPointer(false);
					},
				},
	};
}

/**
 * Every enabled module with its current view, in the order chosen in the
 * settings. The built-in registry is static, so calling each module's hook in
 * order is stable; disabled modules still run their hook (rules of hooks) but
 * are dropped. Plugins come and go, so their views come from one hook for all.
 */
function useModuleEntries(modules: IslandModule[], pluginModules: IslandModule[], settings: Settings): ModuleEntry[] {
	const plugins = usePluginEntries(pluginModules);
	return inOrder(
		modules
			// biome-ignore lint/correctness/useHookAtTopLevel: the module registry is static, so the hook order is stable
			.map((module) => ({ module, view: module.useView() }))
			.concat(plugins)
			.filter(({ module }) => readSetting(settings, moduleEnabled(module))),
		(e) => e.module.id,
		readSetting(settings, layoutSettings.order),
	);
}

/** The two active modules with the highest priority. */
function useBusiest(entries: ModuleEntry[]) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed on a signature so a new entries array with the same views keeps the memo
	const active = useMemo(
		() => entries.filter((e) => e.view.active).sort((a, b) => b.view.priority - a.view.priority),
		[entries.map((e) => `${e.module.id}:${e.view.active}:${e.view.priority}`).join()],
	);
	// Looked up again so the views are this render's, not the memoized ones.
	const fresh = (e?: ModuleEntry) => (e ? entries.find((x) => x.module.id === e.module.id) : undefined);
	return { primary: fresh(active[0]), secondary: fresh(active[1]) };
}

/** Browser preview: a press on the page but off the island counts as outside. */
function usePressOutsideInBrowser(onPressOutside: () => void) {
	const latest = useRef(onPressOutside);
	latest.current = onPressOutside;
	useEffect(() => {
		if (isTauri) return;
		const onDown = (e: PointerEvent) => {
			if (!(e.target as Element).closest("[data-hit]")) latest.current();
		};
		window.addEventListener("pointerdown", onDown);
		return () => window.removeEventListener("pointerdown", onDown);
	}, []);
}

/** Fullscreen apps hide the island. */
function useFullscreen() {
	const [fullscreen, setFullscreen] = useState(false);
	useTauriEvent<boolean>("island://fullscreen", setFullscreen);
	useEffect(() => {
		command<boolean>("is_fullscreen_active").then((v) => setFullscreen(!!v));
	}, []);
	return fullscreen;
}

/** Any maximized window on the island's monitor minimizes the notch idle sliver. */
function useMaximized() {
	const [maximized, setMaximized] = useState(false);
	useTauriEvent<boolean>("island://maximized", setMaximized);
	useEffect(() => {
		command<boolean>("is_maximized_active").then((v) => setMaximized(!!v));
	}, []);
	return maximized;
}

function islandMode(s: {
	swallowed: boolean;
	hidden: boolean;
	expanded: boolean;
	forceExpanded: boolean;
	peeking: boolean;
	busy: boolean;
}): IslandMode {
	if (s.swallowed) return "swallowed";
	if (s.hidden) return "hidden";
	if (s.expanded || s.forceExpanded) return "expanded";
	if (s.peeking) return "peek";
	if (s.busy) return "compact";
	return "idle";
}

/**
 * Tab bar: the pinned modules that aren't hidden (empty), those pinned "even
 * when empty", any busy one, and the focused one. Background-only engines
 * (such as `activities`) never sit in the tab bar or launcher.
 */
function tabBar(entries: ModuleEntry[], settings: Settings, focusedId: string | null) {
	const pinned = readSetting(settings, layoutSettings.pinned);
	const pinnedAlways = readSetting(settings, layoutSettings.pinnedAlways);
	return entries.filter(
		(e) =>
			!e.module.backgroundOnly &&
			(pinnedAlways.includes(e.module.id) ||
				(!e.view.hidden && (pinned.includes(e.module.id) || e.view.active)) ||
				e.module.id === focusedId),
	);
}

/** Mouse wheel over the open island flips through the tabs. */
function useWheelTabs(enabled: boolean, tabIds: string[], current: string | null, select: (id: string) => void) {
	const lastWheel = useRef(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the joined ids so a new array with the same tabs keeps the callback
	return useCallback(
		(e: WheelEvent) => {
			if (!enabled || Math.abs(e.deltaY) < 4) return;
			// Scrollable content (chat, lists) keeps the wheel for itself.
			if ((e.target as Element).closest("[data-scroll]")) return;
			const now = performance.now();
			if (now - lastWheel.current < WHEEL_STEP_MS) return;
			lastWheel.current = now;
			const i = tabIds.indexOf(current ?? "");
			const next = tabIds[Math.min(tabIds.length - 1, Math.max(0, i + Math.sign(e.deltaY)))];
			if (next && next !== current) select(next);
		},
		[enabled, current, tabIds.join(), select],
	);
}
