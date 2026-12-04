import { useRef } from "react";
import { providerAction } from "../../core/bridge";
import { draggingFiles } from "../../core/island";
import { readSetting, useSettings } from "../../core/settings";
import { useFileDrop } from "../../core/useFileDrop";
import type { IslandController } from "../../core/useIslandController";
import { attachFiles } from "../../modules/ask/store";
import { addToShelf, SHELF_PROVIDER } from "../../modules/shelf/actions";
import { dragSession, hitTestDropZone, shelfSettings } from "../../modules/shelf/dropModel";
import { convertImagesOnCanvas } from "../../modules/shelf/imageConvert";

/**
 * Files dragged over the island: expands Shelf into file-type-aware action drop
 * zones (unless "Ask Claude" is open, or `shelf.actionZones` is off). Dropping
 * on the Shelf zone or outside a specific action tile behaves identically to
 * classic Shelf staging.
 */
export function useIslandFileDrop(ctl: IslandController) {
	const settings = useSettings();
	const live = useRef({ ctl, settings });
	live.current = { ctl, settings };
	const asking = () => live.current.ctl.mode === "expanded" && live.current.ctl.tab === "ask";

	useFileDrop({
		onEnter: (e) => {
			draggingFiles.set(true);
			dragSession.set({
				paths: e.paths,
				hasDir: e.hasDir,
				x: e.x,
				y: e.y,
				hoveredZone: hitTestDropZone(e.x, e.y),
			});
			ctl.keepOpen(true, "files");
			if (asking()) ctl.expand();
			else ctl.expand("shelf");
		},
		onHover: (e) => {
			const cur = dragSession.get();
			if (!cur) return;
			const nextZone = hitTestDropZone(e.x, e.y);
			if (cur.hoveredZone !== nextZone || Math.abs(cur.x - e.x) > 4 || Math.abs(cur.y - e.y) > 4) {
				dragSession.set({ ...cur, x: e.x, y: e.y, hoveredZone: nextZone });
			}
		},
		onLeave: () => {
			draggingFiles.set(false);
			dragSession.set(null);
			ctl.keepOpen(false, "files");
		},
		onDrop: (e) => {
			const zone = hitTestDropZone(e.x, e.y) ?? dragSession.get()?.hoveredZone ?? "shelf";
			const actionZonesOn = readSetting(live.current.settings, shelfSettings.actionZones);
			const quality = readSetting(live.current.settings, shelfSettings.imageConvertQuality);
			const toAsk = asking();

			draggingFiles.set(false);
			dragSession.set(null);
			ctl.keepOpen(false, "files");

			if (toAsk) {
				attachFiles(e.paths);
				return;
			}

			if (!actionZonesOn || zone === "shelf") {
				void addToShelf(e.paths);
				ctl.peek("shelf");
				return;
			}

			if (zone === "convert-webp" || zone === "convert-png" || zone === "convert-jpg") {
				const fmt = zone.slice("convert-".length) as "webp" | "png" | "jpg";
				void convertImagesOnCanvas(e.paths, fmt, quality).catch(() => {});
				return;
			}
			if (zone === "zip") {
				void providerAction(SHELF_PROVIDER, "zip", e.paths).catch(() => {});
				return;
			}
			if (zone === "copy-path") {
				void providerAction(SHELF_PROVIDER, "copy_paths", e.paths).catch(() => {});
				return;
			}
			if (zone === "open-with" && e.paths[0]) {
				void providerAction(SHELF_PROVIDER, "open_with", e.paths[0]).catch(() => {});
				return;
			}
			if (zone === "send-phone") {
				void providerAction(SHELF_PROVIDER, "send_to_phone", e.paths).catch(() => {});
				return;
			}

			// Safe fallback: stage onto Shelf.
			void addToShelf(e.paths);
			ctl.peek("shelf");
		},
	});
}
