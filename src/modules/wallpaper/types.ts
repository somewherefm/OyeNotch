export const WALLPAPER_PROVIDER = "wallpaper";

export interface WallpaperMonitor {
	id: string;
	label: string;
	width: number;
	height: number;
	primary: boolean;
	currentWallpaper?: string | null;
}

export interface WallpaperItem {
	path: string;
	name: string;
	ext: string;
	size: number;
	modifiedMs: number;
}

export interface WallpaperState {
	folder?: string | null;
	monitors: WallpaperMonitor[];
	items: WallpaperItem[];
	error?: string | null;
}
