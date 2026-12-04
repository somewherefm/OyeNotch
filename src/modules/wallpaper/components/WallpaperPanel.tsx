import {
	CheckIcon,
	FolderOpenIcon,
	ImageIcon,
	LoaderCircleIcon,
	MonitorIcon,
	RefreshCwIcon,
	SparklesIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { extractPaletteFromDataUrl } from "../../../core/palette";
import { setSetting, useSetting } from "../../../core/settings";
import { wallpaperSettings } from "../settings";
import { getCachedThumb, requestThumb } from "../thumbs";
import { WALLPAPER_PROVIDER, type WallpaperItem, type WallpaperState } from "../types";

function normalizePath(p: string | null | undefined): string {
	return (p ?? "").replace(/^\\\\\?\\/, "").toLowerCase();
}

function folderLabel(folder: string): string {
	const cleaned = folder.replace(/[\\/]+$/, "");
	const parts = cleaned.split(/[\\/]/);
	return parts[parts.length - 1] || folder;
}

function stripExtension(name: string): string {
	const dot = name.lastIndexOf(".");
	return dot > 0 ? name.slice(0, dot) : name;
}

export function WallpaperPanel({ state }: { state?: WallpaperState }) {
	const t = useT();
	const syncRim = useSetting(wallpaperSettings.syncRim);
	const extractedColors = useSetting(wallpaperSettings.extractedColors);
	const savedTarget = useSetting(wallpaperSettings.targetMonitor);

	const [applyingPath, setApplyingPath] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [refreshing, setRefreshing] = useState(false);

	const monitors = state?.monitors ?? [];
	const items = state?.items ?? [];
	const folder = state?.folder ?? null;

	const targetMonitor = useMemo(() => {
		if (savedTarget === "all") return "all";
		if (monitors.some((m) => m.id === savedTarget)) return savedTarget;
		return "all";
	}, [savedTarget, monitors]);

	const activePaths = useMemo(() => {
		const set = new Set<string>();
		if (targetMonitor === "all") {
			for (const m of monitors) {
				if (m.currentWallpaper) set.add(normalizePath(m.currentWallpaper));
			}
		} else {
			const mon = monitors.find((m) => m.id === targetMonitor);
			if (mon?.currentWallpaper) set.add(normalizePath(mon.currentWallpaper));
		}
		return set;
	}, [monitors, targetMonitor]);

	const syncPaletteForItem = async (item: WallpaperItem) => {
		try {
			const dataUrl = getCachedThumb(item) ?? (await requestThumb(item));
			if (!dataUrl) return;
			const colors = await extractPaletteFromDataUrl(dataUrl);
			if (colors.length >= 2) {
				setSetting(wallpaperSettings.extractedColors, colors);
			}
		} catch {
			// Palette extraction is optional visual polish; never fail wallpaper apply.
		}
	};

	const handleApply = async (item: WallpaperItem) => {
		if (applyingPath) return;
		setActionError(null);
		setApplyingPath(item.path);
		try {
			await providerAction(WALLPAPER_PROVIDER, "apply", {
				path: item.path,
				monitor: targetMonitor,
			});
			await syncPaletteForItem(item);
		} catch (e) {
			setActionError(e instanceof Error ? e.message : String(e));
		} finally {
			setApplyingPath(null);
		}
	};

	const handleToggleSyncRim = async () => {
		const next = !syncRim;
		setSetting(wallpaperSettings.syncRim, next);
		if (next && extractedColors.length < 2 && items.length > 0) {
			const activeItem = items.find((i) => activePaths.has(normalizePath(i.path))) ?? items[0];
			if (activeItem) await syncPaletteForItem(activeItem);
		}
	};

	const handleRefresh = async () => {
		setRefreshing(true);
		setActionError(null);
		try {
			await providerAction(WALLPAPER_PROVIDER, "refresh");
		} finally {
			setRefreshing(false);
		}
	};

	if (!folder) {
		return (
			<div className="flex size-full flex-col items-center justify-center gap-3 px-4 py-3 text-center">
				<div className="grid size-10 place-items-center rounded-xl bg-accent/14 text-accent">
					<ImageIcon size={20} />
				</div>
				<div className="flex max-w-sm flex-col gap-1">
					<span className="text-[13.5px] font-semibold text-text">{t("wallpaper.empty.title")}</span>
					<span className="text-[11.5px] leading-relaxed text-text-dim">{t("wallpaper.empty.desc")}</span>
				</div>
				<button
					type="button"
					className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent/22 px-3.5 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/32"
					onClick={() => void providerAction(WALLPAPER_PROVIDER, "pick_folder")}
				>
					<FolderOpenIcon size={13} />
					<span>{t("wallpaper.chooseFolder")}</span>
				</button>
			</div>
		);
	}

	return (
		<div className="flex size-full min-h-0 flex-col gap-2">
			{/* Top toolbar: folder info, actions, and Rim Sync toggle */}
			<div className="flex shrink-0 items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-1.5">
					<button
						type="button"
						className="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg bg-white/6 px-2.5 py-1 text-[11.5px] font-semibold text-text transition-colors hover:bg-white/11"
						title={folder}
						onClick={() => void providerAction(WALLPAPER_PROVIDER, "open_folder")}
					>
						<FolderOpenIcon size={12} className="shrink-0 text-accent" />
						<span className="max-w-36 truncate">{folderLabel(folder)}</span>
						<span className="shrink-0 text-[10.5px] font-normal text-text-dim">{items.length}</span>
					</button>
					<button
						type="button"
						className="cursor-pointer rounded-lg bg-white/6 px-2 py-1 text-[11px] font-medium text-text-dim transition-colors hover:bg-white/12 hover:text-text"
						onClick={() => void providerAction(WALLPAPER_PROVIDER, "pick_folder")}
					>
						{t("wallpaper.change")}
					</button>
					<button
						type="button"
						className="grid size-6 cursor-pointer place-items-center rounded-lg bg-white/6 text-text-dim transition-colors hover:bg-white/12 hover:text-text"
						title={t("wallpaper.refresh")}
						aria-label={t("wallpaper.refresh")}
						onClick={() => void handleRefresh()}
					>
						<RefreshCwIcon size={12} className={cn(refreshing && "animate-spin")} />
					</button>
				</div>

				<button
					type="button"
					className={cn(
						"flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
						syncRim
							? "bg-accent/22 text-accent ring-1 ring-accent/45 hover:bg-accent/30"
							: "bg-white/6 text-text-dim hover:bg-white/12 hover:text-text",
					)}
					title={t("wallpaper.settings.syncRim.desc")}
					onClick={() => void handleToggleSyncRim()}
				>
					<SparklesIcon size={12} />
					<span>{t("wallpaper.syncRim.short")}</span>
					{syncRim && extractedColors.length >= 2 && (
						<span className="ml-0.5 flex items-center gap-0.5">
							{extractedColors.slice(0, 3).map((c) => (
								<span key={c} className="size-2 rounded-full ring-1 ring-black/40" style={{ background: c }} />
							))}
						</span>
					)}
				</button>
			</div>

			{/* Per-monitor selector (only shown when multiple displays are connected) */}
			{monitors.length > 1 && (
				<div className="flex shrink-0 items-center gap-1 overflow-x-auto pb-0.5">
					<MonitorIcon size={12} className="mr-0.5 shrink-0 text-text-dim" />
					<button
						type="button"
						className={cn(
							"shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
							targetMonitor === "all"
								? "bg-accent/22 text-accent"
								: "bg-white/5 text-text-dim hover:bg-white/10 hover:text-text",
						)}
						onClick={() => setSetting(wallpaperSettings.targetMonitor, "all")}
					>
						{t("wallpaper.allMonitors")}
					</button>
					{monitors.map((m) => (
						<button
							type="button"
							key={m.id}
							title={`${m.label} (${m.width}×${m.height})`}
							className={cn(
								"max-w-44 shrink-0 cursor-pointer truncate rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
								targetMonitor === m.id
									? "bg-accent/22 text-accent"
									: "bg-white/5 text-text-dim hover:bg-white/10 hover:text-text",
							)}
							onClick={() => setSetting(wallpaperSettings.targetMonitor, m.id)}
						>
							{m.label}
						</button>
					))}
				</div>
			)}

			{(state?.error || actionError) && (
				<div className="shrink-0 rounded-lg bg-err/14 px-2.5 py-1.5 text-[11.5px] text-err">
					{actionError ?? state?.error}
				</div>
			)}

			{/* Thumbnail grid inside `[data-scroll]` so wheel scrolls thumbnails instead of switching tabs */}
			{items.length === 0 ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center text-[12px] text-text-dim">
					<span>{t("wallpaper.noImages")}</span>
					<span className="text-[11px] text-text-faint">.jpg · .jpeg · .png · .webp · .bmp</span>
				</div>
			) : (
				<div data-scroll className="min-h-0 flex-1 overflow-y-auto pr-1">
					<div className="grid grid-cols-3 gap-2 pb-1">
						{items.map((item) => (
							<WallpaperTile
								key={item.path}
								item={item}
								active={activePaths.has(normalizePath(item.path))}
								applying={applyingPath === item.path}
								onSelect={() => void handleApply(item)}
							/>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

function WallpaperTile({
	item,
	active,
	applying,
	onSelect,
}: {
	item: WallpaperItem;
	active: boolean;
	applying: boolean;
	onSelect: () => void;
}) {
	const ref = useRef<HTMLButtonElement>(null);
	const [thumb, setThumb] = useState<string | null>(() => getCachedThumb(item) ?? null);
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		const cached = getCachedThumb(item);
		if (cached) {
			setThumb(cached);
			return;
		}
		setThumb(null);
	}, [item]);

	useEffect(() => {
		if (thumb || visible) return;
		const el = ref.current;
		if (!el) return;
		if (typeof IntersectionObserver === "undefined") {
			setVisible(true);
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					setVisible(true);
					observer.disconnect();
				}
			},
			{ rootMargin: "120px" },
		);
		observer.observe(el);
		return () => observer.disconnect();
	}, [thumb, visible]);

	useEffect(() => {
		if (!visible || thumb) return;
		let cancelled = false;
		void requestThumb(item).then((url) => {
			if (!cancelled && url) setThumb(url);
		});
		return () => {
			cancelled = true;
		};
	}, [visible, thumb, item]);

	return (
		<button
			ref={ref}
			type="button"
			title={item.name}
			onClick={onSelect}
			className={cn(
				"group relative aspect-video w-full cursor-pointer overflow-hidden rounded-lg bg-white/5 text-left transition-all duration-150",
				active ? "ring-2 ring-accent ring-offset-1 ring-offset-black/80" : "ring-1 ring-white/10 hover:ring-accent/65",
			)}
		>
			{thumb ? (
				<img
					src={thumb}
					alt={item.name}
					draggable={false}
					className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
				/>
			) : (
				<div className="grid size-full place-items-center bg-white/4 text-text-faint">
					<ImageIcon size={18} />
				</div>
			)}

			<div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pt-4 pb-1">
				<span className="block truncate text-[10.5px] font-medium text-white/90">{stripExtension(item.name)}</span>
			</div>

			{applying && (
				<span className="absolute inset-0 grid place-items-center bg-black/55 text-accent">
					<LoaderCircleIcon size={18} className="animate-spin" />
				</span>
			)}

			{active && !applying && (
				<span className="absolute top-1.5 right-1.5 grid size-4.5 place-items-center rounded-full bg-accent text-black shadow-sm">
					<CheckIcon size={11} strokeWidth={3} />
				</span>
			)}
		</button>
	);
}
