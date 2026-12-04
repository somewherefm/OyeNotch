/**
 * Pure file-type classification, drop-zone selection, settings definitions,
 * and shared drag-session store for Phase 10 Drag-to-Notch Action Zones.
 */
import { createStore } from "../../core/island";
import type { SettingDef } from "../../core/settings";

export type DropZoneId =
	| "shelf"
	| "convert-webp"
	| "convert-png"
	| "convert-jpg"
	| "zip"
	| "copy-path"
	| "open-with"
	| "send-phone";

export interface DragSession {
	paths: string[];
	hasDir: boolean;
	x: number;
	y: number;
	hoveredZone: DropZoneId | null;
}

export const dragSession = createStore<DragSession | null>(null);

export const shelfSettings = {
	actionZones: {
		key: "shelf.actionZones",
		label: "shelf.settings.actionZones.label",
		description: "shelf.settings.actionZones.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	imageConvertQuality: {
		key: "shelf.imageConvertQuality",
		label: "shelf.settings.imageConvertQuality.label",
		description: "shelf.settings.imageConvertQuality.desc",
		default: 92,
	} satisfies SettingDef<number>,
};

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "bmp", "gif", "avif"]);

export function fileExt(path: string): string {
	const name = path.split(/[/\\]/).pop() ?? "";
	const dot = name.lastIndexOf(".");
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function isConvertibleImagePath(path: string): boolean {
	return IMAGE_EXTS.has(fileExt(path));
}

/**
 * Computes which action drop zones should appear for the dragged file set.
 * - `"shelf"` is always first (and acts as the fallback when dropped outside a specific tile).
 * - Image conversion tiles appear only when all dragged items are supported images.
 * - `"zip"` appears for multiple files or any folder.
 * - `"open-with"` appears for a single regular file.
 * - `"send-phone"` appears only when Phase 9 Phone Bridge is actively running.
 */
export function availableDropZones(
	paths: readonly string[],
	opts: { hasDir: boolean; bridgeRunning: boolean; actionZonesEnabled: boolean },
): DropZoneId[] {
	if (!opts.actionZonesEnabled || paths.length === 0) return ["shelf"];

	const zones: DropZoneId[] = ["shelf"];
	const allImages = !opts.hasDir && paths.every(isConvertibleImagePath);

	if (allImages) {
		const exts = new Set(paths.map(fileExt));
		if (!(exts.size === 1 && exts.has("webp"))) zones.push("convert-webp");
		if (!(exts.size === 1 && exts.has("png"))) zones.push("convert-png");
		if (!(exts.size === 1 && (exts.has("jpg") || exts.has("jpeg")))) zones.push("convert-jpg");
	}

	if (paths.length > 1 || opts.hasDir) {
		zones.push("zip");
	}

	zones.push("copy-path");

	if (paths.length === 1 && !opts.hasDir) {
		zones.push("open-with");
	}

	if (opts.bridgeRunning) {
		zones.push("send-phone");
	}

	return zones;
}

/** Resolves which `[data-drop-zone]` tile contains window-local CSS coordinates `(x, y)`. */
export function hitTestDropZone(x: number, y: number): DropZoneId | null {
	if (typeof document === "undefined") return null;
	const nodes = document.querySelectorAll<HTMLElement>("[data-drop-zone]");
	for (const el of nodes) {
		const r = el.getBoundingClientRect();
		if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
			return (el.dataset.dropZone as DropZoneId | undefined) ?? null;
		}
	}
	return null;
}
