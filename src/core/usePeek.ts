import { useCallback, useEffect, useRef, useState } from "react";
import type { ModuleEntry } from "./types";

const PEEK_DURATION = 3800;

/**
 * Briefly shows a module when it reports new activity (its `activityKey`
 * changes), or on demand with `peek`.
 */
export function usePeek(entries: ModuleEntry[], quiet = false) {
	const [peekId, setPeekId] = useState<string | null>(null);
	const timer = useRef<number | undefined>(undefined);

	const stickyId = entries.find((e) => e.view.peekSticky)?.module.id ?? null;

	const peek = useCallback((moduleId: string) => {
		setPeekId(moduleId);
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setPeekId(null), PEEK_DURATION);
	}, []);

	const endPeek = useCallback(() => {
		window.clearTimeout(timer.current);
		setPeekId(null);
	}, []);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	// Clear any transient timer when a sticky peek (e.g. interactive approval card) takes over.
	useEffect(() => {
		if (stickyId) {
			window.clearTimeout(timer.current);
		}
	}, [stickyId]);

	const lastKeys = useRef(new Map<string, string | undefined>());
	const keySignature = entries.map((e) => `${e.module.id}=${e.view.activityKey ?? ""}`).join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs only when an activity key changes, not on every new entries array
	useEffect(() => {
		for (const { module, view } of entries) {
			const seen = lastKeys.current.has(module.id);
			const prev = lastKeys.current.get(module.id);
			lastKeys.current.set(module.id, view.activityKey);
			if (seen && view.activityKey && view.activityKey !== prev && !view.peekSticky && !quiet) peek(module.id);
		}
	}, [keySignature, quiet]);

	return { peekId: stickyId ?? peekId, peek, endPeek };
}
