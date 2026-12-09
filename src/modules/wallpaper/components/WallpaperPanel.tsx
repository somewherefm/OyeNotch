import {
	CheckIcon,
	ChevronDownIcon,
	ChevronUpIcon,
	FolderOpenIcon,
	ImageIcon,
	LoaderCircleIcon,
	MonitorIcon,
	RefreshCwIcon,
	SparklesIcon,
	XIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { command, providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { extractPaletteFromDataUrl } from "../../../core/palette";
import { setSetting, useSetting } from "../../../core/settings";
import { cardPose, signedOffset, stepIndex, VISIBLE_RADIUS } from "../carouselModel";
import { wallpaperSettings } from "../settings";
import { getCachedThumb, requestThumb } from "../thumbs";
import { WALLPAPER_PROVIDER, type WallpaperItem, type WallpaperState } from "../types";

const WAVE_SPRING = { type: "spring" as const, stiffness: 360, damping: 30, mass: 0.78 };
const REDUCED_TRANSITION = { duration: 0.08 };
const WHEEL_COOLDOWN_MS = 95;
const WHEEL_THRESHOLD_PX = 16;

function normalizePath(p: string | null | undefined): string {
	return (p ?? "").replace(/^\\\\\?\\/, "").toLowerCase();
}

function folderLabel(folder: string): string {
	const cleaned = folder.replace(/[\\/]+$/, "");
	const parts = cleaned.split(/[\\/]/);
	return parts[parts.length - 1] || folder;
}

export function WallpaperPanel({ state }: { state?: WallpaperState }) {
	const t = useT();
	const syncRim = useSetting(wallpaperSettings.syncRim);
	const extractedColors = useSetting(wallpaperSettings.extractedColors);
	const savedTarget = useSetting(wallpaperSettings.targetMonitor);

	const [applyingPath, setApplyingPath] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [dismissedStateError, setDismissedStateError] = useState<string | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [focusedIndex, setFocusedIndex] = useState(0);

	const wheelAccumRef = useRef(0);
	const lastWheelAtRef = useRef(0);
	const initializedFolderRef = useRef<string | null>(null);
	const focusedRef = useRef(false);

	const monitors = state?.monitors ?? [];
	const items = state?.items ?? [];
	const folder = state?.folder ?? null;

	const focusStage = useCallback(() => {
		if (!focusedRef.current) {
			focusedRef.current = true;
			command("focus_island");
		}
	}, []);

	useEffect(
		() => () => {
			if (focusedRef.current) {
				focusedRef.current = false;
				command("restore_focus");
			}
		},
		[],
	);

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

	// Center the currently active wallpaper when opening a folder, and clamp if item count shrinks.
	useEffect(() => {
		if (!folder || items.length === 0) {
			initializedFolderRef.current = null;
			setFocusedIndex(0);
			return;
		}
		if (initializedFolderRef.current !== folder) {
			initializedFolderRef.current = folder;
			const activeIdx = items.findIndex((i) => activePaths.has(normalizePath(i.path)));
			setFocusedIndex(Math.max(activeIdx, 0));
			return;
		}
		setFocusedIndex((prev) => Math.max(0, Math.min(items.length - 1, prev)));
	}, [folder, items, activePaths]);

	const step = useCallback(
		(delta: number) => {
			if (items.length <= 1) return;
			setFocusedIndex((prev) => stepIndex(prev, delta, items.length));
		},
		[items.length],
	);

	const syncPaletteForItem = useCallback(async (item: WallpaperItem) => {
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
	}, []);

	const handleApply = useCallback(
		async (item: WallpaperItem) => {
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
		},
		[applyingPath, targetMonitor, syncPaletteForItem],
	);

	// Keyboard scrubbing: Up/Down (or Left/Right), Enter/Space to apply, 1-9 to jump.
	useEffect(() => {
		if (!folder || items.length === 0) return;
		const onKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement | null;
			const tag = target?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

			if (e.key === "ArrowDown" || e.key === "ArrowRight") {
				e.preventDefault();
				step(1);
			} else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
				e.preventDefault();
				step(-1);
			} else if (e.key === "Enter" || e.key === " ") {
				const button = target?.closest("button");
				if (button && !button.hasAttribute("data-carousel-card")) return;
				const current = items[focusedIndex];
				if (current) {
					e.preventDefault();
					void handleApply(current);
				}
			} else if (e.key >= "1" && e.key <= "9") {
				const idx = Number(e.key) - 1;
				if (idx < items.length) {
					e.preventDefault();
					setFocusedIndex(idx);
				}
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [folder, items, focusedIndex, step, handleApply]);

	const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
		if (items.length <= 1) return;
		e.stopPropagation();
		const now = performance.now();
		if (now - lastWheelAtRef.current < WHEEL_COOLDOWN_MS) return;

		const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
		wheelAccumRef.current += dominant;
		if (Math.abs(wheelAccumRef.current) < WHEEL_THRESHOLD_PX) return;

		const dir = wheelAccumRef.current > 0 ? 1 : -1;
		wheelAccumRef.current = 0;
		lastWheelAtRef.current = now;
		step(dir);
	};

	const handleToggleSyncRim = async () => {
		const next = !syncRim;
		setSetting(wallpaperSettings.syncRim, next);
		if (next && extractedColors.length < 2 && items.length > 0) {
			const activeItem = items.find((i) => activePaths.has(normalizePath(i.path))) ?? items[focusedIndex] ?? items[0];
			if (activeItem) await syncPaletteForItem(activeItem);
		}
	};

	const handleRefresh = async () => {
		setRefreshing(true);
		setActionError(null);
		setDismissedStateError(null);
		try {
			await providerAction(WALLPAPER_PROVIDER, "refresh");
		} finally {
			setRefreshing(false);
		}
	};

	// Preload nearby thumbnails around the focused wallpaper for zero-flicker scrubbing.
	const visibleEntries = useMemo(() => {
		const out: { item: WallpaperItem; index: number; offset: number }[] = [];
		for (let i = 0; i < items.length; i++) {
			const offset = signedOffset(i, focusedIndex, items.length);
			if (Math.abs(offset) <= VISIBLE_RADIUS + 1) {
				out.push({ item: items[i], index: i, offset });
			}
		}
		return out;
	}, [items, focusedIndex]);

	useEffect(() => {
		for (const entry of visibleEntries) {
			if (!getCachedThumb(entry.item)) {
				void requestThumb(entry.item);
			}
		}
	}, [visibleEntries]);

	if (!folder) {
		return (
			<div
				className="flex size-full flex-col items-center justify-center gap-3 px-4 py-3 text-center"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="grid size-10 place-items-center rounded-xl bg-accent/14 text-accent">
					<ImageIcon size={20} />
				</div>
				<div className="flex max-w-sm flex-col gap-1">
					<span className="text-[13.5px] font-semibold text-text">{t("wallpaper.empty.title")}</span>
					<span className="text-[11.5px] leading-relaxed text-text-dim">{t("wallpaper.empty.desc")}</span>
				</div>
				<button
					type="button"
					className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent/22 px-3.5 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/32 focus-visible:outline-2 focus-visible:outline-accent"
					onClick={() => void providerAction(WALLPAPER_PROVIDER, "pick_folder")}
				>
					<FolderOpenIcon size={13} />
					<span>{t("wallpaper.chooseFolder")}</span>
				</button>
			</div>
		);
	}

	const focusedItem = items[focusedIndex];
	const focusedIsActive = focusedItem ? activePaths.has(normalizePath(focusedItem.path)) : false;
	const visibleStateError = state?.error && state.error !== dismissedStateError ? state.error : null;
	const visibleError = actionError ?? visibleStateError;

	const dismissError = () => {
		if (actionError) setActionError(null);
		else if (state?.error) setDismissedStateError(state.error);
	};

	return (
		<div className="flex size-full min-h-0 flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
			{/* Top toolbar: folder info, actions, and Rim Sync toggle */}
			<div className="flex shrink-0 items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-1.5">
					<button
						type="button"
						className="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg bg-card/75 px-2.5 py-1 text-[11.5px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-accent"
						title={folder}
						onClick={() => void providerAction(WALLPAPER_PROVIDER, "open_folder")}
					>
						<FolderOpenIcon size={12} className="shrink-0 text-accent" />
						<span className="max-w-32 truncate">{folderLabel(folder)}</span>
						<span className="shrink-0 text-[10.5px] font-normal text-text-dim tabular-nums">{items.length}</span>
					</button>
					<button
						type="button"
						className="cursor-pointer rounded-lg bg-card/75 px-2 py-1 text-[11px] font-medium text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
						onClick={() => void providerAction(WALLPAPER_PROVIDER, "pick_folder")}
					>
						{t("wallpaper.change")}
					</button>
					<button
						type="button"
						className="grid size-6 cursor-pointer place-items-center rounded-lg bg-card/75 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
						title={t("wallpaper.refresh")}
						aria-label={t("wallpaper.refresh")}
						onClick={() => void handleRefresh()}
					>
						<RefreshCwIcon size={12} className={cn(refreshing && "animate-spin motion-reduce:animate-none")} />
					</button>
				</div>

				<button
					type="button"
					aria-pressed={syncRim}
					className={cn(
						"flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent",
						syncRim
							? "bg-accent/22 text-accent ring-1 ring-accent/45 hover:bg-accent/30"
							: "bg-card/75 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] hover:bg-card hover:text-text",
					)}
					title={t("wallpaper.settings.syncRim.desc")}
					onClick={() => void handleToggleSyncRim()}
				>
					<SparklesIcon size={12} />
					<span>{t("wallpaper.syncRim.short")}</span>
					{syncRim && extractedColors.length >= 2 && (
						<span className="ml-0.5 flex items-center gap-0.5">
							{extractedColors.slice(0, 3).map((c) => (
								<span key={c} className="size-2 rounded-full ring-1 ring-base/40" style={{ background: c }} />
							))}
						</span>
					)}
				</button>
			</div>

			{/* Per-monitor selector (only shown when multiple displays are connected) */}
			{monitors.length > 1 && (
				<div className="flex shrink-0 items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]">
					<MonitorIcon size={12} className="mr-0.5 shrink-0 text-text-dim" />
					<button
						type="button"
						aria-pressed={targetMonitor === "all"}
						className={cn(
							"shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
							targetMonitor === "all"
								? "bg-accent/22 text-accent"
								: "bg-card/75 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] hover:bg-card hover:text-text",
						)}
						onClick={() => setSetting(wallpaperSettings.targetMonitor, "all")}
					>
						{t("wallpaper.allMonitors")}
					</button>
					{monitors.map((m) => (
						<button
							type="button"
							key={m.id}
							aria-pressed={targetMonitor === m.id}
							title={`${m.label} (${m.width}×${m.height})`}
							className={cn(
								"max-w-44 shrink-0 cursor-pointer truncate rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
								targetMonitor === m.id
									? "bg-accent/22 text-accent"
									: "bg-card/75 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] hover:bg-card hover:text-text",
							)}
							onClick={() => setSetting(wallpaperSettings.targetMonitor, m.id)}
						>
							{m.label}
						</button>
					))}
				</div>
			)}

			{/* Vertical wave carousel inside `[data-scroll]` so wheel scrubs wallpapers instead of switching tabs */}
			{items.length === 0 ? (
				<div className="relative flex flex-1 flex-col items-center justify-center gap-1.5 text-center text-[12px] text-text-dim">
					{visibleError && (
						<div className="absolute inset-x-2 top-1.5 z-50 flex items-center justify-between gap-2 rounded-lg bg-base/90 px-2.5 py-1.5 text-[11.5px] font-medium text-danger shadow-[inset_0_0_0_1px_var(--color-danger)] backdrop-blur-sm">
							<span className="min-w-0 truncate" title={visibleError}>
								{visibleError}
							</span>
							<button
								type="button"
								aria-label={t("common.dismiss")}
								title={t("common.dismiss")}
								className="grid size-5 flex-none cursor-pointer place-items-center rounded-full text-danger hover:bg-danger/20 focus-visible:outline-2 focus-visible:outline-accent"
								onClick={dismissError}
							>
								<XIcon size={11} />
							</button>
						</div>
					)}
					<span>{t("wallpaper.noImages")}</span>
					<span className="text-[11px] text-text-dim">.jpg · .jpeg · .png · .webp · .bmp</span>
				</div>
			) : (
				<div
					data-scroll
					onWheel={handleWheel}
					onMouseDown={focusStage}
					onFocus={focusStage}
					className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden select-none"
					style={{ perspective: "920px" }}
				>
					{visibleError && (
						<div className="absolute inset-x-2 top-1.5 z-50 flex items-center justify-between gap-2 rounded-lg bg-base/90 px-2.5 py-1.5 text-[11.5px] font-medium text-danger shadow-[inset_0_0_0_1px_var(--color-danger)] backdrop-blur-sm">
							<span className="min-w-0 truncate" title={visibleError}>
								{visibleError}
							</span>
							<button
								type="button"
								aria-label={t("common.dismiss")}
								title={t("common.dismiss")}
								className="grid size-5 flex-none cursor-pointer place-items-center rounded-full text-danger hover:bg-danger/20 focus-visible:outline-2 focus-visible:outline-accent"
								onClick={dismissError}
							>
								<XIcon size={11} />
							</button>
						</div>
					)}

					{/* Centered 3D vertical wave stack */}
					<div className="relative flex size-full items-center justify-center">
						{visibleEntries.map(({ item, index, offset }) => (
							<CarouselCard
								key={item.path}
								item={item}
								offset={offset}
								active={activePaths.has(normalizePath(item.path))}
								applying={applyingPath === item.path}
								onClick={() => {
									if (offset === 0) void handleApply(item);
									else setFocusedIndex(index);
								}}
								onDoubleClick={() => {
									if (offset === 0) return;
									setFocusedIndex(index);
									void handleApply(item);
								}}
							/>
						))}
					</div>

					{/* Subtle right-side vertical navigation rail */}
					{items.length > 1 && (
						<div className="absolute right-1.5 z-40 flex flex-col items-center gap-1.5">
							<button
								type="button"
								aria-label={t("common.wallpaperPrev")}
								title={t("common.wallpaperPrev")}
								className="grid size-6 cursor-pointer place-items-center rounded-full bg-card/75 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
								onClick={() => step(-1)}
							>
								<ChevronUpIcon size={13} />
							</button>
							<span className="font-mono text-[10.5px] text-text-dim tabular-nums">
								{focusedIndex + 1}/{items.length}
							</span>
							<button
								type="button"
								aria-label={t("common.wallpaperNext")}
								title={t("common.wallpaperNext")}
								className="grid size-6 cursor-pointer place-items-center rounded-full bg-card/75 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
								onClick={() => step(1)}
							>
								<ChevronDownIcon size={13} />
							</button>
						</div>
					)}

					{/* Subtle bottom interaction cue */}
					<div className="pointer-events-none absolute inset-x-0 bottom-0.5 z-40 flex items-center justify-center">
						<span className="rounded-full bg-base/80 px-2.5 py-0.5 text-[10.5px] font-medium text-text backdrop-blur-sm">
							{focusedIsActive ? t("wallpaper.carousel.applied") : t("wallpaper.carousel.hint")}
						</span>
					</div>
				</div>
			)}
		</div>
	);
}

function CarouselCard({
	item,
	offset,
	active,
	applying,
	onClick,
	onDoubleClick,
}: {
	item: WallpaperItem;
	offset: number;
	active: boolean;
	applying: boolean;
	onClick: () => void;
	onDoubleClick: () => void;
}) {
	const reducedMotion = useReducedMotion();
	const [thumb, setThumb] = useState<string | null>(() => getCachedThumb(item) ?? null);
	const pose = cardPose(offset);
	const isCenter = offset === 0;

	useEffect(() => {
		const cached = getCachedThumb(item);
		if (cached) {
			setThumb(cached);
			return;
		}
		let cancelled = false;
		void requestThumb(item).then((url) => {
			if (!cancelled && url) setThumb(url);
		});
		return () => {
			cancelled = true;
		};
	}, [item]);

	return (
		<motion.button
			type="button"
			data-carousel-card
			aria-label={item.name}
			onClick={onClick}
			onDoubleClick={onDoubleClick}
			initial={false}
			animate={{
				y: pose.y,
				scale: pose.scale,
				rotateX: reducedMotion ? 0 : pose.rotateX,
				opacity: pose.opacity,
			}}
			transition={reducedMotion ? REDUCED_TRANSITION : WAVE_SPRING}
			style={{
				zIndex: pose.zIndex,
				transformStyle: "preserve-3d",
				pointerEvents: pose.visible ? "auto" : "none",
			}}
			className={cn(
				"group absolute aspect-video w-[304px] cursor-pointer overflow-hidden rounded-xl bg-white/6 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.85)] transition-shadow duration-150 focus-visible:outline-2 focus-visible:outline-accent",
				active && isCenter
					? "ring-2 ring-accent ring-offset-2 ring-offset-base"
					: active
						? "ring-2 ring-accent/75"
						: isCenter
							? "ring-1 ring-white/28 hover:ring-accent/80"
							: "ring-1 ring-white/10 hover:ring-white/25",
			)}
		>
			{thumb ? (
				<img
					src={thumb}
					alt={item.name}
					draggable={false}
					className={cn(
						"size-full object-cover transition-transform duration-200 motion-reduce:transition-none",
						isCenter && "group-hover:scale-[1.03] motion-reduce:group-hover:scale-100",
					)}
				/>
			) : (
				<div className="grid size-full place-items-center bg-white/4 text-text-dim">
					<ImageIcon size={22} />
				</div>
			)}

			{applying && (
				<span className="absolute inset-0 grid place-items-center bg-base/65 text-accent">
					<LoaderCircleIcon size={22} className="animate-spin motion-reduce:animate-none" />
				</span>
			)}

			{active && !applying && (
				<span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-accent text-base shadow-md">
					<CheckIcon size={12} strokeWidth={3} />
				</span>
			)}
		</motion.button>
	);
}
