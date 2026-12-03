import { PET_POSES, type PetPose, petSettings, petSkinUrl, type SpriteFrame } from "../core/petSkins";
import { useSetting } from "../core/settings";

const SHEET_COLS = 8;
const SHEET_ROWS = 4;

/** Renders a single crisp 32×32 pixel-art frame from a 256×128 coat sheet. */
export function PetSprite({
	skin,
	frame,
	size = 24,
	className,
}: {
	skin: string;
	frame: SpriteFrame;
	size?: number;
	className?: string;
}) {
	const url = petSkinUrl(skin);
	if (!url) return null;
	const [col, row] = frame;
	return (
		<span
			aria-hidden="true"
			className={className}
			style={{
				display: "inline-block",
				width: size,
				height: size,
				backgroundImage: `url(${url})`,
				backgroundRepeat: "no-repeat",
				backgroundSize: `${size * SHEET_COLS}px ${size * SHEET_ROWS}px`,
				backgroundPosition: `${-col * size}px ${-row * size}px`,
				imageRendering: "pixelated",
				pointerEvents: "none",
				flexShrink: 0,
			}}
		/>
	);
}

/**
 * Lightweight desktop pet living inside the idle notch's reserved 24×24 slot.
 * Phase 6 Part A renders the selected coat's idle sitting sprite for visual
 * review before Part B wires the full stepped-frame state machine and reactions.
 */
export function DesktopPet({ pose = "sit", size = 24 }: { pose?: PetPose; size?: number }) {
	const enabled = useSetting(petSettings.enabled);
	const skin = useSetting(petSettings.skin);
	if (!enabled) return null;
	return <PetSprite skin={skin} frame={PET_POSES[pose][0]} size={size} />;
}
