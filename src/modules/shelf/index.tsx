import { FolderIcon } from "lucide-react";
/**
 * Shelf — drag files or folders onto the island to stage them by reference, or
 * drop them onto file-type-aware Phase 10 action zones (Convert Image, Zip,
 * Copy Path, Open With, Send to Phone).
 * Backend: `src-tauri/src/providers/shelf.rs`.
 */
import { useProvider } from "../../core/bridge";
import { draggingFiles } from "../../core/island";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { SHELF_PROVIDER, type ShelfState } from "./actions";
import { ShelfPanel } from "./components/ShelfPanel";
import { ShelfSettings } from "./components/ShelfSettings";
import { dragSession, shelfSettings } from "./dropModel";

const SHELF_BLUE = "#64D2FF";
const PER_ROW = 5;
const ROW = 100;

export const shelfModule: IslandModule = {
	id: "shelf",
	title: "shelf.title",
	settingsIcon: <FolderIcon size={14} />,
	settings: [shelfSettings.actionZones],
	SettingsSection: ShelfSettings,
	useView(): ModuleView {
		const state = useProvider<ShelfState>(SHELF_PROVIDER);
		const dragging = draggingFiles.use();
		const session = dragSession.use();
		const actionZonesOn = useSetting(shelfSettings.actionZones);
		const count = state?.items.length ?? 0;
		const rows = Math.min(2, Math.max(1, Math.ceil(count / PER_ROW)));
		const showingZones = dragging && actionZonesOn && (session?.paths.length ?? 0) > 0;

		return {
			active: false,
			priority: 0,
			// Shows up once it holds something, or while files are dragged over the island.
			hidden: count === 0 && !dragging,
			accent: SHELF_BLUE,
			icon: <FolderIcon size={14} color={SHELF_BLUE} />,
			expanded: <ShelfPanel state={state} />,
			expandedSize: showingZones ? { width: 560, height: 244 } : { width: 560, height: 54 + rows * ROW },
		};
	},
};
