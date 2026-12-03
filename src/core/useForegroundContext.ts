import { useEffect, useState } from "react";
import { command, isTauri, useTauriEvent } from "./bridge";
import {
	type ContextKind,
	contextSettings,
	preferredTabForContext,
	resolveForegroundContext,
	shouldKeepPillWhenMaximized,
} from "./foregroundContext";
import { readSetting, useSettings } from "./settings";

export interface ForegroundContextState {
	process: string;
	context: ContextKind;
	preferredTab: "dev-cockpit" | "music" | null;
	keepPillWhenMaximized: boolean;
}

/**
 * Subscribes to Rust's debounced `island://foreground` process-stem events
 * (never window titles) and resolves the active context + Option 2 flags.
 */
export function useForegroundContext(fullscreen: boolean): ForegroundContextState {
	const settings = useSettings();
	const enabled = readSetting(settings, contextSettings.enabled);
	const rules = readSetting(settings, contextSettings.rules);
	const keepMap = readSetting(settings, contextSettings.keepPillWhenMaximized);
	const [process, setProcess] = useState("");

	useTauriEvent<{ process?: string }>("island://foreground", (payload) => {
		setProcess(typeof payload?.process === "string" ? payload.process : "");
	});

	useEffect(() => {
		if (!isTauri) return;
		void command<string>("get_foreground_process")
			.then((stem) => {
				if (typeof stem === "string") setProcess(stem);
			})
			.catch(() => {});
	}, []);

	const context = resolveForegroundContext({ enabled, fullscreen, process, rules });
	return {
		process,
		context,
		preferredTab: preferredTabForContext(context),
		keepPillWhenMaximized: shouldKeepPillWhenMaximized(context, enabled, keepMap),
	};
}
