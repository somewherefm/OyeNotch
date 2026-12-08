/**
 * Local Quick Notes data model and pure CRUD helpers.
 * Persisted via the shared settings store (`notes.items`) so notes survive
 * restarts in `%APPDATA%/com.oyenotch.app/settings.json` (and localStorage in
 * browser preview) without needing a separate backend provider.
 */

export const NOTES_ITEMS_KEY = "notes.items";
export const NOTES_GOLD = "#f6c177";
export const MAX_NOTES = 50;
export const MAX_TITLE_LENGTH = 120;
export const MAX_CONTENT_LENGTH = 10_000;

export const NOTE_COLORS = ["gold", "rose", "iris", "foam", "love"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export const NOTE_COLOR_HEX: Record<NoteColor, string> = {
	gold: "#f6c177",
	rose: "#ebbcba",
	iris: "#c4a7e7",
	foam: "#9ccfd8",
	love: "#eb6f92",
};

export interface NoteItem {
	id: string;
	title: string;
	content: string;
	pinned: boolean;
	color: NoteColor;
	updatedAt: number;
}

function isNoteColor(value: unknown): value is NoteColor {
	return typeof value === "string" && NOTE_COLORS.includes(value as NoteColor);
}

/** Defensively parse persisted notes from unknown JSON. */
export function parseNotes(raw: unknown): NoteItem[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const result: NoteItem[] = [];
	for (const entry of raw) {
		if (!entry || typeof entry !== "object") continue;
		const obj = entry as Record<string, unknown>;
		const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : "";
		if (!id || seen.has(id)) continue;
		seen.add(id);
		const title = typeof obj.title === "string" ? obj.title.slice(0, MAX_TITLE_LENGTH) : "";
		const content = typeof obj.content === "string" ? obj.content.slice(0, MAX_CONTENT_LENGTH) : "";
		const pinned = obj.pinned === true;
		const color: NoteColor = isNoteColor(obj.color) ? obj.color : "gold";
		const updatedAt = typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;
		result.push({ id, title, content, pinned, color, updatedAt });
		if (result.length >= MAX_NOTES) break;
	}
	return sortNotes(result);
}

/** Pinned notes first, then most recently updated. */
export function sortNotes(notes: NoteItem[]): NoteItem[] {
	return [...notes].sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		return b.updatedAt - a.updatedAt;
	});
}

/** First non-empty line fallback when a note has no explicit title. */
export function noteDisplayTitle(note: Pick<NoteItem, "title" | "content">, fallback: string): string {
	const explicit = note.title.trim();
	if (explicit) return explicit;
	const firstLine = note.content
		.split(/\r?\n/)
		.map((line) => line.trim())
		.find((line) => line.length > 0);
	if (!firstLine) return fallback;
	return firstLine.length > 36 ? `${firstLine.slice(0, 35)}…` : firstLine;
}

export function nextNoteColor(color: NoteColor): NoteColor {
	const idx = NOTE_COLORS.indexOf(color);
	return NOTE_COLORS[(idx + 1) % NOTE_COLORS.length];
}

function makeNoteId(now: number): string {
	const rand = Math.random().toString(36).slice(2, 8);
	return `note_${now.toString(36)}_${rand}`;
}

export function createNote(notes: NoteItem[], now = Date.now()): { notes: NoteItem[]; created: NoteItem } {
	const created: NoteItem = {
		id: makeNoteId(now),
		title: "",
		content: "",
		pinned: false,
		color: "gold",
		updatedAt: now,
	};
	const next = sortNotes([created, ...notes]).slice(0, MAX_NOTES);
	return { notes: next, created };
}

export function updateNote(
	notes: NoteItem[],
	id: string,
	patch: Partial<Pick<NoteItem, "title" | "content" | "pinned" | "color">>,
	now = Date.now(),
): NoteItem[] {
	const updated = notes.map((note) => {
		if (note.id !== id) return note;
		return {
			...note,
			title: patch.title !== undefined ? patch.title.slice(0, MAX_TITLE_LENGTH) : note.title,
			content: patch.content !== undefined ? patch.content.slice(0, MAX_CONTENT_LENGTH) : note.content,
			pinned: patch.pinned !== undefined ? patch.pinned : note.pinned,
			color: patch.color !== undefined ? patch.color : note.color,
			updatedAt: now,
		};
	});
	return sortNotes(updated);
}

export function deleteNote(notes: NoteItem[], id: string): NoteItem[] {
	return notes.filter((note) => note.id !== id);
}

export function togglePinNote(notes: NoteItem[], id: string, now = Date.now()): NoteItem[] {
	const target = notes.find((n) => n.id === id);
	if (!target) return notes;
	return updateNote(notes, id, { pinned: !target.pinned }, now);
}

export function countWords(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	return trimmed.split(/\s+/).length;
}
