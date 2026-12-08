import { StickyNoteIcon, Trash2Icon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Block, Desc, Row } from "../../components/ui/card";
import { useT } from "../../core/i18n";
import { setSetting, useSettings } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { NotesPanel } from "./components/NotesPanel";
import { NOTES_GOLD, NOTES_ITEMS_KEY, parseNotes } from "./store";

/**
 * Quick Notes — lightweight local scratchpad living inside the island.
 * Notes are stored locally in the app settings file and never leave the PC.
 */

function NotesSettings() {
	const t = useT();
	const values = useSettings();
	const count = parseNotes(values[NOTES_ITEMS_KEY]).length;

	return (
		<>
			<Block>
				<Desc>{t("notes.privacy")}</Desc>
			</Block>
			{count > 0 && (
				<Row label={t("notes.clearAll.label")} desc={t("notes.count", { count })}>
					<Button variant="danger" onClick={() => setSetting(NOTES_ITEMS_KEY, [])}>
						<Trash2Icon size={13} />
						{t("notes.clearAll.action")}
					</Button>
				</Row>
			)}
		</>
	);
}

export const notesModule: IslandModule = {
	id: "notes",
	title: "notes.title",
	settingsIcon: <StickyNoteIcon size={14} />,
	SettingsSection: NotesSettings,
	useView(): ModuleView {
		return {
			active: false,
			priority: 15,
			accent: NOTES_GOLD,
			icon: <StickyNoteIcon size={14} color={NOTES_GOLD} />,
			expanded: <NotesPanel />,
			expandedSize: { width: 580, height: 320 },
		};
	},
};
