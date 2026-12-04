import { providerAction } from "../../core/bridge";
import { SHELF_PROVIDER } from "./actions";

export type ConvertFormat = "webp" | "png" | "jpg";

const MIME: Record<ConvertFormat, string> = {
	webp: "image/webp",
	png: "image/png",
	jpg: "image/jpeg",
};

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(new Error("failed to encode blob"));
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			const idx = res.indexOf(",");
			resolve(idx >= 0 ? res.slice(idx + 1) : res);
		};
		reader.readAsDataURL(blob);
	});
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) resolve(blob);
				else reject(new Error(`canvas failed to encode ${mime}`));
			},
			mime,
			quality,
		);
	});
}

/**
 * Converts one or more local images using WebView2's native `<canvas>`
 * (`createImageBitmap` + `toBlob`), then asks Rust to write a non-clashing
 * sibling file (`photo.webp` / `photo (1).webp`). Zero extra dependencies.
 */
export async function convertImagesOnCanvas(
	paths: string[],
	format: ConvertFormat,
	qualityPercent: number,
): Promise<void> {
	const quality = Math.max(0.01, Math.min(1, (Number.isFinite(qualityPercent) ? qualityPercent : 92) / 100));
	const mime = MIME[format];

	for (const sourcePath of paths) {
		const res = (await providerAction(SHELF_PROVIDER, "read_image", sourcePath)) as { dataUrl?: string } | null;
		if (!res?.dataUrl) continue;

		const fetched = await fetch(res.dataUrl);
		const srcBlob = await fetched.blob();
		const bitmap = await createImageBitmap(srcBlob);
		try {
			const canvas = document.createElement("canvas");
			canvas.width = bitmap.width;
			canvas.height = bitmap.height;
			const ctx = canvas.getContext("2d");
			if (!ctx) continue;

			// JPG has no alpha channel: composite over clean white instead of black.
			if (format === "jpg") {
				ctx.fillStyle = "#ffffff";
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			ctx.drawImage(bitmap, 0, 0);

			const outBlob = await canvasToBlob(canvas, mime, quality);
			const dataBase64 = await blobToBase64(outBlob);
			await providerAction(SHELF_PROVIDER, "write_converted", {
				sourcePath,
				format,
				dataBase64,
			});
		} finally {
			bitmap.close();
		}
	}
}
