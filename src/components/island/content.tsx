import type { ReactNode } from "react";
import type { Appearance } from "../../core/appearance";
import { cn } from "../../core/cn";
import type { PetLiveState } from "../../core/petState";
import { type IslandController, LAUNCHER } from "../../core/useIslandController";
import { IdleClock } from "../IdleClock";
import { isMinimizedSliver, sizeMetrics, type Variant } from "./geometry";
import { Launcher } from "./Launcher";
import { Tabs } from "./Tabs";

/**
 * What fills the island in its current mode. `key` changes whenever the
 * content does, so the swap animates.
 */
export function islandContent(
	ctl: IslandController,
	look: Appearance,
	v: Variant,
	pet?: PetLiveState,
): { key: string; node: ReactNode } {
	const { mode, primary, focused } = ctl;
	const windows = look.style === "windows";
	const minimized = isMinimizedSliver(windows, ctl.maximized, ctl.foreground.keepPillWhenMaximized, primary);

	if (mode === "compact" && primary?.view.compact) {
		if (minimized) return { key: "idle:min", node: null };
		return {
			key: `compact:${primary.module.id}`,
			node: (
				<div className="relative flex h-full items-center justify-between overflow-hidden rounded-[inherit] pr-3 pl-2">
					{primary.view.compact.background}
					<div className="relative z-10 flex min-w-0 items-center gap-2">{primary.view.compact.left}</div>
					<div className="relative z-10 flex min-w-0 items-center justify-end gap-2">{primary.view.compact.right}</div>
				</div>
			),
		};
	}

	if ((mode === "expanded" || mode === "peek") && (focused || ctl.launcher)) {
		const tabs = mode === "expanded" && (
			<Tabs
				entries={ctl.tabs}
				current={ctl.tab}
				onSelect={ctl.setTab}
				iconsOnly={windows}
				bottom={v.tabsAtBottom}
				transition={v.shellSpring}
				extra={ctl.launcher ? undefined : focused?.view.tabBarExtra}
				pinned={ctl.pinned}
				onPin={ctl.setPinned}
			/>
		);
		const body = ctl.launcher ? (
			<Launcher entries={ctl.launcherEntries} onSelect={ctl.setTab} />
		) : mode === "peek" && focused?.view.peek ? (
			focused.view.peek
		) : (
			focused?.view.expanded
		);
		return {
			key: ctl.launcher
				? `big:${LAUNCHER}`
				: `${mode === "peek" && focused?.view.peek ? "peek" : "big"}:${focused?.module.id}`,
			node: (
				<div className={cn("flex h-full flex-col px-5 pt-3.5 pb-4.5", v.tabsAtBottom && "pb-2")}>
					{!v.tabsAtBottom && tabs}
					<div className="min-h-0 flex-1">{body}</div>
					{v.tabsAtBottom && tabs}
				</div>
			),
		};
	}

	if (mode === "idle" || mode === "swallowed") {
		if (minimized) return { key: "idle:min", node: null };
		const metrics = sizeMetrics(look.size, windows);
		const ctx = ctl.foreground.context;
		return {
			key: look.idleClock ? `idle:clock:${ctx}` : `idle:${ctx}`,
			node: (
				<IdleClock
					showClock={look.idleClock}
					pet={pet}
					roamRangePx={metrics.roamRangePx}
					petSize={metrics.petSize}
					contextPetSize={metrics.contextPetSize}
					clockFontPx={metrics.clockFontPx}
					context={ctx}
				/>
			),
		};
	}

	return { key: "idle", node: null };
}
