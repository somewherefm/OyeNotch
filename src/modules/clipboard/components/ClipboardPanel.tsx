import {
	BracesIcon,
	ClipboardIcon,
	Code2Icon,
	CopyIcon,
	ExternalLinkIcon,
	FolderIcon,
	Link2Icon,
	MailIcon,
	PinIcon,
	PipetteIcon,
	SearchIcon,
	TextIcon,
	XIcon,
} from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { TextButton } from "../../../components/ui/button";
import { command, isTauri, providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { type Translate, useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { formatAgo, useNow } from "../../ai-agents/common/format";
import { addToShelf } from "../../shelf/actions";
import {
	type ClipFilter,
	detectSmartClip,
	filterClips,
	hexToRgbString,
	prettyFormatJson,
	type SmartClip,
} from "../smart";
import { CLIPBOARD_PROVIDER, CLIPBOARD_YELLOW, type ClipboardState, type ClipItem, clipAction } from "../types";

const DRAG_THRESHOLD = 5;
/** How long "Copied!" / "Kept" stays on a row. */
const FEEDBACK_MS = 1400;

interface EyeDropperCtor {
	new (): { open: () => Promise<{ sRGBHex: string }> };
}

function getEyeDropper(): EyeDropperCtor | null {
	return (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper ?? null;
}

async function copyTextToClipboard(text: string): Promise<void> {
	if (isTauri) {
		await providerAction(CLIPBOARD_PROVIDER, "writeText", text);
		return;
	}
	await navigator.clipboard.writeText(text);
}

/** What the item is, on one line ("Picture 1920×1080", "3 files", the text). */
export function clipTitle(t: Translate, item: ClipItem): string {
	if (item.kind === "image") {
		return item.screenshot
			? t("clipboard.screenshot")
			: t("clipboard.picture", { w: item.width ?? 0, h: item.height ?? 0 });
	}
	if (item.kind === "files")
		return item.names.length === 1 ? item.names[0] : t("clipboard.files", { n: item.names.length });
	return item.preview ?? "";
}

/**
 * Smart Clipboard: session-only pinned history, content detection (colors, URLs,
 * JSON, paths, code), live search/filtering, and a screen color eyedropper that
 * copies `rgb(R, G, B)` directly to your clipboard.
 */
export function ClipboardPanel({ state, hero }: { state: ClipboardState | undefined; hero: boolean }) {
	const t = useT();
	const island = useIsland();
	const items = state?.items ?? [];
	const [filter, setFilter] = useState<ClipFilter>("all");
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [pickedColor, setPickedColor] = useState<{ rgb: string; hex: string } | null>(null);
	const [picking, setPicking] = useState(false);
	const searchRef = useRef<HTMLInputElement>(null);
	const searchFocusedRef = useRef(false);
	const pickTimerRef = useRef<number | undefined>(undefined);

	const filtered = useMemo(() => filterClips(items, filter, query), [items, filter, query]);
	const [first, ...rest] = filtered;
	const showHero = hero && filter === "all" && !query.trim() && first?.kind === "image";

	const hasPinned = useMemo(() => items.some((i) => i.pinned), [items]);
	const hasColors = useMemo(() => items.some((i) => detectSmartClip(i).type === "color"), [items]);
	const hasUrls = useMemo(() => items.some((i) => detectSmartClip(i).type === "url"), [items]);
	const hasImages = useMemo(() => items.some((i) => i.kind === "image"), [items]);

	const openSearch = () => {
		setSearching(true);
		searchFocusedRef.current = true;
		island.keepOpen(true, "clipboard-search");
		command("focus_island");
		window.setTimeout(() => searchRef.current?.focus(), 25);
	};

	const closeSearch = () => {
		searchRef.current?.blur();
		setQuery("");
		setSearching(false);
		searchFocusedRef.current = false;
		island.keepOpen(false, "clipboard-search");
		command("restore_focus");
	};

	useEffect(() => {
		return () => {
			window.clearTimeout(pickTimerRef.current);
			island.keepOpen(false, "clipboard-search");
			island.keepOpen(false, "clipboard-dropper");
			if (searchFocusedRef.current) {
				searchFocusedRef.current = false;
				command("restore_focus");
			}
		};
	}, [island]);

	const runEyeDropper = async () => {
		if (picking) return;
		setPicking(true);
		island.keepOpen(true, "clipboard-dropper");
		try {
			let picked: { rgb: string; hex: string } | null = null;
			if (isTauri) {
				picked = await providerAction<{ rgb: string; hex: string } | null>(CLIPBOARD_PROVIDER, "pickColor");
			} else {
				const EyeDropperApi = getEyeDropper();
				if (EyeDropperApi) {
					const result = await new EyeDropperApi().open();
					const hex = result.sRGBHex.toLowerCase();
					const rgb = hexToRgbString(hex);
					if (rgb) {
						await copyTextToClipboard(rgb);
						picked = { rgb, hex };
					}
				}
			}
			if (picked) {
				setPickedColor(picked);
				window.clearTimeout(pickTimerRef.current);
				pickTimerRef.current = window.setTimeout(() => setPickedColor(null), 2600);
			}
		} catch {
			// User cancelled or eyedropper unavailable.
		} finally {
			setPicking(false);
			island.keepOpen(false, "clipboard-dropper");
		}
	};

	const filterPills: { id: ClipFilter; label: string; show: boolean }[] = [
		{ id: "all", label: t("clipboard.filter.all"), show: true },
		{ id: "pinned", label: t("clipboard.filter.pinned"), show: hasPinned || filter === "pinned" },
		{ id: "url", label: t("clipboard.filter.links"), show: hasUrls || filter === "url" },
		{ id: "color", label: t("clipboard.filter.colors"), show: hasColors || filter === "color" },
		{ id: "image", label: t("clipboard.filter.images"), show: hasImages || filter === "image" },
	];

	return (
		<div className="flex h-full flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
			{/* Top toolbar: eyedropper + search/filters + clear */}
			<div className="flex items-center justify-between gap-2" data-no-drag>
				<div className="flex min-w-0 flex-1 items-center gap-1.5">
					{(isTauri || getEyeDropper()) && (
						<button
							type="button"
							onClick={() => void runEyeDropper()}
							disabled={picking}
							title={t("clipboard.dropper.tooltip")}
							aria-label={t("clipboard.dropper.tooltip")}
							className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-accent/16 px-2 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/26 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
						>
							<PipetteIcon size={12} />
							<span>{t("clipboard.dropper.label")}</span>
						</button>
					)}

					{searching ? (
						<div className="relative flex min-w-0 flex-1 items-center">
							<SearchIcon size={11} className="pointer-events-none absolute left-2 text-text-dim" />
							<input
								ref={searchRef}
								type="text"
								value={query}
								onMouseDown={openSearch}
								onFocus={() => {
									searchFocusedRef.current = true;
								}}
								onChange={(e) => setQuery(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Escape") {
										e.preventDefault();
										closeSearch();
									}
								}}
								placeholder={t("clipboard.search.placeholder")}
								className="h-6 w-full rounded-lg bg-card/80 pr-6 pl-6 text-[11.5px] text-text shadow-[inset_0_0_0_1px_var(--hairline)] outline-none select-text placeholder:text-text-dim focus:shadow-[inset_0_0_0_1px_var(--accent)]"
							/>
							<button
								type="button"
								onClick={closeSearch}
								title={t("common.clipboardCloseSearch")}
								aria-label={t("common.clipboardCloseSearch")}
								className="absolute right-1.5 cursor-pointer rounded text-text-dim hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
							>
								<XIcon size={11} />
							</button>
						</div>
					) : (
						<div className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
							{items.length > 0 && (
								<button
									type="button"
									onClick={openSearch}
									title={t("clipboard.search.placeholder")}
									aria-label={t("clipboard.search.placeholder")}
									className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-lg bg-card/80 text-text-dim shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
								>
									<SearchIcon size={11} />
								</button>
							)}
							{items.length > 0 &&
								filterPills
									.filter((p) => p.show)
									.map((p) => (
										<button
											key={p.id}
											type="button"
											onClick={() => setFilter(p.id)}
											aria-pressed={filter === p.id}
											className={cn(
												"h-6 shrink-0 cursor-pointer rounded-lg px-2 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent",
												filter === p.id ? "bg-white/14 text-text" : "text-text-dim hover:bg-white/8 hover:text-text",
											)}
										>
											{p.label}
										</button>
									))}
						</div>
					)}
				</div>

				{items.length > 0 && (
					<TextButton onClick={() => providerAction(CLIPBOARD_PROVIDER, "clear")}>{t("clipboard.clear")}</TextButton>
				)}
			</div>

			{/* Eyedropper live swatch confirmation banner */}
			{pickedColor && (
				<div className="flex items-center gap-2 rounded-lg bg-card/80 px-2.5 py-1 text-[11.5px] shadow-[inset_0_0_0_1px_var(--hairline)]">
					<span
						className="size-3.5 shrink-0 rounded-sm border border-white/25"
						style={{ backgroundColor: pickedColor.hex }}
					/>
					<span className="truncate font-semibold text-ok">
						✓ {t("clipboard.dropper.copied", { rgb: pickedColor.rgb })}
					</span>
				</div>
			)}

			{showHero && first ? (
				<>
					<Hero item={first} />
					<ul className="min-h-0 flex-1 list-none overflow-y-auto [scrollbar-width:none]" data-scroll>
						{rest.map((item) => (
							<Row key={item.id} item={item} />
						))}
					</ul>
				</>
			) : (
				<ul className="min-h-0 flex-1 list-none overflow-y-auto [scrollbar-width:none]" data-scroll>
					{filtered.map((item) => (
						<Row key={item.id} item={item} />
					))}
					{!filtered.length && (
						<li className="grid h-full place-items-center text-[12px] text-text-dim">
							<div className="flex flex-col items-center gap-1.5">
								<ClipboardIcon size={20} />
								<span>{items.length ? t("clipboard.search.empty") : t("clipboard.empty")}</span>
							</div>
						</li>
					)}
				</ul>
			)}
		</div>
	);
}

/** Actions shared by rows and the hero, with a short confirmation. */
function useItemActions(item: ClipItem, smart: SmartClip) {
	const [done, setDone] = useState<"copied" | "kept" | "formatted" | null>(null);
	const timer = useRef<number | undefined>(undefined);
	const flash = (what: "copied" | "kept" | "formatted") => {
		setDone(what);
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setDone(null), FEEDBACK_MS);
	};

	return {
		done,
		copy: () => clipAction("copy", item.id).then(() => flash("copied")),
		pin: () => clipAction("pin", item.id),
		copyAltColor:
			smart.type === "color"
				? async () => {
						const alt = smart.isRgb ? smart.hex : smart.rgb;
						await copyTextToClipboard(alt);
						flash("copied");
					}
				: undefined,
		openLink: smart.type === "url" ? () => providerAction(CLIPBOARD_PROVIDER, "openUrl", smart.url) : undefined,
		formatJson:
			smart.type === "json"
				? async () => {
						const raw = await clipAction<string>("text", item.id);
						const formatted = raw ? prettyFormatJson(raw) : null;
						if (formatted) {
							await copyTextToClipboard(formatted);
							flash("formatted");
						}
					}
				: undefined,
		keep: async () => {
			const paths = await clipAction<string[]>("keep", item.id);
			if (paths?.length) {
				await addToShelf(paths);
				flash("kept");
			}
		},
		open: () => clipAction("open", item.id),
		remove: () => clipAction("remove", item.id),
	};
}

/** Drag a picture or files out of the island to any app. */
function useDragOut(item: ClipItem) {
	const press = useRef<{ x: number; y: number; id: number } | null>(null);
	if (item.kind === "text") return {};
	return {
		onPointerDown: (e: PointerEvent) => {
			if (e.button !== 0 || (e.target as Element).closest("[data-row-action]")) return;
			press.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
		},
		onPointerMove: (e: PointerEvent) => {
			const p = press.current;
			if (!p || p.id !== e.pointerId || (e.buttons & 1) === 0) return;
			if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
			press.current = null;
			clipAction("drag", item.id);
		},
		onPointerUp: () => (press.current = null),
	};
}

function Visual({ item, smart, size }: { item: ClipItem; smart: SmartClip; size: number }) {
	if (item.kind === "image" && item.thumb) {
		return (
			<img
				className="flex-none rounded-[7px] bg-card/80 object-cover shadow-[inset_0_0_0_1px_var(--hairline)]"
				src={item.thumb}
				alt=""
				draggable={false}
				style={{ width: size, height: size }}
			/>
		);
	}
	if (smart.type === "color") {
		return (
			<span
				className="flex-none rounded-[9px] border border-white/22 shadow-inner"
				style={{ width: size, height: size, backgroundColor: smart.css }}
			/>
		);
	}
	return (
		<span
			className="grid flex-none place-items-center rounded-[9px] bg-card/80 shadow-[inset_0_0_0_1px_var(--hairline)]"
			style={{ width: size, height: size }}
		>
			{item.kind === "files" ? (
				<FolderIcon size={size * 0.42} color="var(--color-ok)" />
			) : smart.type === "url" ? (
				<Link2Icon size={size * 0.44} color="var(--color-ok)" />
			) : smart.type === "json" ? (
				<BracesIcon size={size * 0.42} color="var(--accent)" />
			) : smart.type === "email" ? (
				<MailIcon size={size * 0.42} color="var(--rose)" />
			) : smart.type === "path" ? (
				<FolderIcon size={size * 0.42} color="var(--color-warn)" />
			) : smart.type === "code" ? (
				<Code2Icon size={size * 0.44} color="var(--accent)" />
			) : (
				<TextIcon size={size * 0.42} color={CLIPBOARD_YELLOW} />
			)}
		</span>
	);
}

function Meta({ item, smart }: { item: ClipItem; smart: SmartClip }) {
	const t = useT();
	const now = useNow(30_000);
	const smartTag =
		smart.type === "color"
			? smart.isRgb
				? smart.hex
				: smart.rgb
			: smart.type === "url"
				? smart.host
				: smart.type === "json"
					? "JSON"
					: smart.type === "code"
						? t("common.clipboardCode")
						: null;
	const parts = [
		smartTag,
		item.kind === "text" && item.chars != null && item.chars > 40 ? t("clipboard.chars", { n: item.chars }) : null,
		item.kind === "files" && item.names.length > 1 ? item.names.slice(0, 3).join(", ") : null,
		item.source,
		formatAgo(t, item.copiedAt, now),
	].filter(Boolean);
	return <span className="truncate text-[11.5px] text-text-dim">{parts.join(" · ")}</span>;
}

function Row({ item }: { item: ClipItem }) {
	const t = useT();
	const smart = useMemo(() => detectSmartClip(item), [item]);
	const a = useItemActions(item, smart);
	const drag = useDragOut(item);

	return (
		<li className="group relative flex h-12 items-center gap-1 rounded-xl pr-2 hover:bg-white/6" data-no-drag {...drag}>
			<button
				type="button"
				className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl pl-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
				title={t("clipboard.copy")}
				onClick={a.copy}
			>
				<Visual item={item} smart={smart} size={36} />
				<div className="flex min-w-0 flex-1 flex-col gap-px">
					<div className="flex items-center gap-1.5">
						<span className={cn("truncate text-[13px] font-semibold", item.kind === "text" && "font-medium")}>
							{clipTitle(t, item)}
						</span>
						{item.pinned && <PinIcon size={10} className="shrink-0 text-warn" />}
					</div>
					{a.done ? (
						<span className="truncate text-[11.5px] font-semibold text-ok">
							✓{" "}
							{t(
								a.done === "copied"
									? "clipboard.copiedAgain"
									: a.done === "formatted"
										? "clipboard.formattedJson"
										: "clipboard.kept",
							)}
						</span>
					) : (
						<Meta item={item} smart={smart} />
					)}
				</div>
			</button>
			<div className="hidden shrink-0 gap-1 group-focus-within:flex group-hover:flex" data-row-action>
				{a.copyAltColor && (
					<RowAction
						icon={<CopyIcon size={11} />}
						label={smart.type === "color" && smart.isRgb ? t("clipboard.copyHex") : t("clipboard.copyRgb")}
						onClick={() => void a.copyAltColor?.()}
					/>
				)}
				{a.openLink && (
					<RowAction
						icon={<ExternalLinkIcon size={11} />}
						label={t("clipboard.openLink")}
						onClick={() => void a.openLink?.()}
					/>
				)}
				{a.formatJson && (
					<RowAction
						icon={<BracesIcon size={11} />}
						label={t("clipboard.formatJson")}
						onClick={() => void a.formatJson?.()}
					/>
				)}
				<RowAction
					icon={<PinIcon size={11} className={item.pinned ? "text-warn" : undefined} />}
					label={item.pinned ? t("clipboard.unpin") : t("clipboard.pin")}
					onClick={() => void a.pin()}
				/>
				{item.kind !== "text" && (
					<RowAction icon={<FolderIcon size={11} />} label={t("clipboard.keep")} onClick={a.keep} />
				)}
				<RowAction icon={<XIcon size={11} />} label={t("clipboard.remove")} onClick={a.remove} />
			</div>
		</li>
	);
}

function Hero({ item }: { item: ClipItem }) {
	const t = useT();
	const smart = useMemo(() => detectSmartClip(item), [item]);
	const a = useItemActions(item, smart);
	const drag = useDragOut(item);

	return (
		<div
			className="flex h-29 flex-none cursor-grab gap-3.5 rounded-[14px] bg-card/80 p-1.5 shadow-[inset_0_0_0_1px_var(--hairline)]"
			data-no-drag
			{...drag}
		>
			{item.thumb && (
				<img
					className="h-26 max-w-47.5 flex-none rounded-[9px] bg-card/80 object-contain shadow-[inset_0_0_0_1px_var(--hairline)]"
					src={item.thumb}
					alt=""
					draggable={false}
				/>
			)}
			<div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
				<span className="truncate text-[13px] font-semibold">{clipTitle(t, item)}</span>
				{a.done ? (
					<span className="truncate text-[11.5px] font-semibold text-ok">
						✓ {t(a.done === "copied" ? "clipboard.copiedAgain" : "clipboard.kept")}
					</span>
				) : (
					<Meta item={item} smart={smart} />
				)}
				<div className="mt-2 flex flex-wrap gap-1.5" data-row-action>
					<button
						type="button"
						className="inline-flex items-center gap-1.25 rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold hover:bg-white/18 focus-visible:outline-2 focus-visible:outline-accent"
						title={t("clipboard.copy")}
						onClick={a.copy}
					>
						<CopyIcon size={11} /> {t("clipboard.short.copy")}
					</button>
					<button
						type="button"
						className="inline-flex items-center gap-1.25 rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold hover:bg-white/18 focus-visible:outline-2 focus-visible:outline-accent"
						title={t("clipboard.keep")}
						onClick={a.keep}
					>
						<FolderIcon size={11} /> {t("clipboard.short.keep")}
					</button>
					<button
						type="button"
						className="inline-flex items-center gap-1.25 rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold hover:bg-white/18 focus-visible:outline-2 focus-visible:outline-accent"
						title={t("clipboard.open")}
						onClick={a.open}
					>
						<ExternalLinkIcon size={11} /> {t("clipboard.open")}
					</button>
				</div>
			</div>
		</div>
	);
}

function RowAction({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
	return (
		<button
			type="button"
			data-row-action
			className="grid size-6 place-items-center rounded-full bg-overlay text-[14px] leading-none hover:bg-[#403d52] focus-visible:outline-2 focus-visible:outline-accent"
			title={label}
			aria-label={label}
			onClick={(e) => {
				e.stopPropagation();
				onClick();
			}}
		>
			{icon}
		</button>
	);
}
