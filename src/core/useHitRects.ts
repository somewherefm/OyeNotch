import { useEffect } from "react";
import { command, isTauri } from "./bridge";

const PAD = 6;
/** Stop polling `requestAnimationFrame` once hit rects stay still this long. */
const STILL_MS = 800;

/**
 * Keeps the backend informed about which parts of the transparent window are
 * interactive. Every element marked with `data-hit` counts; while moving or
 * animating it samples every few frames, then sleeps at 0% CPU until a
 * `[data-hit]` element is added/removed, resized, or restyled.
 */
export function useHitRects() {
	useEffect(() => {
		if (!isTauri) return;
		let frame = 0;
		let raf = 0;
		let last = "";
		let lastChangedAt = performance.now();

		const measureAndSend = () => {
			const rects = Array.from(document.querySelectorAll<HTMLElement>("[data-hit]")).map((el) => {
				const r = el.getBoundingClientRect();
				return {
					x: Math.round(r.left - PAD),
					y: Math.round(Math.max(0, r.top - PAD)),
					width: Math.round(r.width + PAD * 2),
					height: Math.round(r.height + PAD * 2),
				};
			});
			const key = JSON.stringify(rects);
			if (key !== last) {
				last = key;
				lastChangedAt = performance.now();
				command("set_hit_rects", { rects });
			}
		};

		const tick = () => {
			raf = 0;
			if (frame++ % 3 === 0) measureAndSend();
			if (performance.now() - lastChangedAt < STILL_MS) {
				raf = requestAnimationFrame(tick);
			}
		};

		const wake = () => {
			lastChangedAt = performance.now();
			if (!raf) {
				frame = 0;
				raf = requestAnimationFrame(tick);
			}
		};

		// Watch only `[data-hit]` elements for size/style animations (Motion springs & drag)
		// so inner animations like the desktop pet never wake the hit-rect loop.
		const resizeObserver = new ResizeObserver(wake);
		const styleObserver = new MutationObserver(wake);
		const tracked = new Set<HTMLElement>();
		const syncTargets = (forceWake = false) => {
			const next = Array.from(document.querySelectorAll<HTMLElement>("[data-hit]"));
			const changed = next.length !== tracked.size || next.some((el) => !tracked.has(el));
			if (!changed && !forceWake) return;
			tracked.clear();
			resizeObserver.disconnect();
			styleObserver.disconnect();
			for (const el of next) {
				tracked.add(el);
				resizeObserver.observe(el);
				styleObserver.observe(el, { attributes: true, attributeFilter: ["style"] });
			}
			wake();
		};

		const treeObserver = new MutationObserver(() => syncTargets(false));
		treeObserver.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["data-hit"],
		});
		window.addEventListener("resize", wake);
		syncTargets(true);

		return () => {
			if (raf) cancelAnimationFrame(raf);
			resizeObserver.disconnect();
			styleObserver.disconnect();
			treeObserver.disconnect();
			window.removeEventListener("resize", wake);
		};
	}, []);
}
