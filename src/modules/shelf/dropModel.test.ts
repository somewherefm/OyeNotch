import { describe, expect, it } from "bun:test";
import { availableDropZones, isConvertibleImagePath } from "./dropModel";

describe("shelf dropModel", () => {
	it("detects convertible image extensions cleanly", () => {
		expect(isConvertibleImagePath("C:\\pics\\photo.PNG")).toBe(true);
		expect(isConvertibleImagePath("C:\\pics\\shot.webp")).toBe(true);
		expect(isConvertibleImagePath("C:\\pics\\photo.jpeg")).toBe(true);
		expect(isConvertibleImagePath("C:\\docs\\notes.pdf")).toBe(false);
		expect(isConvertibleImagePath("C:\\folder")).toBe(false);
	});

	it("returns shelf-only when actionZones setting is disabled", () => {
		expect(
			availableDropZones(["C:\\a.png", "C:\\b.png"], {
				hasDir: false,
				bridgeRunning: true,
				actionZonesEnabled: false,
			}),
		).toEqual(["shelf"]);
	});

	it("shows image convert formats (skipping identical source format) + open-with for a single PNG", () => {
		const zones = availableDropZones(["C:\\a.png"], {
			hasDir: false,
			bridgeRunning: false,
			actionZonesEnabled: true,
		});
		expect(zones).toEqual(["shelf", "convert-webp", "convert-jpg", "copy-path", "open-with"]);
	});

	it("shows zip for multiple files or folders, and send-phone only when Phone Bridge is running", () => {
		const multiNoBridge = availableDropZones(["C:\\a.txt", "C:\\b.pdf"], {
			hasDir: false,
			bridgeRunning: false,
			actionZonesEnabled: true,
		});
		expect(multiNoBridge).toEqual(["shelf", "zip", "copy-path"]);

		const folderWithBridge = availableDropZones(["C:\\project"], {
			hasDir: true,
			bridgeRunning: true,
			actionZonesEnabled: true,
		});
		expect(folderWithBridge).toEqual(["shelf", "zip", "copy-path", "send-phone"]);
	});
});
