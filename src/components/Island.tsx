import { motion } from "motion/react";
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { openedGlassTint, useAppearance, useSyncTheme } from "../core/appearance";
import { command, isTauri, providerAction, useTauriEvent } from "../core/bridge";
import { cn } from "../core/cn";
import { gestureSettings } from "../core/gestures";
import { useSyncLocale, useT } from "../core/i18n";
import { type IslandApi, IslandContext } from "../core/island";
import { usePetState } from "../core/petState";
import { setIslandControls } from "../core/plugins/host";
import { useSetting, useSettings } from "../core/settings";
import { useGlass } from "../core/useGlass";
import { useHitRects } from "../core/useHitRects";
import { useIslandController } from "../core/useIslandController";
import { useIslandDrag } from "../core/useIslandDrag";
import { modules } from "../modules";
import { QUIET_MODE_KEY } from "../modules/control-center/types";
import { requestFindFocus } from "../modules/find/store";
import { PetBubble } from "./DesktopPet";
import { AmbientBubbles, SecondaryBubble } from "./island/Bubbles";
import { islandContent } from "./island/content";
import { GlassProbes } from "./island/GlassProbes";
import {
	ambientWidth,
	BUBBLE,
	BUBBLE_GAP,
	geometry,
	isMinimizedSliver,
	sizeMetrics,
	variantOf,
} from "./island/geometry";
import { launcherSize } from "./island/Launcher";
import { QuickMenu } from "./island/QuickMenu";
import { Rim } from "./island/Rim";
import { Surface } from "./island/Surface";
import { useIslandFileDrop } from "./island/useIslandFileDrop";
import { PluginBackgrounds } from "./plugins/PluginBackgrounds";

