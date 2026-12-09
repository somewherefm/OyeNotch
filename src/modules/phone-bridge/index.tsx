/**
 * Self-hosted LAN Phone Bridge (opt-in, launcher-only).
 * Backend: `src-tauri/src/providers/bridge/`.
 */
import { SmartphoneIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import { useT } from "../../core/i18n";
import type { IslandModule, ModuleView } from "../../core/types";
import { useNow } from "../ai-agents/common/format";
import { PhoneBridgePanel } from "./components/PhoneBridgePanel";
import { PhoneBridgeSettings } from "./components/PhoneBridgeSettings";
import { type BridgeState, PHONE_BRIDGE_PROVIDER } from "./types";

const BRIDGE_ACCENT = "#c4a7e7";

export const phoneBridgeModule: IslandModule = {
	id: "phone-bridge",
	title: "phoneBridge.title",
	settingsIcon: <SmartphoneIcon size={15} />,
	SettingsSection: PhoneBridgeSettings,
	useView(): ModuleView {
		const t = useT();
		const state = useProvider<BridgeState>(PHONE_BRIDGE_PROVIDER);
		const running = state?.running ?? false;
		const now = useNow(15_000, running && state?.lockedUntil != null);
		const locked = state?.lockedUntil != null && state.lockedUntil > now;

		return {
			active: false,
			priority: 0,
			accent: BRIDGE_ACCENT,
			icon: <SmartphoneIcon size={15} color={BRIDGE_ACCENT} />,
			// Persistent "Bridge ON" ambient indicator on the left of the notch while listening.
			ambient: running ? (
				<span className="relative grid size-full place-items-center text-accent" title={t("common.phoneActiveBadge")}>
					<SmartphoneIcon size={15} />
					<span className="absolute top-1.5 right-1.5 size-1.5 animate-pulse rounded-full bg-ok shadow-[0_0_6px_var(--color-ok)] motion-reduce:animate-none" />
				</span>
			) : undefined,
			expanded: <PhoneBridgePanel state={state} />,
			expandedSize: running ? { width: 580, height: locked ? 384 : 344 } : { width: 520, height: 190 },
		};
	},
};
