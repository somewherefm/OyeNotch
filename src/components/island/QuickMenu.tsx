import { SettingsIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { command } from "../../core/bridge";
import { useT } from "../../core/i18n";

/**
 * Approved Alternative B collapsed right-click popover: contains ONLY
 * "Open Settings" with its own `data-hit` rect so `useHitRects` tracks it
 * automatically and clicks never fall through or trigger `press-outside`.
 */
export function QuickMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
	const t = useT();

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [open, onClose]);

	return (
		<AnimatePresence>
			{open && (
				<motion.div
					role="menu"
					data-hit
					data-no-drag
					className="pointer-events-auto absolute top-full left-1/2 z-50 mt-2 -translate-x-1/2 rounded-xl bg-[color-mix(in_srgb,var(--base)_96%,transparent)] p-1 shadow-[0_12px_28px_-6px_rgba(0,0,0,0.85),inset_0_0_0_1px_var(--hairline)] backdrop-blur-md"
					initial={{ opacity: 0, y: -6, scale: 0.94 }}
					animate={{ opacity: 1, y: 0, scale: 1 }}
					exit={{ opacity: 0, y: -4, scale: 0.95 }}
					transition={{ duration: 0.16, ease: "easeOut" }}
					onPointerDown={(e) => e.stopPropagation()}
					onClick={(e) => e.stopPropagation()}
					onContextMenu={(e) => {
						e.preventDefault();
						e.stopPropagation();
					}}
				>
					<button
						type="button"
						role="menuitem"
						className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-text transition-colors duration-150 hover:bg-accent/18 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
						onClick={() => {
							onClose();
							void command("open_settings");
						}}
					>
						<SettingsIcon size={13} className="text-accent" />
						<span>{t("gestures.quickMenu.openSettings")}</span>
					</button>
				</motion.div>
			)}
		</AnimatePresence>
	);
}
