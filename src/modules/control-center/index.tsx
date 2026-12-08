import { SlidersHorizontalIcon } from "lucide-react";
import { Block, Desc } from "../../components/ui/card";
import { useProvider } from "../../core/bridge";
import { useT } from "../../core/i18n";
import type { IslandModule, ModuleView } from "../../core/types";
import { ControlCenterPanel } from "./components/ControlCenterPanel";
import { CONTROL_CENTER_IRIS, CONTROL_CENTER_PROVIDER, type ControlCenterState } from "./types";

function ControlCenterSettings() {
	const t = useT();
	return (
		<Block>
			<Desc>{t("controlCenter.desc")}</Desc>
		</Block>
	);
}

export const controlCenterModule: IslandModule = {
	id: "control-center",
	title: "controlCenter.title",
	settingsIcon: <SlidersHorizontalIcon size={14} />,
	SettingsSection: ControlCenterSettings,
	useView(): ModuleView {
		const state = useProvider<ControlCenterState>(CONTROL_CENTER_PROVIDER);

		return {
			active: false,
			priority: 12,
			accent: CONTROL_CENTER_IRIS,
			icon: <SlidersHorizontalIcon size={14} color={CONTROL_CENTER_IRIS} />,
			expanded: <ControlCenterPanel state={state} />,
			expandedSize: { width: 560, height: 224 },
		};
	},
};
