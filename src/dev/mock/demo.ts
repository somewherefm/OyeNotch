/**
 * `?demo`, scripted preview tour: a quiet island where things happen one after
 * another — a WhatsApp message, the next song, Antigravity working on a task.
 */
import { clearActivities, showVolume } from "./activities";
import { antigravitySessions, antigravityState } from "./agents";
import { setAsk } from "./ask";
import { setClipboard } from "./clipboard";
import type { Mock } from "./kit";
import { playTrack } from "./music";
import { notificationMessage, notify, setNotifications } from "./notifications";
import { setShelf } from "./shelf";

/** The mocks the tour shows; the others stay unpublished. */
export function startDemo(mocks: Mock[]) {
	for (const m of mocks) m.start?.();
	playTrack(0);

	const now = Date.now();
	const [editing, finished] = antigravitySessions;
	const setSessions = (...sessions: typeof antigravitySessions) => antigravityState.set((s) => ({ ...s, sessions }));
	// Starts once the opening peek of the first song is over.
	const at = (ms: number, fn: () => void) => setTimeout(fn, 4_000 + ms);

	setSessions(editing, finished);
	clearActivities();
	setNotifications((s) => ({
		...s,
		items: [notificationMessage(2, "Outlook", "Weekly sync", "Moved to 3 PM", now - 1_800_000)],
	}));
	setAsk((s) => ({ ...s, messages: [] }));
	setShelf({ items: [] });
	setClipboard({ items: [] });

	at(2_500, () => notify("WhatsApp", "Ana", "Are we still on for tonight?"));
	at(7_000, () => setNotifications((s) => ({ ...s, items: s.items.map((n) => ({ ...n, read: true })) })));
	at(8_500, () => playTrack(1, 41_000));
	at(13_500, () =>
		setSessions({ ...editing, activity: { kind: "run", arg: "bun test" }, lastEventAt: Date.now() }, finished),
	);
	at(18_500, () =>
		setSessions(
			{
				...editing,
				status: "done",
				activity: null,
				finishedAt: Date.now(),
				lastEventAt: Date.now(),
				summary: "All tests pass.",
			},
			finished,
		),
	);
	at(20_500, () => showVolume(0.72));
}
