/**
 * Pure geometry and stepping math for the vertical wave wallpaper carousel.
 * Zero browser/Vite dependencies so `bun test` can verify it directly.
 */

/** Minimum item count required for seamless cyclic wrap-around without duplicate visible cards. */
export const WRAP_THRESHOLD = 5;

/** Visible card distance around the centered hero card (`-2..+2`). */
export const VISIBLE_RADIUS = 2;

export interface CarouselCardPose {
	y: number;
	scale: number;
	rotateX: number;
	opacity: number;
	zIndex: number;
	visible: boolean;
}

/** Steps `focused` by `delta` (`+1` next / `-1` previous), wrapping when `total >= WRAP_THRESHOLD`. */
export function stepIndex(current: number, delta: number, total: number): number {
	if (total <= 0) return 0;
	const safe = Math.max(0, Math.min(total - 1, current));
	if (total >= WRAP_THRESHOLD) {
		return (((safe + delta) % total) + total) % total;
	}
	return Math.max(0, Math.min(total - 1, safe + delta));
}

/**
 * Signed distance of `index` from `focused`.
 * Uses shortest circular arc when `total >= WRAP_THRESHOLD` so the vertical
 * wave loops smoothly without jumping.
 */
export function signedOffset(index: number, focused: number, total: number): number {
	if (total <= 0) return 0;
	let diff = index - focused;
	if (total >= WRAP_THRESHOLD) {
		const half = total / 2;
		if (diff > half) diff -= total;
		else if (diff < -half) diff += total;
	}
	return diff;
}

/**
 * Computes the vertical wave transform for a card at `offset` steps from center.
 * Designed for a `304×171` hero card inside a `316px`-tall stage so neither the
 * hero Iris ring nor the `±2` wave cards clip at the edges.
 */
export function cardPose(offset: number): CarouselCardPose {
	const abs = Math.abs(offset);
	const sign = Math.sign(offset);

	if (abs === 0) {
		return { y: 0, scale: 1, rotateX: 0, opacity: 1, zIndex: 30, visible: true };
	}
	if (abs === 1) {
		return {
			y: sign * 60,
			scale: 0.84,
			rotateX: -sign * 13,
			opacity: 0.72,
			zIndex: 20,
			visible: true,
		};
	}
	if (abs === 2) {
		return {
			y: sign * 96,
			scale: 0.68,
			rotateX: -sign * 22,
			opacity: 0.34,
			zIndex: 10,
			visible: true,
		};
	}
	return {
		y: sign * 124,
		scale: 0.56,
		rotateX: -sign * 28,
		opacity: 0,
		zIndex: 0,
		visible: false,
	};
}
