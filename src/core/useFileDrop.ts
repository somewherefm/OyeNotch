import { useTauriEvent } from "./bridge";

export interface FileDropEnter {
	paths: string[];
	hasDir: boolean;
	x: number;
	y: number;
}

export interface FileDropHover {
	x: number;
	y: number;
}

export interface FileDropPayload {
	paths: string[];
	x: number;
	y: number;
}

interface Handlers {
	onEnter: (e: FileDropEnter) => void;
	onHover?: (e: FileDropHover) => void;
	onLeave: () => void;
	onDrop: (e: FileDropPayload) => void;
}

/** Mirrors `DropEvent` in `src-tauri/src/file_drop.rs`. */
type DropEvent =
	| ({ type: "enter" } & FileDropEnter)
	| ({ type: "hover" } & FileDropHover)
	| { type: "leave" }
	| ({ type: "drop" } & FileDropPayload);

/**
 * Coordinate-aware files dragged from Explorer (or any app) onto the island
 * window. The backend has its own OLE drop target (`file_drop.rs`).
 */
export function useFileDrop(handlers: Handlers) {
	useTauriEvent<DropEvent>("island://file-drop", (e) => {
		if (e.type === "enter") handlers.onEnter(e);
		else if (e.type === "hover") handlers.onHover?.(e);
		else if (e.type === "leave") handlers.onLeave();
		else handlers.onDrop(e);
	});
}
