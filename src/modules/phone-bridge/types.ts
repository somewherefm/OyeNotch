export interface IncomingItem {
	id: string;
	kind: "file" | "text";
	name: string;
	path: string | null;
	text: string | null;
	url: string | null;
	size: number | null;
	receivedAt: number;
}

export interface OutgoingItem {
	id: string;
	kind: "file" | "text";
	label: string;
	name: string | null;
	text: string | null;
	size: number | null;
	addedAt: number;
}

/** Mirrors `BridgeState` in `src-tauri/src/providers/bridge/mod.rs`. */
export interface BridgeState {
	running: boolean;
	port: number;
	lanIp: string | null;
	pairUrl: string | null;
	pin: string | null;
	pairedCount: number;
	lockedUntil: number | null;
	autoStopAt: number | null;
	downloadDir: string;
	maxFileMb: number;
	error: string | null;
	incoming: IncomingItem[];
	outgoing: OutgoingItem[];
}

export const PHONE_BRIDGE_PROVIDER = "phone-bridge";
