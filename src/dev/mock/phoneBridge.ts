import type { BridgeState } from "../../modules/phone-bridge/types";
import { defineMock, provider } from "./kit";

const state = provider<BridgeState>("phone-bridge", {
	running: false,
	port: 5201,
	lanIp: "192.168.1.42",
	pairUrl: null,
	pin: null,
	pairedCount: 0,
	lockedUntil: null,
	autoStopAt: null,
	downloadDir: "C:\\Users\\user\\Downloads\\MyIsland Bridge",
	maxFileMb: 50,
	error: null,
	incoming: [],
	outgoing: [],
});

export const phoneBridge = defineMock({
	label: "Phone Bridge",
	start: () => state.publish(),
	actions: {
		"phone-bridge": {
			start: () =>
				state.set((s) => ({
					...s,
					running: true,
					pairUrl: `http://${s.lanIp ?? "192.168.1.42"}:${s.port}/?pair`,
					pin: "482913",
					autoStopAt: Date.now() + 15 * 60_000,
					error: null,
				})),
			stop: () =>
				state.set((s) => ({
					...s,
					running: false,
					pairUrl: null,
					pin: null,
					pairedCount: 0,
					autoStopAt: null,
				})),
			regenerate_pin: () => state.set((s) => ({ ...s, pin: "739104", pairedCount: 0 })),
			share_clipboard: () =>
				state.set((s) => ({
					...s,
					outgoing: [
						{
							id: `out-${Date.now()}`,
							kind: "text",
							label: "https://example.com",
							name: null,
							text: "https://example.com",
							size: null,
							addedAt: Date.now(),
						},
						...s.outgoing,
					],
				})),
			remove_outgoing: (id) => state.set((s) => ({ ...s, outgoing: s.outgoing.filter((i) => i.id !== id) })),
		},
	},
});
