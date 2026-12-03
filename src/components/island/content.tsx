import type { ReactNode } from "react";
import type { Appearance } from "../../core/appearance";
import { cn } from "../../core/cn";
import type { PetLiveState } from "../../core/petState";
import { type IslandController, LAUNCHER } from "../../core/useIslandController";
import { IdleClock } from "../IdleClock";
import type { Variant } from "./geometry";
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

	if (mode === "compact" && primary?.view.compact) {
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
		return {
			key: ctl.launcher ? `big:${LAUNCHER}` : `big:${focused?.module.id}`,
			node: (
				<div className={cn("flex h-full flex-col px-5 pt-3.5 pb-4.5", v.tabsAtBottom && "pb-2")}>
					{!v.tabsAtBottom && tabs}
					<div className="min-h-0 flex-1">
						{ctl.launcher ? <Launcher entries={ctl.launcherEntries} onSelect={ctl.setTab} /> : focused?.view.expanded}
					</div>
					{v.tabsAtBottom && tabs}
				</div>
			),
		};
	}

	if (mode === "idle" || mode === "swallowed") {
		if (!windows && ctl.maximized) return { key: "idle:min", node: null };
		const roamRangePx = windows ? 40 : 54;
		return {
			key: look.idleClock ? "idle:clock" : "idle",
			node: <IdleClock showClock={look.idleClock} pet={pet} roamRangePx={roamRangePx} />,
		};
	}

	return { key: "idle", node: null };
}