export function Island() {
	useSyncTheme();
	const ctl = useIslandController(modules);
	const t = useT();
	const { mode, primary, secondary, focused } = ctl;
	const look = useAppearance();
	const windows = look.style === "windows";
	const v = variantOf(look);
	const big = mode === "expanded" || mode === "peek";
	useHitRects();
	const glassEnabled = useGlass(look.glass, big);
	useSyncLocale();
	useIslandFileDrop(ctl);

	// Hint WebView2 to trim idle memory once the island rests collapsed.
	useEffect(() => {
		if (isTauri) void command("set_island_idle", { idle: !big });
	}, [big]);

	const bigSize = ctl.launcher
		? launcherSize(ctl.launcherEntries.length)
		: mode === "peek"
			? (focused?.view.peekSize ?? focused?.view.expandedSize)
			: focused?.view.expandedSize;
	const minimized = isMinimizedSliver(windows, ctl.maximized, ctl.foreground.keepPillWhenMaximized, primary);
	const g = geometry(v, look, mode, bigSize, primary, minimized);
	const hidden = mode === "hidden";
	const swallowed = mode === "swallowed";
	const resting = mode === "compact" || mode === "idle";
	const minimizedResting = minimized && resting;
	const showSecondary = mode === "compact" && !minimized && secondary !== undefined;
	const transition = big ? v.expandSpring : v.shellSpring;

	const drag = useIslandDrag({
		width: g.width,
		leftExtra: g.ear + (resting && !minimized ? ambientWidth(ctl.entries.filter((e) => e.view.ambient).length) : 0),
		rightExtra: g.ear + (showSecondary ? BUBBLE_GAP + BUBBLE : 0),
		canReturn: !big,
		onDragChange: ctl.lockHover,
	});

	// Global shortcut: the page opens (controller) and its input takes the keyboard.
	useTauriEvent("island://find", requestFindFocus);

	const api: IslandApi = useMemo(
		() => ({ mode, tab: ctl.tab, expand: ctl.expand, collapse: ctl.collapse, keepOpen: ctl.keepOpen }),
		[mode, ctl.tab, ctl.expand, ctl.collapse, ctl.keepOpen],
	);

	// What plugins may ask of the island (`island.expand` / `collapse`).
	useEffect(() => {
		setIslandControls({ expand: ctl.expand, collapse: ctl.collapse });
		return () => setIslandControls(null);
	}, [ctl.expand, ctl.collapse]);

	const middleClickMedia = useSetting(gestureSettings.middleClickMedia);
	const rightClickSettings = useSetting(gestureSettings.rightClickSettings);
	const [quickMenuOpen, setQuickMenuOpen] = useState(false);
	const closeQuickMenu = useCallback(() => setQuickMenuOpen(false), []);

	// Dismiss the collapsed right-click popover on press-outside or leaving resting state.
	useTauriEvent("island://press-outside", closeQuickMenu);
	useEffect(() => {
		if (!resting && quickMenuOpen) setQuickMenuOpen(false);
	}, [resting, quickMenuOpen]);
	useEffect(() => {
		if (!quickMenuOpen) return;
		ctl.lockHover(true);
		return () => ctl.lockHover(false);
	}, [quickMenuOpen, ctl.lockHover]);

	const allSettings = useSettings();
	const petPaused = hidden || swallowed || mode !== "idle" || minimized;
	const quietContext = ctl.foreground.context === "quiet" || allSettings[QUIET_MODE_KEY] === true;
	const hasContextMiniView = ctl.foreground.context === "dev" || ctl.foreground.context === "media";
	const petCanRoam = !look.idleClock && !hasContextMiniView;
	const { roamRangePx: petRoamRangePx } = sizeMetrics(look.size, windows);
	const pet = usePetState(petPaused, petCanRoam);
	const content = islandContent(ctl, look, v, pet);
	const openedGlass = big && glassEnabled;
	const earStyle = {
		"--ear-fill": openedGlass ? openedGlassTint(look.glass, look.theme) : big ? "var(--base)" : "var(--island)",
	} as CSSProperties;
	const shellRim = minimizedResting ? null : (
		<Rim look={look} notch={!windows} earFade={Math.min(g.ear, Math.floor(g.height * 0.45))} />
	);
	const bubble = { transition: v.shellSpring, rim: <Rim look={look} />, onOpen: ctl.expand };

	return (
		<IslandContext.Provider value={api}>
			<PluginBackgrounds />
			<div className="pointer-events-none fixed inset-0 flex items-start justify-center">
				{/* The tray's black hole: the island spins into its own center and comes back out. */}
				<motion.div
					className="pointer-events-none relative flex origin-center justify-center"
					// Spinning away can't be followed by a rectangular cutout.
					{...(swallowed ? { "data-glass-off": true } : {})}
					initial={false}
					animate={swallowed ? { scale: 0, rotate: -200, opacity: 0 } : { scale: 1, rotate: 0, opacity: 1 }}
					transition={
						swallowed
							? { duration: 0.46, ease: [0.55, 0, 1, 0.45] }
							: { duration: 0.56, ease: [0.34, 1.4, 0.64, 1], opacity: { duration: 0.26 } }
					}
				>
					<motion.div
						className={cn(
							"pointer-events-auto relative touch-none will-change-[width,height,transform] focus-visible:outline-2 focus-visible:outline-accent",
							drag.dragging && "cursor-grabbing **:cursor-grabbing",
						)}
						role={resting ? "button" : undefined}
						tabIndex={resting ? 0 : undefined}
						aria-label={resting ? t("common.expandIsland") : undefined}
						{...(hidden || swallowed ? {} : { "data-hit": true })}
						{...ctl.domHover}
						style={{ ...drag.style, marginTop: v.top }}
						onPointerDown={drag.onPointerDown}
						onClickCapture={drag.onClickCapture}
						onUpdate={drag.onShellUpdate}
						onWheel={ctl.onWheel}
						onKeyDown={(e) => {
							if (!resting) return;
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								if (quickMenuOpen) {
									setQuickMenuOpen(false);
									return;
								}
								ctl.expand();
							}
						}}
						onMouseDown={(e) => {
							// Prevent WebView2's default middle-click autoscroll icon on the collapsed notch.
							if (resting && e.button === 1 && middleClickMedia) {
								e.preventDefault();
							}
						}}
						onAuxClick={(e) => {
							if (!resting || e.button !== 1 || !middleClickMedia) return;
							e.preventDefault();
							e.stopPropagation();
							ctl.suppressHoverOpen(400);
							void providerAction("music", "toggle");
						}}
						onContextMenu={(e) => {
							if (!resting || !rightClickSettings) return;
							e.preventDefault();
							e.stopPropagation();
							ctl.suppressHoverOpen(800);
							setQuickMenuOpen((open) => !open);
						}}
						initial={false}
						animate={{
							width: g.width,
							height: g.height,
							opacity: hidden ? 0 : 1,
							y: hidden ? -g.height - 12 - v.top : 0,
						}}
						transition={transition}
						onClick={() => {
							if (quickMenuOpen) {
								setQuickMenuOpen(false);
								return;
							}
							if (resting) ctl.expand();
						}}
					>
						{/* Concave "ears" that blend the notch into the top edge of the screen. */}
						{!windows && (
							<>
								<motion.span
									{...(openedGlass ? { "data-glass": "earLeft" } : {})}
									className="pointer-events-none absolute top-0 right-full bg-[radial-gradient(circle_at_0_100%,transparent_70%,var(--ear-fill)_71%)]"
									style={earStyle}
									initial={false}
									animate={{ width: g.ear, height: g.ear }}
									transition={v.shellSpring}
								>
									{openedGlass && <GlassProbes />}
								</motion.span>
								<motion.span
									{...(openedGlass ? { "data-glass": "earRight" } : {})}
									className="pointer-events-none absolute top-0 left-full bg-[radial-gradient(circle_at_100%_100%,transparent_70%,var(--ear-fill)_71%)]"
									style={earStyle}
									initial={false}
									animate={{ width: g.ear, height: g.ear }}
									transition={v.shellSpring}
								>
									{openedGlass && <GlassProbes />}
								</motion.span>
							</>
						)}

						<Surface
							g={g}
							big={big}
							glassEnabled={glassEnabled}
							look={look}
							transition={transition}
							contentKey={content.key}
							rim={shellRim}
						>
							{content.node}
						</Surface>

						<AmbientBubbles
							entries={ctl.entries}
							visible={resting && !minimized}
							shrunk={mode === "idle" && !windows}
							{...bubble}
						/>
						<SecondaryBubble entry={showSecondary ? secondary : undefined} {...bubble} />
						<PetBubble
							text={petPaused || quickMenuOpen || quietContext ? null : pet.bubble}
							offsetX={petCanRoam ? pet.posX * petRoamRangePx * 0.55 : 0}
						/>
						<QuickMenu open={resting && quickMenuOpen} onClose={closeQuickMenu} />
					</motion.div>
				</motion.div>
			</div>
		</IslandContext.Provider>
	);
}
