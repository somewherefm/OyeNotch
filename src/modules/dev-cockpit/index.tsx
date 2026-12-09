/**
 * Developer Cockpit — active project git status, in-process listening dev ports
 * with LAN QR sharing, lightweight build watcher, and local-only Quick Actions.
 * Default placement: launcher-only. Backend: `src-tauri/src/providers/dev_cockpit/`.
 */
import { LoaderCircleIcon, TerminalIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import { useT } from "../../core/i18n";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { DevCockpitPanel } from "./components/DevCockpitPanel";
import { DevCockpitSettings } from "./components/DevCockpitSettings";
import { devCockpitSettings } from "./settings";
import { DEV_COCKPIT_PROVIDER, type DevCockpitState } from "./types";

const COCKPIT_ACCENT = "#c4a7e7";

export const devCockpitModule: IslandModule = {
	id: "dev-cockpit",
	title: "devCockpit.title",
	settingsIcon: <TerminalIcon size={15} />,
	settings: [devCockpitSettings.buildAlerts],
	SettingsSection: DevCockpitSettings,
	useView(): ModuleView {
		const t = useT();
		const state = useProvider<DevCockpitState>(DEV_COCKPIT_PROVIDER);
		const quickActions = useSetting(devCockpitSettings.quickActions);

		const runningAction = state?.actionStates.find((s) => s.running);
		const busyLabel = runningAction
			? (quickActions.find((a) => a.id === runningAction.id)?.label ?? t("common.devActionDefault"))
			: null;

		const hasActions = quickActions.length > 0;
		const portRows = Math.min(4, Math.max(1, state?.ports.length ?? 1));
		const height = Math.min(460, Math.max(308, 224 + portRows * 28 + (hasActions ? 34 : 18)));

		return {
			// Only user-initiated Quick Actions take over the compact pill; passive background
			// builds show inside the Cockpit card and peek via `activities` when they finish.
			active: !!busyLabel,
			priority: runningAction ? 52 : 0,
			accent: COCKPIT_ACCENT,
			icon: <TerminalIcon size={15} color={COCKPIT_ACCENT} />,
			compact: busyLabel
				? {
						left: (
							<>
								<LoaderCircleIcon size={15} className="animate-spin text-accent motion-reduce:animate-none" />
								<span className="max-w-44 truncate text-[12.5px] font-semibold text-text">{busyLabel}</span>
							</>
						),
						right: state?.activeProject ? (
							<span className="max-w-28 truncate text-[11.5px] text-text-dim">{state.activeProject.name}</span>
						) : null,
						width: 320,
					}
				: undefined,
			expanded: <DevCockpitPanel state={state} />,
			expandedSize: { width: 600, height },
		};
	},
};
