import { describe, expect, test } from "bun:test";
import {
	countWords,
	createNote,
	deleteNote,
	nextNoteColor,
	noteDisplayTitle,
	parseNotes,
	togglePinNote,
	updateNote,
} from "./store";

describe("notes store", () => {
	test("creates, updates, pins, sorts, and deletes notes", () => {
		const first = createNote([], 1000);
		expect(first.notes).toHaveLength(1);
		const second = createNote(first.notes, 2000);
		expect(second.notes.map((n) => n.id)).toEqual([second.created.id, first.created.id]);

		// Pin the older note so it rises above the newer unpinned note.
		const pinned = togglePinNote(second.notes, first.created.id, 2500);
		expect(pinned[0].id).toBe(first.created.id);
		expect(pinned[0].pinned).toBe(true);

		const edited = updateNote(pinned, first.created.id, { title: "Ship v1.0.1", content: "Glass + Notes" }, 3000);
		expect(edited[0].title).toBe("Ship v1.0.1");
		expect(edited[0].content).toBe("Glass + Notes");

		const afterDelete = deleteNote(edited, first.created.id);
		expect(afterDelete).toHaveLength(1);
		expect(afterDelete[0].id).toBe(second.created.id);
	});

	test("falls back to first non-empty content line when title is blank", () => {
		expect(noteDisplayTitle({ title: "  Todo  ", content: "Body" }, "Untitled")).toBe("Todo");
		expect(noteDisplayTitle({ title: "", content: "\n  First line here \nSecond line" }, "Untitled")).toBe(
			"First line here",
		);
		expect(noteDisplayTitle({ title: " ", content: "   \n  " }, "Untitled")).toBe("Untitled");
	});

	test("parseNotes drops invalid entries, deduplicates ids, and normalizes bad colors", () => {
		const parsed = parseNotes([
			null,
			{ id: "", title: "bad" },
			{ id: "n1", title: "One", content: "Hello", pinned: false, color: "invalid", updatedAt: 10 },
			{ id: "n1", title: "Duplicate" },
			{ id: "n2", title: "Pinned", content: "Top", pinned: true, color: "iris", updatedAt: 5 },
		]);
		expect(parsed).toHaveLength(2);
		expect(parsed[0].id).toBe("n2");
		expect(parsed[0].color).toBe("iris");
		expect(parsed[1].id).toBe("n1");
		expect(parsed[1].color).toBe("gold");
	});

	test("cycles colors and counts words cleanly", () => {
		expect(nextNoteColor("gold")).toBe("rose");
		expect(nextNoteColor("love")).toBe("gold");
		expect(countWords("")).toBe(0);
		expect(countWords("   hello   world\nagain  ")).toBe(3);
	});
});
