import type { CSSProperties } from "react";
import { tv } from "tailwind-variants";
import { type Appearance, rimBackground } from "../../core/appearance";

/** A gradient ring masked to the border, inside the parent's rounded shape. */
const rim = tv({
	base: "pointer-events-none absolute inset-0 z-2 rounded-[inherit] bg-(image:--rim-bg) p-(--rim-w) [mask-image:linear-gradient(#000_0_0),linear-gradient(#000_0_0)] [mask-clip:content-box,border-box] [mask-composite:exclude]",
	variants: {
		classic: { true: "bg-white/9" },
		animated: { true: "animate-rim-spin" },
		/** Top-attached notch: exclude the top screen edge so only left/bottom/right draw. */
		notch: { true: "pt-0" },
	},
});

/** The ring itself: a gradient `background`, or a faint hairline without one. */
export function RimRing({
	background,
	width,
	animate,
	notch,
	earFade = 0,
}: {
	background: string | undefined;
	width: number;
	animate?: boolean;
	notch?: boolean;
	/** Softly tapers the notch's vertical rim across the top ear height so it meets concave ears cleanly. */
	earFade?: number;
}) {
	const ring = (
		<span
			className={rim({ classic: !background, animated: !!background && animate, notch })}
			style={{ "--rim-bg": background, "--rim-w": `${width}px` } as CSSProperties}
		/>
	);
	if (!notch || earFade <= 0) return ring;
	return (
		<span
			className="pointer-events-none absolute inset-0 z-2 rounded-[inherit]"
			style={{ maskImage: `linear-gradient(to bottom, transparent 0px, #000 ${earFade}px)` }}
		>
			{ring}
		</span>
	);
}

/** The animated gradient rim (or classic hairline) for both Dynamic Notch and Windows Island styles. */
export function Rim({ look, notch, earFade }: { look: Appearance; notch?: boolean; earFade?: number }) {
	const background = rimBackground(look.rim);
	return (
		<RimRing
			background={background}
			width={background ? look.thickness : 1}
			animate={look.animate}
			notch={notch}
			earFade={earFade}
		/>
	);
}

/** A soft shadow paired with a halo in the rim's middle color, when glow is turned on. */
export function glowStyle(look: Appearance, big: boolean): CSSProperties | undefined {
	if (!look.glow || !look.rim.length) return undefined;
	const color = look.rim[Math.floor(look.rim.length / 2)];
	return {
		boxShadow: big
			? `0 0 22px -4px ${color}88, 0 24px 56px -16px color-mix(in srgb, var(--base) 88%, #000), inset 0 -1px 0 rgba(255, 255, 255, 0.08)`
			: `0 0 14px -4px ${color}77, 0 10px 24px -12px color-mix(in srgb, var(--base) 55%, #000)`,
	};
}
