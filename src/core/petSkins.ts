/**
 * Local asset loader for all 26 bundled 256×128 (8×4 grid of 32×32) pixel-art
 * cat sprite sheets: our custom Oyen orange tabby default coat, Rosé Pine coat,
 * plus the 24 upstream `oneko` coats. See `documentation/ABOUT.md` for full artwork credits.
 */
import { DEFAULT_PET_SKIN } from "./petConfig";

export * from "./petConfig";

const sheetModules = import.meta.glob<string>("../assets/pet-skins/*.png", {
	eager: true,
	import: "default",
});

const SKIN_URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(sheetModules)) {
	const match = path.match(/([^/\\]+)\.png$/);
	if (match) SKIN_URLS[match[1]] = url;
}

export function petSkinUrl(skinId: string): string {
	return SKIN_URLS[skinId] ?? SKIN_URLS[DEFAULT_PET_SKIN] ?? "";
}
