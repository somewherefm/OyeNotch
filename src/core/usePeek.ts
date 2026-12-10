import { useCallback, useEffect, useRef, useState } from "react";
import type { ModuleEntry } from "./types";

export const PEEK_DURATION = 3800;

export interface PeekEntry {
	module: {
		id: string;
		backgroundOnly?: boolean;
	};
	view: {
		active: boolean;
		peekSticky?: boolean;
		activityKey?: string;
	};
}

/**
 * Resolves the active peek owner and drops any transient peek that has been
 * superseded by a sticky card or whose `backgroundOnly` source went inactive.
 */
export function resolvePeekState(
	entries: PeekEntry[],
	rawTransientId: string | null,
): { stickyId: string | null; transientId: string | null; activeId: string | null } {
	const stickyId = entries.find((e) => e.view.peekSticky)?.module.id ?? null;
	if (stickyId) {
		return { stickyId, transientId: null, activeId: stickyId };
	}
	if (!rawTransientId) {
		return { stickyId: null, transientId: null, activeId: null };
	}
	const entry = entries.find((e) => e.module.id === rawTransientId);
	if (!entry || (entry.module.backgroundOnly && !entry.view.active)) {
		return { stickyId: null, transientId: null, activeId: null };
	}
	return { stickyId: null, transientId: rawTransientId, activeId: rawTransientId };
}

/**
 * Updates `lastKeys` for all entries and returns the module id that should
 * transiently peek on an `activityKey` change, or `null` when suppressed.
 */
export function collectPeekTrigger(
	entries: PeekEntry[],
	lastKeys: Map<string, string | undefined>,
	stickyId: string | null,
	quiet: boolean,
): string | null {
	let trigger: string | null = null;
	for (const { module, view } of entries) {
		const seen = lastKeys.has(module.id);
		const prev = lastKeys.get(module.id);
		lastKeys.set(module.id, view.activityKey);
		if (seen && !stickyId && !quiet && view.activityKey && view.activityKey !== prev && !view.peekSticky) {
			trigger = module.id;
		}
	}
	return trigger;
}

/**
 * Briefly shows a module when it reports new activity (its `activityKey`
 * changes), or on demand with `peek`.
 */
export function usePeek(entries: ModuleEntry[], quiet = false) {
	const [rawPeekId, setRawPeekId] = useState<string | null>(null);
	const timer = useRef<number | undefined>(undefined);
	const { stickyId, transientId, activeId } = resolvePeekState(entries, rawPeekId);
	const stickyRef = useRef<string | null>(stickyId);
	stickyRef.current = stickyId;

	const clearTimer = useCallback(() => {
		window.clearTimeout(timer.current);
		timer.current = undefined;
	}, []);

	const peek = useCallback(
		(moduleId: string) => {
			if (stickyRef.current) return;
			setRawPeekId(moduleId);
			clearTimer();
			timer.current = window.setTimeout(() => setRawPeekId(null), PEEK_DURATION);
		},
		[clearTimer],
	);

	const endPeek = useCallback(() => {
		clearTimer();
		setRawPeekId(null);
	}, [clearTimer]);

	useEffect(() => () => clearTimer(), [clearTimer]);

	// Clear any stranded transient id & timer when a sticky peek takes over or
	// the transient source goes inactive (`backgroundOnly` with nothing left to show).
	useEffect(() => {
		if (rawPeekId !== transientId) {
			clearTimer();
			setRawPeekId(transientId);
		}
	}, [rawPeekId, transientId, clearTimer]);

	const lastKeys = useRef(new Map<string, string | undefined>());
	const keySignature = entries.map((e) => `${e.module.id}=${e.view.activityKey ?? ""}`).join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs only when an activity key changes, not on every new entries array
	useEffect(() => {
		const target = collectPeekTrigger(entries, lastKeys.current, stickyId, quiet);
		if (target) peek(target);
	}, [keySignature, stickyId, quiet, peek]);

	return { peekId: activeId, peek, endPeek };
}
