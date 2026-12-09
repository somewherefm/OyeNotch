import { RefreshCwIcon } from "lucide-react";
import { useEffect, useRef } from "react";
/**
 * Live activities — alerts and ongoing activities from the local HTTP API,
 * plus the system's own (Rosé Pine volume/brightness HUD, battery, Bluetooth)
 * and alerts other modules raise (Windows notifications, Dev Cockpit builds).
 * Backend: `src-tauri/src/providers/activities/`.
 */
import { Badge } from "../../components/Glyph";
import { Empty } from "../../components/ui/text";
import { useProvider } from "../../core/bridge";
import { hudSettings } from "../../core/gestures";
import { useT } from "../../core/i18n";
import { petSettings } from "../../core/petConfig";
import { triggerPetHudReaction } from "../../core/petState";
import { moduleEnabled, readSetting, useSettings } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { ActivityCard } from "./components/ActivityCard";
import { ActivityCompactLeft, ActivityCompactRight } from "./components/ActivityCompact";
import { ApiSettings } from "./components/ApiSettings";
import { LevelHudBackground, LevelHudLeft, LevelHudRight } from "./components/LevelHud";
import { classifyLevelHud, resolveHudLayout } from "./hudModel";
import { activitySettings, SOURCE_SETTING } from "./settings";
import { ACTIVITIES_PROVIDER, type ActivitiesState, type Activity } from "./types";

const ROW = 58;
const MAX_ROWS = 4;

/** Sources owned by other modules: shown only while that module is on. */
const MODULE_SOURCES: Record<string, string> = {
	notification: "notifications",
	ask: "ask",
	monitor: "monitor",
};

export const activitiesModule: IslandModule = {
	id: "activities",
	title: "activities.title",
	backgroundOnly: true,
	settingsIcon: <RefreshCwIcon size={14} />,
	settings: Object.values(activitySettings),
	SettingsSection: ApiSettings,
	useHiddenSettings() {
		const state = useProvider<ActivitiesState>(ACTIVITIES_PROVIDER);
		return state?.hasBattery === false ? [activitySettings.battery.key] : [];
	},
	useView(): ModuleView {
		const state = useProvider<ActivitiesState>(ACTIVITIES_PROVIDER);
		const settings = useSettings();

		const shown = (a: Activity) => {
			const owner = MODULE_SOURCES[a.source];
			if (owner) return readSetting(settings, moduleEnabled({ id: owner, title: "activities.title" }));
			return readSetting(settings, SOURCE_SETTING[a.source] ?? activitySettings.api);
		};
		const items = (state?.items ?? []).filter(shown);
		const alert = items.find((a) => a.expiresAt != null);
		const ongoing = items.filter((a) => a.expiresAt == null);
		const top = alert ?? ongoing[0];

		const petEnabled = readSetting(settings, petSettings.enabled);
		const hudDurationMs = readSetting(settings, hudSettings.durationMs);
		const isLevel = top?.style === "level";
		const hudLayout = resolveHudLayout(petEnabled);

		// Sync Phase 6 pet reaction store whenever a volume/brightness level HUD fires.
		const lastHudSig = useRef("");
		const topSig = top && isLevel ? `${top.id}:${top.updatedAt}` : "";
		useEffect(() => {
			if (!top || !isLevel || !topSig || topSig === lastHudSig.current) return;
			lastHudSig.current = topSig;
			const { kind } = classifyLevelHud(top);
			triggerPetHudReaction(kind, hudDurationMs);
		}, [top, isLevel, topSig, hudDurationMs]);

		return {
			active: !!top,
			priority: top?.priority ?? 0,
			hidden: !top,
			accent: top?.color ?? undefined,
			icon: top ? (
				<Badge icon={top.icon} image={top.image} color={top.color ?? "var(--accent)"} size={22} glyphSize={11} />
			) : (
				<RefreshCwIcon size={14} />
			),
			compact: top && {
				background: isLevel ? <LevelHudBackground activity={top} /> : undefined,
				left: isLevel ? <LevelHudLeft activity={top} /> : <ActivityCompactLeft activity={top} />,
				right: isLevel ? <LevelHudRight activity={top} /> : <ActivityCompactRight activity={top} />,
				width: isLevel ? hudLayout.width : 340,
			},
			expanded: alert ? (
				<div className="flex h-full flex-col gap-1 overflow-y-auto [scrollbar-width:none]" data-scroll>
					<ActivityCard activity={alert} />
				</div>
			) : (
				<div className="flex h-full flex-col gap-1 overflow-y-auto [scrollbar-width:none]" data-scroll>
					{ongoing.map((a) => (
						<ActivityCard key={a.id} activity={a} compact />
					))}
					{!ongoing.length && <NothingYet />}
				</div>
			),
			expandedSize: alert
				? { width: 400, height: alert.progress != null ? 138 : alert.subtitle ? 118 : 96 }
				: { width: 560, height: 40 + Math.min(Math.max(ongoing.length, 1), MAX_ROWS) * ROW },
			// Alerts that ask for it (notifications, low battery, etc.) open the island.
			activityKey: alert?.expand ? `${alert.id}:${alert.updatedAt}` : undefined,
		};
	},
};

/** Pinned to the tab bar with nothing going on. */
function NothingYet() {
	const t = useT();
	return <Empty>{t("activities.empty")}</Empty>;
}
