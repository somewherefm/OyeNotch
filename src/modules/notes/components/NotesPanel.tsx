import { CheckIcon, CopyIcon, PinIcon, PlusIcon, StickyNoteIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { command, isTauri, providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { type Translate, useLocale, useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { setSetting, useSettings } from "../../../core/settings";
import { formatAgo, useNow } from "../../ai-agents/common/format";
import {
	countWords,
	createNote,
	deleteNote,
	NOTE_COLOR_HEX,
	NOTES_ITEMS_KEY,
	type NoteItem,
	nextNoteColor,
	noteDisplayTitle,
	parseNotes,
	togglePinNote,
	updateNote,
} from "../store";

const AUTOSAVE_MS = 250;
const DELETE_CONFIRM_MS = 3000;

function formatNoteTime(ts: number, now: number, locale: string, t: Translate): string {
	if (!ts) return "";
	const diffMs = Math.max(0, now - ts);
	if (diffMs < 24 * 60 * 60_000) return formatAgo(t, ts, now);
	return new Date(ts).toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export function NotesPanel() {
	const t = useT();
	const locale = useLocale();
	const now = useNow(30_000);
	const island = useIsland();
	const allSettings = useSettings();
	const notes = useMemo(() => parseNotes(allSettings[NOTES_ITEMS_KEY]), [allSettings]);

	const [selectedId, setSelectedId] = useState<string | null>(() => notes[0]?.id ?? null);
	const [draftTitle, setDraftTitle] = useState("");
	const [draftContent, setDraftContent] = useState("");
	const [editing, setEditing] = useState(false);
	const [copied, setCopied] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);

	const titleRef = useRef<HTMLInputElement>(null);
	const bodyRef = useRef<HTMLTextAreaElement>(null);
	const saveTimerRef = useRef<number | null>(null);
	const copyTimerRef = useRef<number | null>(null);
	const deleteTimerRef = useRef<number | null>(null);
	const focusedRef = useRef(false);
	const dirtyRef = useRef<{ id: string; title: string; content: string } | null>(null);
	const notesRef = useRef<NoteItem[]>(notes);
	notesRef.current = notes;

	const activeNote = useMemo(() => notes.find((n) => n.id === selectedId) ?? notes[0] ?? null, [notes, selectedId]);
	const activeId = activeNote?.id ?? null;

	const resetConfirmDelete = useCallback(() => {
		setConfirmDelete(false);
		if (deleteTimerRef.current !== null) {
			window.clearTimeout(deleteTimerRef.current);
			deleteTimerRef.current = null;
		}
	}, []);

	const flushPending = useCallback(() => {
		if (saveTimerRef.current !== null) {
			window.clearTimeout(saveTimerRef.current);
			saveTimerRef.current = null;
		}
		const dirty = dirtyRef.current;
		if (!dirty) return;
		dirtyRef.current = null;
		const next = updateNote(notesRef.current, dirty.id, {
			title: dirty.title,
			content: dirty.content,
		});
		setSetting(NOTES_ITEMS_KEY, next);
	}, []);

	// Sync local draft and reset delete confirmation when switching to a different note.
	useEffect(() => {
		resetConfirmDelete();
		if (!activeId) {
			setDraftTitle("");
			setDraftContent("");
			return;
		}
		if (dirtyRef.current?.id === activeId) return;
		const match = notesRef.current.find((n) => n.id === activeId);
		if (!match) return;
		setSelectedId(match.id);
		setDraftTitle(match.title);
		setDraftContent(match.content);
	}, [activeId, resetConfirmDelete]);

	// Keep active draft in sync if note list was cleared externally (e.g. from Settings).
	useEffect(() => {
		if (notes.length === 0) {
			dirtyRef.current = null;
			setSelectedId(null);
			setDraftTitle("");
			setDraftContent("");
		}
	}, [notes.length]);

	// Flush pending edits & release keyboard hold on unmount.
	useEffect(() => {
		return () => {
			flushPending();
			if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
			if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
			island.keepOpen(false, "notes");
			if (focusedRef.current) {
				focusedRef.current = false;
				command("restore_focus");
			}
		};
	}, [flushPending, island]);

	const takeKeyboard = useCallback(
		(target?: HTMLInputElement | HTMLTextAreaElement | null) => {
			focusedRef.current = true;
			setEditing(true);
			island.keepOpen(true, "notes");
			command("focus_island");
			if (target) {
				window.setTimeout(() => target.focus(), 24);
			}
		},
		[island],
	);

	const handleFieldFocus = useCallback(() => {
		focusedRef.current = true;
		setEditing(true);
		island.keepOpen(true, "notes");
		command("focus_island");
	}, [island]);

	const releaseKeyboard = useCallback(() => {
		flushPending();
		titleRef.current?.blur();
		bodyRef.current?.blur();
		focusedRef.current = false;
		setEditing(false);
		island.keepOpen(false, "notes");
		command("restore_focus");
	}, [flushPending, island]);

	const scheduleSave = useCallback(
		(id: string, title: string, content: string) => {
			dirtyRef.current = { id, title, content };
			if (saveTimerRef.current !== null) {
				window.clearTimeout(saveTimerRef.current);
			}
			saveTimerRef.current = window.setTimeout(() => {
				flushPending();
			}, AUTOSAVE_MS);
		},
		[flushPending],
	);

	const handleSelect = (note: NoteItem) => {
		flushPending();
		resetConfirmDelete();
		setSelectedId(note.id);
		setDraftTitle(note.title);
		setDraftContent(note.content);
	};

	const handleCreate = () => {
		flushPending();
		resetConfirmDelete();
		const { notes: next, created } = createNote(notesRef.current);
		setSetting(NOTES_ITEMS_KEY, next);
		setSelectedId(created.id);
		setDraftTitle("");
		setDraftContent("");
		window.setTimeout(() => takeKeyboard(bodyRef.current), 20);
	};

	const handleTogglePin = () => {
		if (!activeId) return;
		flushPending();
		const next = togglePinNote(notesRef.current, activeId);
		setSetting(NOTES_ITEMS_KEY, next);
	};

	const handleCycleColor = () => {
		if (!activeNote) return;
		flushPending();
		const next = updateNote(notesRef.current, activeNote.id, {
			color: nextNoteColor(activeNote.color),
		});
		setSetting(NOTES_ITEMS_KEY, next);
	};

	const handleDelete = () => {
		if (!activeId) return;
		if (!confirmDelete) {
			setConfirmDelete(true);
			if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
			deleteTimerRef.current = window.setTimeout(() => {
				setConfirmDelete(false);
				deleteTimerRef.current = null;
			}, DELETE_CONFIRM_MS);
			return;
		}
		resetConfirmDelete();
		if (saveTimerRef.current !== null) {
			window.clearTimeout(saveTimerRef.current);
			saveTimerRef.current = null;
		}
		dirtyRef.current = null;
		const next = deleteNote(notesRef.current, activeId);
		setSetting(NOTES_ITEMS_KEY, next);
		const fallback = next[0] ?? null;
		setSelectedId(fallback?.id ?? null);
		setDraftTitle(fallback?.title ?? "");
		setDraftContent(fallback?.content ?? "");
	};

	const handleCopy = async () => {
		const text = [draftTitle.trim(), draftContent.trim()].filter(Boolean).join("\n\n");
		if (!text) return;
		try {
			if (isTauri) {
				await providerAction("clipboard", "writeText", text);
			} else {
				await navigator.clipboard.writeText(text);
			}
			setCopied(true);
			if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
			copyTimerRef.current = window.setTimeout(() => setCopied(false), 1400);
		} catch {
			/* clipboard unavailable */
		}
	};

	const handleEditorKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			releaseKeyboard();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
			e.preventDefault();
			e.stopPropagation();
			handleCreate();
		}
	};

	const words = countWords(draftContent);

	if (!activeNote) {
		return (
			<div
				className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center"
				data-no-drag
				onClick={(e) => e.stopPropagation()}
			>
				<span className="grid size-11 place-items-center rounded-2xl bg-warn/14 text-warn">
					<StickyNoteIcon size={20} />
				</span>
				<div className="flex flex-col gap-1">
					<span className="text-[14px] font-bold text-text">{t("notes.empty.title")}</span>
					<span className="max-w-[300px] text-[12px] text-text-dim">{t("notes.empty.desc")}</span>
				</div>
				<button
					type="button"
					onClick={handleCreate}
					className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-warn/18 px-3.5 py-1.5 text-[12.5px] font-bold text-warn transition-colors hover:bg-warn/28 focus-visible:outline-2 focus-visible:outline-accent"
				>
					<PlusIcon size={14} />
					{t("notes.new")}
				</button>
			</div>
		);
	}

	const accentHex = NOTE_COLOR_HEX[activeNote.color];
	const pinLabel = activeNote.pinned ? t("notes.unpin") : t("notes.pin");
	const deleteLabel = confirmDelete ? t("common.notesConfirmDelete") : t("notes.delete");

	return (
		<div
			className="flex size-full gap-2.5 overflow-hidden"
			data-no-drag
			onClick={(e) => e.stopPropagation()}
			onKeyDown={handleEditorKeyDown}
		>
			{/* Sidebar note list */}
			<aside className="flex w-[172px] shrink-0 flex-col gap-1.5 rounded-xl border border-hairline bg-card/80 p-2">
				<div className="flex items-center justify-between px-1">
					<span className="text-[11px] font-bold tracking-wide text-text-dim uppercase tabular-nums">
						{t("notes.count", { count: notes.length })}
					</span>
					<button
						type="button"
						onClick={handleCreate}
						title={t("notes.new")}
						aria-label={t("notes.new")}
						className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-warn/16 px-2 py-0.5 text-[11px] font-bold text-warn transition-colors hover:bg-warn/26 focus-visible:outline-2 focus-visible:outline-accent"
					>
						<PlusIcon size={12} />
						{t("notes.newShort")}
					</button>
				</div>

				<div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5 [scrollbar-width:none]" data-scroll>
					{notes.map((note) => {
						const isSelected = note.id === activeNote.id;
						const label = noteDisplayTitle(
							isSelected ? { title: draftTitle, content: draftContent } : note,
							t("notes.untitled"),
						);
						return (
							<button
								key={note.id}
								type="button"
								onClick={() => handleSelect(note)}
								className={cn(
									"group flex w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent",
									isSelected ? "bg-white/12 text-text" : "text-text-dim hover:bg-white/6 hover:text-text",
								)}
							>
								<div className="flex items-center gap-1.5">
									<span
										className="size-1.5 shrink-0 rounded-full"
										style={{ backgroundColor: NOTE_COLOR_HEX[note.color] }}
									/>
									<span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{label}</span>
									{note.pinned && <PinIcon size={10} className="shrink-0 text-warn" />}
								</div>
								<span className="pl-3 text-[10px] text-text-dim tabular-nums">
									{formatNoteTime(note.updatedAt, now, locale, t)}
								</span>
							</button>
						);
					})}
				</div>
			</aside>

			{/* Editor pane */}
			<section className="flex min-w-0 flex-1 flex-col rounded-xl border border-hairline bg-card/80 px-3 py-2">
				<div className="flex items-center gap-1.5 border-b border-hairline pb-1.5">
					<button
						type="button"
						onClick={handleCycleColor}
						title={t("notes.color")}
						aria-label={t("notes.color")}
						className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent"
					>
						<span className="size-2.5 rounded-full" style={{ backgroundColor: accentHex }} />
					</button>

					<input
						ref={titleRef}
						type="text"
						value={draftTitle}
						placeholder={t("notes.titlePlaceholder")}
						onMouseDown={() => takeKeyboard(titleRef.current)}
						onFocus={handleFieldFocus}
						onChange={(e) => {
							const nextTitle = e.target.value;
							setDraftTitle(nextTitle);
							scheduleSave(activeNote.id, nextTitle, draftContent);
						}}
						className="min-w-0 flex-1 bg-transparent text-[13px] font-bold text-text outline-none select-text placeholder:text-text-dim"
					/>

					<button
						type="button"
						onClick={handleTogglePin}
						title={pinLabel}
						aria-label={pinLabel}
						aria-pressed={activeNote.pinned}
						className={cn(
							"grid size-6 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent",
							activeNote.pinned ? "text-warn" : "text-text-dim hover:text-text",
						)}
					>
						<PinIcon size={13} />
					</button>

					<button
						type="button"
						onClick={() => void handleCopy()}
						title={t("notes.copy")}
						aria-label={t("notes.copy")}
						className={cn(
							"grid size-6 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent",
							copied ? "text-ok" : "text-text-dim hover:text-text",
						)}
					>
						{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
					</button>

					<button
						type="button"
						onClick={handleDelete}
						title={deleteLabel}
						aria-label={deleteLabel}
						className={cn(
							"inline-flex h-6 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-accent",
							confirmDelete
								? "bg-danger/20 px-2 text-[10.5px] font-semibold text-danger hover:bg-danger/30"
								: "w-6 text-text-dim hover:bg-danger/16 hover:text-danger",
						)}
					>
						<Trash2Icon size={13} />
						{confirmDelete && <span>{t("common.notesConfirmDelete")}</span>}
					</button>
				</div>

				<textarea
					ref={bodyRef}
					data-scroll
					value={draftContent}
					placeholder={t("notes.bodyPlaceholder")}
					onMouseDown={() => takeKeyboard(bodyRef.current)}
					onFocus={handleFieldFocus}
					onChange={(e) => {
						const nextBody = e.target.value;
						setDraftContent(nextBody);
						scheduleSave(activeNote.id, draftTitle, nextBody);
					}}
					className="mt-2 min-h-0 flex-1 resize-none bg-transparent text-[12.5px]/[1.5] text-text outline-none select-text placeholder:text-text-dim"
				/>

				<div className="mt-1.5 flex items-center justify-between border-t border-hairline pt-1.5 text-[10.5px] text-text-dim">
					<span className="tabular-nums">{t("notes.words", { count: words })}</span>
					<div className="flex items-center gap-2">
						{editing ? (
							<button
								type="button"
								onClick={releaseKeyboard}
								className="cursor-pointer rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold text-text transition-colors hover:bg-white/16 focus-visible:outline-2 focus-visible:outline-accent"
							>
								{t("notes.done")}
							</button>
						) : (
							<span>{t("notes.saved")}</span>
						)}
					</div>
				</div>
			</section>
		</div>
	);
}
