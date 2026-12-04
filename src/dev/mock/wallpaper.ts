import { publishLocal } from "../../core/bridge";
import { WALLPAPER_PROVIDER, type WallpaperState } from "../../modules/wallpaper/types";
import { defineMock } from "./kit";

function svgThumb(a: string, b: string, c: string): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${a}"/><stop offset="55%" stop-color="${b}"/><stop offset="100%" stop-color="${c}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/></svg>`;
	return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const MOCK_THUMBS: Record<string, string> = {
	"C:\\Users\\demo\\Pictures\\Wallpapers\\rose-pine-dusk.png": svgThumb("#191724", "#c4a7e7", "#ebbcba"),
	"C:\\Users\\demo\\Pictures\\Wallpapers\\aurora-lake.jpg": svgThumb("#0f2027", "#2c5364", "#9ccfd8"),
	"C:\\Users\\demo\\Pictures\\Wallpapers\\sunset-ridge.webp": svgThumb("#2a1b3d", "#eb6f92", "#f6c177"),
};

let currentState: WallpaperState = {
	folder: "C:\\Users\\demo\\Pictures\\Wallpapers",
	monitors: [
		{
			id: "\\\\?\\DISPLAY#DEMO1",
			label: "Display 1 · Built-in",
			width: 2560,
			height: 1600,
			primary: true,
			currentWallpaper: "C:\\Users\\demo\\Pictures\\Wallpapers\\rose-pine-dusk.png",
		},
		{
			id: "\\\\?\\DISPLAY#DEMO2",
			label: "Display 2 · Dell U2723QE",
			width: 3840,
			height: 2160,
			primary: false,
			currentWallpaper: "C:\\Users\\demo\\Pictures\\Wallpapers\\aurora-lake.jpg",
		},
	],
	items: Object.keys(MOCK_THUMBS).map((path, i) => ({
		path,
		name: path.split("\\").pop() ?? path,
		ext: path.split(".").pop() ?? "png",
		size: 1_200_000 + i * 350_000,
		modifiedMs: 1_760_000_000_000 + i * 1000,
	})),
	error: null,
};

export const wallpaper = defineMock({
	label: "Wallpaper",
	start() {
		publishLocal(WALLPAPER_PROVIDER, currentState);
	},
	actions: {
		[WALLPAPER_PROVIDER]: {
			thumbnail(payload) {
				const path = typeof payload === "string" ? payload : (payload as { path?: string })?.path;
				return { dataUrl: (path && MOCK_THUMBS[path]) || undefined };
			},
			apply(payload) {
				const { path, monitor } = (payload ?? {}) as { path?: string; monitor?: string };
				if (!path) return null;
				currentState = {
					...currentState,
					monitors: currentState.monitors.map((m) =>
						!monitor || monitor === "all" || m.id === monitor ? { ...m, currentWallpaper: path } : m,
					),
				};
				publishLocal(WALLPAPER_PROVIDER, currentState);
				return null;
			},
			refresh() {
				publishLocal(WALLPAPER_PROVIDER, currentState);
				return null;
			},
		},
	},
});
