/**
 * Pure configuration, pose frame map, skin catalog, and settings definitions
 * for the desktop pet (kept free of Vite-only `import.meta.glob` so unit tests
 * under `bun test` can import it directly).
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
	yawn: [
		[3, 2],
		[3, 3],
	],
	sleep: [
		[2, 0],
		[2, 1],
	],
	happy: [
		[4, 1],
		[2, 3],
	],
	working: [
		[3, 0],
		[3, 1],
	],
	typing: [
		[2, 2],
		[2, 3],
	],
	walkLeft: [
		[4, 2],
		[4, 3],
	],
	walkRight: [
		[3, 0],
		[3, 1],
	],
	scratchLeft: [
		[4, 0],
		[4, 1],
	],
	scratchRight: [
		[2, 2],
		[2, 3],
	],
	curious: [
		[4, 0],
		[3, 3],
		[2, 2],
		[3, 3],
	],
	shocked: [[7, 3]],
	angry: [
		[4, 0],
		[4, 1],
	],
	sad: [[3, 2]],
} as const satisfies Record<string, readonly SpriteFrame[]>;

export type PetPose = keyof typeof PET_POSES;

export const PET_SKINS: readonly PetSkin[] = [
	{ id: "oyen", name: "Oyen", description: "Warm orange tabby fur, cream paws, foam Zz and gold sparks" },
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

export const DEFAULT_PET_SKIN = "oyen";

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
	sleepAfterMinutes: {
		key: "pet.sleepAfterMinutes",
		label: "pet.sleepAfter.label",
		description: "pet.sleepAfter.desc",
		default: 5,
	} satisfies SettingDef<number>,
	bubbles: {
		key: "pet.bubbles",
		label: "pet.bubbles.label",
		description: "pet.bubbles.desc",
		default: true,
	} satisfies SettingDef<boolean>,
	customMessages: {
		key: "pet.customMessages",
		label: "pet.customMessages.label",
		description: "pet.customMessages.desc",
		default: "" as string,
	} satisfies SettingDef<string>,
};
