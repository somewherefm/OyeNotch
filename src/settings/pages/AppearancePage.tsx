import { PencilIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { PetLivePreview, PetSprite, type PreviewMoodId } from "../../components/DesktopPet";
import { RimRing } from "../../components/island/Rim";
import { TextButton } from "../../components/ui/button";
import { Block, Card, Desc, Row } from "../../components/ui/card";
import { NumberField, Segmented, Textarea } from "../../components/ui/form";
import {
	BORDER_PRESETS,
	borderColors,
	glassLevel,
	islandSize,
	PALETTE,
	rimBackground,
	swatchBackground,
	THICKNESSES,
} from "../../core/appearance";
import { cn } from "../../core/cn";
import { useT } from "../../core/i18n";
import { resolveWallpaperRim, WALLPAPER_EXTRACTED_COLORS_KEY, WALLPAPER_SYNC_RIM_KEY } from "../../core/palette";
import { PET_POSES, PET_SKINS, petSettings } from "../../core/petSkins";
import {
	appearanceSettings,
	GLASS_LEVELS,
	ISLAND_HIDDEN_KEY,
	ISLAND_SIZES,
	type IslandSize,
	type IslandStyle,
	readSetting,
	setSetting,
} from "../../core/settings";
import { resolveTheme } from "../../core/themes";
import { useGlassSupported } from "../../core/useGlass";
import { GroupLabel, Lead, Title } from "../components/Heading";
import { ThemePickerCard } from "../components/ThemePickerCard";
import { Toggle, ToggleRow } from "../components/Toggle";

const STYLES: {
	id: IslandStyle;
	name: "appearance.style.dynamic" | "appearance.style.windows";
	desc: "appearance.style.dynamicDesc" | "appearance.style.windowsDesc";
}[] = [
	{ id: "dynamic", name: "appearance.style.dynamic", desc: "appearance.style.dynamicDesc" },
	{ id: "windows", name: "appearance.style.windows", desc: "appearance.style.windowsDesc" },
];

/** Look of the island: the visual style and, for Windows Island, its rim. */
export function AppearancePage({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const glassSupported = useGlassSupported();
	const style = readSetting(values, appearanceSettings.style);
	const theme = resolveTheme(readSetting(values, appearanceSettings.theme));
	const border = readSetting(values, appearanceSettings.border);
	const custom = readSetting(values, appearanceSettings.customColors);
	const thickness = readSetting(values, appearanceSettings.thickness);
	const syncWallpaperRim = values[WALLPAPER_SYNC_RIM_KEY] === true;
	const extractedRim = values[WALLPAPER_EXTRACTED_COLORS_KEY];
	const presetRim = borderColors(border, custom, theme);
	const rim = resolveWallpaperRim(syncWallpaperRim, extractedRim, presetRim);
	const wallpaperRimActive = syncWallpaperRim && rim !== presetRim;
	const windows = style === "windows";
	const hidden = values[ISLAND_HIDDEN_KEY] === true;

	return (
		<>
			<Title>{t("appearance.title")}</Title>
			<Lead>{t("appearance.lead")}</Lead>

			<GroupLabel>{t("settings.groups.shellSize")}</GroupLabel>
			<Card>
				<Block>
					<Row label={t("appearance.style.label")} desc={t("appearance.style.desc")} />
					<div className="grid grid-cols-2 gap-2.5">
						{STYLES.map((s) => (
							<button
								type="button"
								key={s.id}
								aria-pressed={style === s.id}
								className={cn(
									"flex flex-col gap-1 rounded-xl bg-white/3 px-2.5 pt-2.5 pb-3 text-left shadow-[inset_0_0_0_1px_var(--hairline)] transition-[box-shadow,background] duration-200 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
									style === s.id && "shadow-[inset_0_0_0_2px_var(--accent)]",
								)}
								onClick={() => setSetting(appearanceSettings.style, s.id)}
							>
								<StylePreview style={s.id} rim={rim} />
								<span className="mt-1.5 text-[13.5px] font-[650]">{t(s.name)}</span>
								<Desc>{t(s.desc)}</Desc>
							</button>
						))}
					</div>
				</Block>

				<Row label={t("appearance.size.label")} desc={t("appearance.size.desc")}>
					<Segmented<IslandSize>
						aria-label={t("appearance.size.label")}
						options={ISLAND_SIZES.map((s) => ({ value: s, label: t(`appearance.size.${s}`) }))}
						value={islandSize(readSetting(values, appearanceSettings.size))}
						onChange={(next) => setSetting(appearanceSettings.size, next)}
					/>
				</Row>
			</Card>

			<GroupLabel>{t("settings.groups.themeRim")}</GroupLabel>
			<ThemePickerCard values={values} />

			<Card>
				<Block>
					<Row label={t("appearance.border.label")} desc={t("appearance.border.desc")}>
						<span className="shrink-0 whitespace-nowrap text-[13px] text-text-dim">
							{wallpaperRimActive
								? t("wallpaper.syncRim.activeBadge")
								: border === "custom"
									? t("appearance.preset.custom")
									: t(BORDER_PRESETS.find((p) => p.id === border)?.name ?? "appearance.preset.none")}
						</span>
					</Row>
					<div className="flex flex-wrap gap-1.5">
						{BORDER_PRESETS.map((p) => (
							<Swatch
								key={p.id}
								fill={swatchBackground(p.id === "theme" ? theme.rim : p.colors)}
								outlined={p.id === "none"}
								title={t(p.name)}
								selected={!wallpaperRimActive && border === p.id}
								onPick={() => {
									if (syncWallpaperRim) setSetting(WALLPAPER_SYNC_RIM_KEY, false);
									setSetting(appearanceSettings.border, p.id);
								}}
							/>
						))}
						<Swatch
							fill={swatchBackground(custom)}
							title={t("appearance.preset.custom")}
							selected={!wallpaperRimActive && border === "custom"}
							onPick={() => {
								if (syncWallpaperRim) setSetting(WALLPAPER_SYNC_RIM_KEY, false);
								setSetting(appearanceSettings.border, "custom");
							}}
							edit
						/>
					</div>
					{wallpaperRimActive && (
						<div className="flex items-center justify-between gap-2 rounded-lg bg-white/4 px-2.5 py-1.5 text-[12px] text-text-dim">
							<div className="flex min-w-0 items-center gap-2">
								<span className="flex shrink-0 items-center gap-1">
									{rim.map((c) => (
										<span key={c} className="size-2.5 rounded-full ring-1 ring-white/20" style={{ background: c }} />
									))}
								</span>
								<span className="min-w-0 truncate">{t("wallpaper.syncRim.appearanceHint")}</span>
							</div>
							<TextButton
								className="shrink-0 whitespace-nowrap rounded-md bg-white/8 px-2 py-0.5 text-[11px] font-semibold text-text hover:bg-white/14"
								onClick={() => setSetting(WALLPAPER_SYNC_RIM_KEY, false)}
							>
								{t("wallpaper.syncRim.disable")}
							</TextButton>
						</div>
					)}
					{!wallpaperRimActive &&
						border === "custom" &&
						[0, 1].map((index) => (
							<div key={index} className="flex flex-col gap-1">
								<Desc>{t(index ? "appearance.custom.end" : "appearance.custom.start")}</Desc>
								<div className="flex flex-wrap gap-1.5">
									{PALETTE.map((color) => (
										<Swatch
											key={color}
											small
											fill={color}
											title={color}
											selected={custom[index]?.toLowerCase() === color.toLowerCase()}
											onPick={() => {
												const next = [custom[0] ?? PALETTE[7], custom[1] ?? PALETTE[4]];
												next[index] = color;
												setSetting(appearanceSettings.customColors, next);
											}}
										/>
									))}
								</div>
							</div>
						))}
				</Block>

				<Row label={t("appearance.thickness.label")} disabled={!rim.length}>
					<Segmented
						aria-label={t("appearance.thickness.label")}
						options={THICKNESSES.map((n) => ({ value: n, label: t(`appearance.thickness.${n}`) }))}
						value={thickness}
						disabled={!rim.length}
						onChange={(n) => setSetting(appearanceSettings.thickness, n)}
					/>
				</Row>
				<ToggleRow def={appearanceSettings.animate} value={readSetting(values, appearanceSettings.animate)} />
				<ToggleRow def={appearanceSettings.glow} value={readSetting(values, appearanceSettings.glow)} />
				{glassSupported && (
					<Row label={t("appearance.glass.label")} desc={t("appearance.glass.desc")}>
						<Segmented
							aria-label={t("appearance.glass.label")}
							options={GLASS_LEVELS.map((level) => ({ value: level, label: t(`appearance.glass.${level}`) }))}
							value={glassLevel(readSetting(values, appearanceSettings.glass))}
							onChange={(level) => setSetting(appearanceSettings.glass, level)}
						/>
					</Row>
				)}
				<ToggleRow def={appearanceSettings.idleClock} value={readSetting(values, appearanceSettings.idleClock)} />
				<Row
					label={t("appearance.tabsPosition.label")}
					desc={windows ? t("appearance.tabsPosition.desc") : t("appearance.windowsOnly")}
					disabled={!windows}
				>
					<Segmented
						aria-label={t("appearance.tabsPosition.label")}
						options={[
							{ value: "top", label: t("appearance.tabsPosition.top") },
							{ value: "bottom", label: t("appearance.tabsPosition.bottom") },
						]}
						value={readSetting(values, appearanceSettings.tabsPosition)}
						disabled={!windows}
						onChange={(value) => setSetting(appearanceSettings.tabsPosition, value)}
					/>
				</Row>
			</Card>

			<GroupLabel>{t("settings.groups.pet")}</GroupLabel>
			<PetCard values={values} />

			<GroupLabel>{t("settings.groups.visibility")}</GroupLabel>
			<Card>
				<Row as="label" label={t("appearance.hide.label")} desc={t("appearance.hide.desc")}>
					<Toggle checked={hidden} onChange={(v) => setSetting(ISLAND_HIDDEN_KEY, v)} />
				</Row>
			</Card>
		</>
	);
}

const PREVIEW_MOODS: {
	id: PreviewMoodId;
	label: `pet.pose.${"sit" | "groom" | "yawn" | "sleep" | "walk" | "typing" | "curious" | "shocked" | "angry" | "sad" | "happy"}`;
}[] = [
	{ id: "idle", label: "pet.pose.sit" },
	{ id: "groom", label: "pet.pose.groom" },
	{ id: "yawn", label: "pet.pose.yawn" },
	{ id: "sleep", label: "pet.pose.sleep" },
	{ id: "walk", label: "pet.pose.walk" },
	{ id: "typing", label: "pet.pose.typing" },
	{ id: "curious", label: "pet.pose.curious" },
	{ id: "shocked", label: "pet.pose.shocked" },
	{ id: "angry", label: "pet.pose.angry" },
	{ id: "sad", label: "pet.pose.sad" },
	{ id: "happy", label: "pet.pose.happy" },
];

/** Desktop Pet toggle, interactive animation preview on #000 notch bar, 25-coat picker, sleep & bubbles. */
function PetCard({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const enabled = readSetting(values, petSettings.enabled);
	const skin = readSetting(values, petSettings.skin);
	const sleepAfter = readSetting(values, petSettings.sleepAfterMinutes);
	const bubbles = readSetting(values, petSettings.bubbles);
	const customMessages = readSetting(values, petSettings.customMessages);
	const active = PET_SKINS.find((s) => s.id === skin) ?? PET_SKINS[0];
	const [previewMood, setPreviewMood] = useState<PreviewMoodId>("walk");
	const [sleepDraft, setSleepDraft] = useState(String(sleepAfter));
	useEffect(() => setSleepDraft(String(sleepAfter)), [sleepAfter]);
	const commitSleep = () => {
		const n = Math.round(Number(sleepDraft));
		if (Number.isFinite(n) && n >= 0 && n <= 120) setSetting(petSettings.sleepAfterMinutes, n);
		else setSleepDraft(String(sleepAfter));
	};

	return (
		<Card>
			<ToggleRow def={petSettings.enabled} value={enabled} />
			<Block>
				<Row label={t("pet.skin.label")} desc={active.description}>
					<span className="text-[13px] font-semibold text-accent">{active.name}</span>
				</Row>

				{/* Interactive live animation preview on pure #000 so you can test every mood & walk */}
				<div className={cn("flex flex-col gap-2", !enabled && "pointer-events-none opacity-40")}>
					<PetLivePreview skin={active.id} previewMood={previewMood} />
					<div className="flex flex-wrap gap-1">
						{PREVIEW_MOODS.map((m) => {
							const activeMood = previewMood === m.id;
							return (
								<button
									type="button"
									key={m.id}
									disabled={!enabled}
									aria-pressed={activeMood}
									className={cn(
										"cursor-pointer rounded-lg bg-white/4 px-2 py-1 text-[11px] font-semibold text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-[background,color,box-shadow] duration-150 hover:bg-white/8 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:cursor-default",
										activeMood && "bg-accent/15 text-accent shadow-[inset_0_0_0_1.5px_var(--accent)]",
									)}
									onClick={() => setPreviewMood(m.id)}
								>
									{t(m.label)}
								</button>
							);
						})}
					</div>
				</div>

				{/* 25 selectable coats: Rosé Pine default + 24 adapted oneko coats */}
				<div className={cn("grid grid-cols-5 gap-1.5 pt-1", !enabled && "pointer-events-none opacity-40")}>
					{PET_SKINS.map((s) => {
						const selected = s.id === active.id;
						return (
							<button
								type="button"
								key={s.id}
								disabled={!enabled}
								title={`${s.name} — ${s.description}`}
								aria-pressed={selected}
								className={cn(
									"flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl bg-white/3 px-1.5 py-2 text-center shadow-[inset_0_0_0_1px_var(--hairline)] transition-[background,box-shadow] duration-150 hover:bg-white/6 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:cursor-default",
									selected && "bg-accent/12 shadow-[inset_0_0_0_2px_var(--accent)] hover:bg-accent/14",
								)}
								onClick={() => setSetting(petSettings.skin, s.id)}
							>
								<span className="grid size-9 place-items-center rounded-lg bg-island">
									<PetSprite skin={s.id} frame={PET_POSES.sit[0]} size={28} />
								</span>
								<span className="w-full truncate text-[11px] font-semibold text-text-dim">{s.name}</span>
							</button>
						);
					})}
				</div>
			</Block>

			<Row as="label" label={t("pet.sleepAfter.label")} desc={t("pet.sleepAfter.desc")} disabled={!enabled}>
				<NumberField
					unit={t("pet.sleepAfter.unit")}
					min={0}
					max={120}
					step={1}
					value={sleepDraft}
					disabled={!enabled}
					onChange={(e) => setSleepDraft(e.target.value)}
					onBlur={commitSleep}
					onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
				/>
			</Row>

			<Row as="label" label={t("pet.bubbles.label")} desc={t("pet.bubbles.desc")} disabled={!enabled}>
				<Toggle checked={bubbles} disabled={!enabled} onChange={(v) => setSetting(petSettings.bubbles, v)} />
			</Row>

			{enabled && bubbles && (
				<Block>
					<Row label={t("pet.customMessages.label")} desc={t("pet.customMessages.desc")} />
					<Textarea
						rows={3}
						aria-label={t("pet.customMessages.label")}
						className="resize-y"
						value={customMessages}
						placeholder={t("pet.customMessages.placeholder")}
						onChange={(e) => setSetting(petSettings.customMessages, e.target.value)}
					/>
				</Block>
			)}
		</Card>
	);
}

/** A miniature of each look. */
function StylePreview({ style, rim }: { style: IslandStyle; rim: string[] }) {
	const background = rimBackground(rim);
	return (
		<div className="relative h-18.5 overflow-hidden rounded-lg bg-[radial-gradient(120%_120%_at_80%_100%,var(--overlay)_0%,var(--card)_60%,var(--base)_100%)]">
			<div
				className={cn(
					"absolute left-1/2 grid h-6.5 -translate-x-1/2 place-items-center bg-black",
					style === "dynamic"
						? "top-0 w-24 rounded-b-xl before:absolute before:top-0 before:right-full before:size-2 before:bg-[radial-gradient(circle_at_0_100%,transparent_70%,#000_71%)] after:absolute after:top-0 after:left-full after:size-2 after:bg-[radial-gradient(circle_at_100%_100%,transparent_70%,#000_71%)]"
						: "top-2 w-24 rounded-full",
				)}
			>
				<RimRing
					background={background}
					width={1.5}
					notch={style === "dynamic"}
					earFade={style === "dynamic" ? 5 : 0}
				/>
				<span className="text-[9.5px] font-[650] text-text">9:41</span>
			</div>
		</div>
	);
}

function Swatch({
	fill,
	title,
	selected,
	onPick,
	outlined,
	small,
	edit,
}: {
	fill: string;
	title: string;
	selected: boolean;
	onPick: () => void;
	outlined?: boolean;
	small?: boolean;
	edit?: boolean;
}) {
	return (
		<button
			type="button"
			className={cn(
				"grid size-8 cursor-pointer place-items-center rounded-full shadow-[inset_0_0_0_2px_transparent] transition-shadow duration-150 hover:shadow-[inset_0_0_0_2px_rgba(255,255,255,0.35)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
				small && "size-6",
				selected && "shadow-[inset_0_0_0_2px_var(--text)] hover:shadow-[inset_0_0_0_2px_var(--text)]",
			)}
			title={title}
			aria-label={title}
			aria-pressed={selected}
			onClick={onPick}
		>
			<span
				className={cn(
					"grid size-[calc(100%-8px)] place-items-center rounded-full text-[11px] text-text [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]",
					outlined && "shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)]",
				)}
				style={{ background: fill }}
			>
				{edit && <PencilIcon size={12} aria-hidden="true" />}
			</span>
		</button>
	);
}
