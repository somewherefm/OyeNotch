import { useMemo } from "react";
import { encodeQr } from "../core/qr";

/**
 * Shared crisp SVG QR code component (zero dependencies, ISO/IEC 18004 EC-M).
 * Uses high-contrast Rosé Pine Text (`#e0def4`) quiet zone and Base (`#191724`)
 * modules so phone cameras scan instantly even at compact island sizes.
 */
export function QrCode({ value, size = 124, className }: { value: string; size?: number; className?: string }) {
	const qr = useMemo(() => {
		try {
			return encodeQr(value);
		} catch {
			return null;
		}
	}, [value]);

	if (!qr) return null;

	const quiet = 2;
	const view = qr.size + quiet * 2;
	let path = "";
	for (let r = 0; r < qr.size; r++) {
		for (let c = 0; c < qr.size; c++) {
			if (qr.modules[r * qr.size + c]) {
				path += `M${c + quiet},${r + quiet}h1v1h-1z`;
			}
		}
	}

	return (
		<svg
			width={size}
			height={size}
			viewBox={`0 0 ${view} ${view}`}
			shapeRendering="crispEdges"
			role="img"
			aria-label={`QR code for ${value}`}
			className={className}
		>
			<rect width={view} height={view} rx={1.5} fill="var(--text)" />
			<path d={path} fill="var(--base)" />
		</svg>
	);
}
