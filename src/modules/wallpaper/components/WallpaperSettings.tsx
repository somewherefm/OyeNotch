import { FolderOpenIcon } from "lucide-react";
import { Block, Desc, Row } from "../../../components/ui/card";
import { providerAction, useProvider } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../core/settings";
import { ToggleRow } from "../../../settings/components/Toggle";
import { wallpaperSettings } from "../settings";
import { WALLPAPER_PROVIDER, type WallpaperState } from "../types";

export function WallpaperSettings() {
	const t = useT();
	const values = useSettings();
	const state = useProvider<WallpaperState>(WALLPAPER_PROVIDER);

	const folder = readSetting(values, wallpaperSettings.folder);
	const syncRim = readSetting(values, wallpaperSettings.syncRim);
	const extracted = readSetting(values, wallpaperSettings.extractedColors);
	const targetMonitor = readSetting(values, wallpaperSettings.targetMonitor);
	const monitors = state?.monitors ?? [];

	return (
		<>
			<Block>
				<Row label={t(wallpaperSettings.folder.label)} desc={t(wallpaperSettings.folder.description)}>
					<button
						type="button"
						className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/8 px-2.5 py-1.5 text-[12px] font-semibold text-text transition-colors hover:bg-white/14"
						onClick={() => void providerAction(WALLPAPER_PROVIDER, "pick_folder")}
					>
						<FolderOpenIcon size={13} />
						<span>{t("devCockpit.settings.browse")}</span>
					</button>
				</Row>
				<div className="truncate rounded-lg bg-white/4 px-3 py-1.5 font-mono text-[11.5px] text-text-dim">
					{folder || t("wallpaper.settings.noFolder")}
				</div>
			</Block>

			{monitors.length > 1 && (
				<Row
					as="label"
					label={t(wallpaperSettings.targetMonitor.label)}
					desc={t(wallpaperSettings.targetMonitor.description)}
				>
					<select
						className="cursor-pointer rounded-lg border border-white/10 bg-white/6 px-2.5 py-1.5 text-[12.5px] text-text outline-none focus:border-accent"
						value={monitors.some((m) => m.id === targetMonitor) ? targetMonitor : "all"}
						onChange={(e) => setSetting(wallpaperSettings.targetMonitor, e.target.value)}
					>
						<option value="all" className="bg-[#1f1d2e] text-text">
							{t("wallpaper.allMonitors")}
						</option>
						{monitors.map((m) => (
							<option key={m.id} value={m.id} className="bg-[#1f1d2e] text-text">
								{m.label} ({m.width}×{m.height})
							</option>
						))}
					</select>
				</Row>
			)}

			<ToggleRow def={wallpaperSettings.syncRim} value={syncRim} />

			{extracted.length >= 2 && (
				<Block>
					<div className="flex items-center justify-between gap-2">
						<Desc>{t("wallpaper.settings.extractedColors.label")}</Desc>
						<div className="flex items-center gap-1.5">
							{extracted.slice(0, 3).map((hex) => (
								<span
									key={hex}
									title={hex}
									className="flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10.5px] text-text-dim"
								>
									<span className="size-2.5 rounded-full ring-1 ring-white/20" style={{ background: hex }} />
									{hex}
								</span>
							))}
						</div>
					</div>
				</Block>
			)}
		</>
	);
}
