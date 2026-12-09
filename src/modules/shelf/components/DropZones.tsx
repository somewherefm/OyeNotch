import { ArchiveIcon, CopyIcon, ExternalLinkIcon, FolderPlusIcon, ImageIcon, SmartphoneIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useProvider } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { type BridgeState, PHONE_BRIDGE_PROVIDER } from "../../phone-bridge/types";
import { availableDropZones, type DragSession, type DropZoneId } from "../dropModel";

interface ZoneMeta {
	icon: ReactNode;
	labelKey:
		| "shelf.zones.shelf"
		| "shelf.zones.convertWebp"
		| "shelf.zones.convertPng"
		| "shelf.zones.convertJpg"
		| "shelf.zones.zip"
		| "shelf.zones.copyPath"
		| "shelf.zones.openWith"
		| "shelf.zones.sendPhone";
	accent: string;
}

const ZONE_META: Record<DropZoneId, ZoneMeta> = {
	shelf: {
		icon: <FolderPlusIcon size={18} />,
		labelKey: "shelf.zones.shelf",
		accent: "#9ccfd8", // Foam
	},
	"convert-webp": {
		icon: <ImageIcon size={18} />,
		labelKey: "shelf.zones.convertWebp",
		accent: "#c4a7e7", // Iris
	},
	"convert-png": {
		icon: <ImageIcon size={18} />,
		labelKey: "shelf.zones.convertPng",
		accent: "#ebbcba", // Rose
	},
	"convert-jpg": {
		icon: <ImageIcon size={18} />,
		labelKey: "shelf.zones.convertJpg",
		accent: "#f6c177", // Gold
	},
	zip: {
		icon: <ArchiveIcon size={18} />,
		labelKey: "shelf.zones.zip",
		accent: "#f6c177", // Gold
	},
	"copy-path": {
		icon: <CopyIcon size={18} />,
		labelKey: "shelf.zones.copyPath",
		accent: "#c4a7e7", // Iris
	},
	"open-with": {
		icon: <ExternalLinkIcon size={18} />,
		labelKey: "shelf.zones.openWith",
		accent: "#ebbcba", // Rose
	},
	"send-phone": {
		icon: <SmartphoneIcon size={18} />,
		labelKey: "shelf.zones.sendPhone",
		accent: "#9ccfd8", // Foam
	},
};

/**
 * File-type-aware Rosé Pine drop-zone grid shown while dragging files over the
 * notch. Highlights the tile under the live OLE cursor `(x, y)`.
 */
export function DropZones({ session }: { session: DragSession }) {
	const t = useT();
	const bridge = useProvider<BridgeState>(PHONE_BRIDGE_PROVIDER);
	const zones = availableDropZones(session.paths, {
		hasDir: session.hasDir,
		bridgeRunning: bridge?.running === true,
		actionZonesEnabled: true,
	});
	const activeZone: DropZoneId = session.hoveredZone ?? "shelf";

	return (
		<div className="flex h-full flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="min-w-0 truncate text-[12px] font-semibold text-text">
					{t(session.paths.length === 1 ? "shelf.zones.headerOne" : "shelf.zones.headerMany", {
						n: session.paths.length,
					})}
				</span>
				<span className="min-w-0 truncate text-[11px] text-text-dim">{t("shelf.zones.safeNote")}</span>
			</div>

			<div className="grid min-h-0 flex-1 grid-cols-3 gap-2 overflow-y-auto [scrollbar-width:none]">
				{zones.map((id) => {
					const meta = ZONE_META[id];
					const hovered = activeZone === id;
					return (
						<div
							key={id}
							data-drop-zone={id}
							className={cn(
								"flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-card px-2 py-2.5 text-center transition-[transform,background,box-shadow] duration-150 motion-reduce:transform-none motion-reduce:transition-none",
								hovered
									? "scale-[1.02] bg-white/10 shadow-[inset_0_0_0_2px_var(--zone-accent)]"
									: "shadow-[inset_0_0_0_1px_var(--hairline)]",
							)}
							style={{ "--zone-accent": meta.accent } as React.CSSProperties}
						>
							<span
								className="grid size-8 place-items-center rounded-xl"
								style={{
									color: meta.accent,
									background: `color-mix(in srgb, ${meta.accent} ${hovered ? 26 : 16}%, transparent)`,
								}}
							>
								{meta.icon}
							</span>
							<span className="max-w-full min-w-0 truncate text-[12px] font-bold text-text">{t(meta.labelKey)}</span>
						</div>
					);
				})}
			</div>
		</div>
	);
}
