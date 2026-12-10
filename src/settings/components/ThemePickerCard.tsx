import { CheckIcon, SearchIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Block, Card, Row } from "../../components/ui/card";
import { Input, Segmented } from "../../components/ui/form";
import { swatchBackground } from "../../core/appearance";
import { cn } from "../../core/cn";
import { useT } from "../../core/i18n";
import { appearanceSettings, readSetting, setSetting } from "../../core/settings";
import { DEFAULT_THEME_ID, NOTCH_THEMES, type NotchTheme, resolveTheme, type ThemeCategory } from "../../core/themes";
import { Toggle } from "./Toggle";

const CATEGORIES: ThemeCategory[] = ["all", "muted", "vibrant", "stealth"];

export function ThemePickerCard({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const activeId = readSetting(values, appearanceSettings.theme);
	const matchBorder = readSetting(values, appearanceSettings.matchThemeBorder);
	const activeTheme = resolveTheme(activeId);

	const [category, setCategory] = useState<ThemeCategory>("all");
	const [query, setQuery] = useState("");

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return NOTCH_THEMES.filter((item) => {
			if (category !== "all" && item.category !== category) return false;
			if (q && !item.name.toLowerCase().includes(q) && !item.id.includes(q)) return false;
			return true;
		});
	}, [category, query]);

	const pickTheme = (theme: NotchTheme) => {
		setSetting(appearanceSettings.theme, theme.id);
		if (matchBorder) {
			setSetting(appearanceSettings.border, "theme");
		}
	};

	return (
		<Card>
			<Block>
				<Row label={t("appearance.theme.label")} desc={t("appearance.theme.desc")}>
					<span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/6 px-2.5 py-0.5 text-[12px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--hairline)]">
						<span className="size-2 rounded-full" style={{ background: activeTheme.colors.accent }} />
						<span>{activeTheme.name}</span>
					</span>
				</Row>

				<div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
					<Segmented<ThemeCategory>
						aria-label={t("appearance.theme.filterLabel")}
						options={CATEGORIES.map((c) => ({
							value: c,
							label:
								c === "all"
									? t("appearance.theme.catAll", { count: NOTCH_THEMES.length })
									: t(`appearance.theme.cat.${c}`),
						}))}
						value={category}
						onChange={setCategory}
					/>
					<div className="relative min-w-38 flex-1 sm:max-w-52">
						<SearchIcon
							size={13}
							aria-hidden="true"
							className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-text-dim"
						/>
						<Input
							aria-label={t("appearance.theme.searchPlaceholder", { count: NOTCH_THEMES.length })}
							placeholder={t("appearance.theme.searchPlaceholder", { count: NOTCH_THEMES.length })}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							className="h-7.5 w-full pl-8 pr-7 text-[12.5px]"
						/>
						{query && (
							<button
								type="button"
								aria-label={t("common.dismiss")}
								onClick={() => setQuery("")}
								className="absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded text-text-dim hover:bg-white/10 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
							>
								<XIcon size={12} aria-hidden="true" />
							</button>
						)}
					</div>
				</div>

				{filtered.length > 0 ? (
					<div className="grid max-h-78 grid-cols-3 gap-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
						{filtered.map((theme) => (
							<ThemeCard
								key={theme.id}
								theme={theme}
								selected={theme.id === activeTheme.id}
								onSelect={() => pickTheme(theme)}
							/>
						))}
					</div>
				) : (
					<div className="flex items-center justify-between rounded-xl bg-white/3 px-3 py-3 text-[12.5px] text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)]">
						<span>{t("appearance.theme.empty")}</span>
						<button
							type="button"
							className="cursor-pointer rounded-md bg-white/8 px-2.5 py-1 text-[11.5px] font-semibold text-text hover:bg-white/14 focus-visible:outline-2 focus-visible:outline-accent"
							onClick={() => {
								setCategory("all");
								setQuery("");
							}}
						>
							{t("appearance.theme.showAll")}
						</button>
					</div>
				)}
			</Block>

			<Row as="label" label={t("appearance.theme.matchBorder")} desc={t("appearance.theme.matchBorderDesc")}>
				<Toggle
					checked={matchBorder}
					onChange={(v) => {
						setSetting(appearanceSettings.matchThemeBorder, v);
						if (v) setSetting(appearanceSettings.border, "theme");
						else if (readSetting(values, appearanceSettings.border) === "theme") {
							setSetting(appearanceSettings.border, activeTheme.id === DEFAULT_THEME_ID ? "rosepine" : "none");
						}
					}}
				/>
			</Row>
		</Card>
	);
}

function ThemeCard({ theme, selected, onSelect }: { theme: NotchTheme; selected: boolean; onSelect: () => void }) {
	const { colors: c, rim } = theme;
	return (
		<button
			type="button"
			aria-pressed={selected}
			onClick={onSelect}
			className={cn(
				"group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl text-left transition-[transform,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
				selected
					? "shadow-[0_6px_18px_-8px_rgba(0,0,0,0.75),inset_0_0_0_2px_var(--accent)]"
					: "shadow-[inset_0_0_0_1px_var(--hairline)] hover:shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.22)]",
			)}
			style={{ background: c.base }}
		>
			{/* Mini Notch Preview */}
			<div className="relative flex flex-col gap-1.5 px-2.5 pt-2 pb-2">
				<div
					className="flex items-center justify-between rounded-lg px-2 py-1.5"
					style={{ background: c.card, boxShadow: `inset 0 0 0 1px ${c.hairline}` }}
				>
					<div className="flex min-w-0 items-center gap-1.5">
						<span className="size-2 shrink-0 rounded-full" style={{ background: c.accent }} />
						<span className="h-1.5 w-8 rounded-full" style={{ background: c.text }} />
						<span className="h-1.5 w-5 rounded-full opacity-55" style={{ background: c.textDim }} />
					</div>
					<span className="h-1.5 w-4 rounded-full" style={{ background: c.overlay }} />
				</div>
				{/* Gradient rim bar preview */}
				<div className="h-0.5 w-full rounded-full opacity-90" style={{ background: swatchBackground(rim) }} />
			</div>

			{/* Footer with name + semantic palette dots */}
			<div
				className="flex items-center justify-between gap-1.5 px-2.5 py-1.5"
				style={{ background: c.card, borderTop: `1px solid ${c.hairline}` }}
			>
				<span className="min-w-0 truncate text-[11.5px] font-semibold" style={{ color: c.text }}>
					{theme.name}
				</span>
				<span className="flex shrink-0 items-center gap-1">
					<span className="size-2 rounded-full" style={{ background: c.accent }} />
					<span className="size-2 rounded-full" style={{ background: c.ok }} />
					<span className="size-2 rounded-full" style={{ background: c.rose }} />
					{selected && (
						<span
							className="ml-0.5 grid size-3.5 place-items-center rounded-full"
							style={{ background: c.accent, color: c.base }}
						>
							<CheckIcon size={9} strokeWidth={3} aria-hidden="true" />
						</span>
					)}
				</span>
			</div>
		</button>
	);
}
