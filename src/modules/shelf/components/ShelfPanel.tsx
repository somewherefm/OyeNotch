import { DownloadIcon, FolderIcon } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import { TextButton } from "../../../components/ui/button";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { draggingFiles } from "../../../core/island";
import { useSetting } from "../../../core/settings";
import { SHELF_PROVIDER, type ShelfItem, type ShelfState, shelfAction } from "../actions";
import { dragSession, shelfSettings } from "../dropModel";
import { DropZones } from "./DropZones";

const DRAG_THRESHOLD = 5;

/** Files dropped on the island; drag them out to any app, double-click to open. */
export function ShelfPanel({ state }: { state: ShelfState | undefined }) {
	const t = useT();
	const dragging = draggingFiles.use();
	const session = dragSession.use();
	const actionZonesOn = useSetting(shelfSettings.actionZones);
	const items = state?.items ?? [];

	if (dragging && actionZonesOn && session && session.paths.length > 0) {
		return <DropZones session={session} />;
	}

	return (
		<div className="flex h-full flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
			<div className="flex items-center justify-between gap-3">
				<span className="text-[12px] text-text-dim">{items.length ? t("shelf.hint") : t("shelf.empty")}</span>
				{items.length > 0 && (
					<TextButton onClick={() => providerAction(SHELF_PROVIDER, "clear")}>{t("shelf.clear")}</TextButton>
				)}
			</div>
			<div
				className={cn(
					"flex min-h-0 flex-1 flex-wrap gap-1 overflow-y-auto rounded-[14px] transition-[background,box-shadow] duration-200 [scrollbar-width:none]",
					// Wrapped tiles start at the top; the empty hint sits in the middle.
					items.length
						? "content-start"
						: "content-center justify-center bg-card/45 shadow-[inset_0_0_0_1px_var(--hairline)]",
					dragging && "bg-ok/8 shadow-[inset_0_0_0_1.5px_rgba(156,207,216,0.45)]",
				)}
				data-scroll
			>
				{items.map((item) => (
					<Tile key={item.path} item={item} />
				))}
				{!items.length && (
					<div className="flex flex-col items-center gap-1.5 text-[12.5px] text-text-dim">
						<DownloadIcon size={22} />
						<span>{t("shelf.drop")}</span>
					</div>
				)}
			</div>
		</div>
	);
}

function Tile({ item }: { item: ShelfItem }) {
	const t = useT();
	const press = useRef<{ x: number; y: number; id: number } | null>(null);

	// Drag it out to any app (Explorer, WhatsApp, an e-mail…): the OS takes
	// over the drag once the pointer has moved a little with the button down.
	const onPointerDown = (e: PointerEvent) => {
		if (e.button !== 0 || (e.target as Element).closest("button")) return;
		e.stopPropagation();
		press.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
	};
	const onPointerMove = (e: PointerEvent) => {
		const p = press.current;
		if (!p || p.id !== e.pointerId || (e.buttons & 1) === 0) return;
		if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
		press.current = null;
		shelfAction("drag", item.path);
	};
	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if ((e.target as Element).closest("button")) return;
		if (e.key === "Enter") {
			e.preventDefault();
			shelfAction("open", item.path);
		} else if (e.key === "Delete" || e.key === "Backspace") {
			e.preventDefault();
			shelfAction("remove", item.path);
		}
	};

	return (
		<div
			// biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard-focusable file tile with nested remove button
			tabIndex={0}
			className="group relative flex h-23 w-24 cursor-grab flex-col items-center justify-center gap-1.5 rounded-xl bg-card/55 shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card/85 focus-visible:outline-2 focus-visible:outline-accent"
			title={item.path}
			data-no-drag
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={() => (press.current = null)}
			onKeyDown={onKeyDown}
			onDoubleClick={() => shelfAction("open", item.path)}
		>
			<div className={cn("grid size-11 place-items-center", item.thumb && "w-15")}>
				{item.thumb ? (
					<img src={item.thumb} alt="" className="h-11 w-15 rounded-md object-cover" draggable={false} />
				) : (
					<FileIcon item={item} />
				)}
			</div>
			<span className="line-clamp-2 max-w-22 text-center text-[11px]/[1.25] wrap-break-word">{item.name}</span>
			<button
				type="button"
				className="absolute top-1 right-1 hidden size-5 place-items-center rounded-full bg-overlay text-[13px] leading-none text-text group-focus-within:grid group-hover:grid hover:bg-[#403d52] focus-visible:outline-2 focus-visible:outline-accent"
				title={t("shelf.remove")}
				aria-label={t("shelf.remove")}
				onClick={() => shelfAction("remove", item.path)}
			>
				×
			</button>
		</div>
	);
}

/** A generic document / folder icon with the extension on it. */
function FileIcon({ item }: { item: ShelfItem }) {
	if (item.isDir) return <FolderIcon size={30} color="#9ccfd8" />;
	return (
		<span className="relative h-10.5 w-8.5 rounded-[4px_12px_4px_4px] bg-[linear-gradient(160deg,#e0def4,#908caa)]">
			<span className="absolute inset-x-0.75 bottom-1.25 rounded-[3px] bg-[#31748f] py-px text-center text-[10px] font-[750] text-text uppercase">
				{item.ext.slice(0, 4) || "?"}
			</span>
		</span>
	);
}
