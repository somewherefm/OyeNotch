/**
 * Local catalog of all 25 bundled 256×128 (8×4 grid of 32×32) pixel-art cat
 * sprite sheets: our custom Rosé Pine default coat plus the 24 upstream `oneko`
 * coats. See `documentation/ABOUT.md` for full artwork credits.
 */
import type { SettingDef } from "./settings";

export interface PetSkin {
	id: string;
	name: string;
	description: string;
}

/** Frame coordinates `[col, row]` in the 8×4 grid (0-indexed from top-left). */
export type SpriteFrame = readonly [col: number, row: number];

export const PET_POSES = {
	sit: [[3, 3]],
	alert: [[7, 3]],
	groom: [
		[5, 0],
		[6, 0],
		[7, 0],
	],
	yawn: [[3, 2]],
	sleep: [
		[2, 0],
		[2, 1],
	],
	happy: [
		[6, 3],
		[7, 2],
	],
	working: [
		[3, 0],
		[3, 1],
	],
} as const satisfies Record<string, readonly SpriteFrame[]>;

export type PetPose = keyof typeof PET_POSES;

export const PET_SKINS: readonly PetSkin[] = [
	{ id: "rosepine", name: "Rosé Pine", description: "Iris fur, warm rose paws, foam Zz and gold sparks" },
	{ id: "classic", name: "Classic", description: "The little cat that started it all" },
	{ id: "black", name: "Black", description: "A tiny midnight shadow" },
	{ id: "gray", name: "Gray", description: "Soft fur, softer footsteps" },
	{ id: "calico", name: "Calico", description: "A patchwork of mischief" },
	{ id: "tora", name: "Tora", description: "A little tiger at heart" },
	{ id: "catppuccin", name: "Catppuccin", description: "A warm cup of cat" },
	{ id: "ghost", name: "Ghost", description: "A pleasantly spooky companion" },
	{ id: "silver", name: "Silver", description: "Moonlight on little paws" },
	{ id: "spirit", name: "Spirit", description: "A curious little daydream" },
	{ id: "valentine", name: "Valentine", description: "Wears a heart on every paw" },
	{ id: "maia", name: "Maia", description: "Small paws, big personality" },
	{ id: "vaporwave", name: "Vaporwave", description: "Dreaming in pink and purple" },
	{ id: "ginger", name: "Ginger", description: "Marmalade fur and a cream-colored chest" },
	{ id: "sage", name: "Sage", description: "A little garden companion" },
	{ id: "siamese", name: "Siamese", description: "Chocolate points and bright blue eyes" },
	{ id: "strawberry-milk", name: "Strawberry Milk", description: "Soft pink with a splash of cream" },
	{ id: "blue-frost", name: "Blue Frost", description: "Snowy paws and an icy blue coat" },
	{ id: "lavender", name: "Lavender", description: "Lilac fur and a little daydream" },
	{ id: "tuxedo", name: "Tuxedo", description: "Dressed up in a white bib and socks" },
	{ id: "peach", name: "Peach", description: "Apricot fur with a touch of vanilla" },
	{ id: "honey", name: "Honey", description: "Golden fur and a sunny disposition" },
	{ id: "mocha", name: "Mocha", description: "Cocoa fur with a splash of milk" },
	{ id: "mint", name: "Mint", description: "Fresh turquoise and snowy little paws" },
	{ id: "midnight-blue", name: "Midnight Blue", description: "Navy fur with a silver lining" },
] as const;

export const DEFAULT_PET_SKIN = "rosepine";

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

export const petSettings = {
	enabled: {
		key: "pet.enabled",
		label: "pet.enabled.label",
		description: "pet.enabled.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	skin: {
		key: "pet.skin",
		label: "pet.skin.label",
		description: "pet.skin.desc",
		default: DEFAULT_PET_SKIN as string,
	} satisfies SettingDef<string>,
};
