import {
	BatteryChargingIcon,
	BatteryIcon,
	BellOffIcon,
	BluetoothIcon,
	CoffeeIcon,
	SunIcon,
	Volume2Icon,
	VolumeXIcon,
	WifiIcon,
} from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { setSetting, useSettings } from "../../../core/settings";
import { type ControlCenterState, ccAction, type PowerMode, QUIET_MODE_KEY } from "../types";

/**
 * Compact macOS-style Control Center in Rosé Pine:
 * - Left: Vertical Brightness & Volume pill sliders
 * - Right: 3×2 quick-toggle tile grid (Wi-Fi, Bluetooth, Keep Awake, Focus, Mute, Battery)
 * - Bottom: Full-width Quiet | Balanced | Performance power/thermal mode bar
 */
export function ControlCenterPanel({ state }: { state: ControlCenterState | undefined }) {
	const t = useT();
	const settings = useSettings();
	const quietMode = settings[QUIET_MODE_KEY] === true;

	useEffect(() => {
		void ccAction("watch", true);
		return () => void ccAction("watch", false);
	}, []);

	const wifiAvailable = state?.wifiAvailable ?? false;
	const wifiOn = state?.wifiOn ?? false;
	const btAvailable = state?.bluetoothAvailable ?? false;
	const btOn = state?.bluetoothOn ?? false;
	const keepAwake = state?.keepAwake ?? false;
	const powerMode: PowerMode = state?.powerMode ?? "balanced";
	const brightness = state?.brightness ?? null;
	const volume = state?.volume ?? 0.5;
	const muted = state?.muted ?? false;
	const batteryPct = state?.batteryPercent ?? null;
	const batteryPlugged = state?.batteryPlugged ?? false;

	const modes: { id: PowerMode; label: string }[] = [
		{ id: "quiet", label: t("controlCenter.power.quiet") },
		{ id: "balanced", label: t("controlCenter.power.balanced") },
		{ id: "performance", label: t("controlCenter.power.performance") },
	];

	return (
		<div className="flex h-full flex-col gap-2.5" data-no-drag onClick={(e) => e.stopPropagation()}>
			{/* Main row: vertical sliders (left) + 3×2 tile grid (right) */}
			<div className="flex min-h-0 flex-1 gap-2.5">
				{/* Vertical Brightness & Volume sliders */}
				<div className="flex shrink-0 gap-2">
					{brightness !== null && (
						<VerticalPillSlider
							title={t("controlCenter.brightness")}
							value={brightness / 100}
							fillColor="#f6c177"
							icon={<SunIcon size={17} />}
							onChange={(v) => void ccAction("setBrightness", Math.round(v * 100))}
						/>
					)}
					<VerticalPillSlider
						title={t("controlCenter.sound")}
						value={muted ? 0 : volume}
						fillColor="#e0def4"
						icon={muted || volume <= 0.005 ? <VolumeXIcon size={17} /> : <Volume2Icon size={17} />}
						onChange={(v) => void ccAction("setVolume", { level: v, muted: v <= 0.005 })}
					/>
				</div>

				{/* 3×2 Bento Tiles */}
				<div className="grid min-w-0 flex-1 grid-cols-3 grid-rows-2 gap-2">
					<BentoTile
						icon={<WifiIcon size={14} />}
						title={t("controlCenter.wifi")}
						subtitle={
							!wifiAvailable ? t("controlCenter.unavailable") : wifiOn ? t("controlCenter.on") : t("controlCenter.off")
						}
						active={wifiAvailable && wifiOn}
						disabled={!wifiAvailable}
						tileClass="bg-[#9ccfd8]/16 border-[#9ccfd8]/28"
						iconClass="bg-[#9ccfd8] text-[#191724]"
						onClick={() => void ccAction("setWifi", !wifiOn)}
						onContextMenu={() => void ccAction("openSettings", "wifi")}
					/>
					<BentoTile
						icon={<BluetoothIcon size={14} />}
						title={t("controlCenter.bluetooth")}
						subtitle={
							!btAvailable ? t("controlCenter.unavailable") : btOn ? t("controlCenter.on") : t("controlCenter.off")
						}
						active={btAvailable && btOn}
						disabled={!btAvailable}
						tileClass="bg-[#c4a7e7]/16 border-[#c4a7e7]/28"
						iconClass="bg-[#c4a7e7] text-[#191724]"
						onClick={() => void ccAction("setBluetooth", !btOn)}
						onContextMenu={() => void ccAction("openSettings", "bluetooth")}
					/>
					<BentoTile
						icon={<CoffeeIcon size={14} />}
						title={t("controlCenter.keepAwake")}
						subtitle={keepAwake ? t("controlCenter.on") : t("controlCenter.off")}
						active={keepAwake}
						tileClass="bg-[#f6c177]/16 border-[#f6c177]/28"
						iconClass="bg-[#f6c177] text-[#191724]"
						onClick={() => void ccAction("setKeepAwake", !keepAwake)}
					/>
					<BentoTile
						icon={<BellOffIcon size={14} />}
						title={t("controlCenter.quietMode")}
						subtitle={quietMode ? t("controlCenter.on") : t("controlCenter.off")}
						active={quietMode}
						tileClass="bg-[#c4a7e7]/16 border-[#c4a7e7]/28"
						iconClass="bg-[#c4a7e7] text-[#191724]"
						onClick={() => setSetting(QUIET_MODE_KEY, !quietMode)}
					/>
					<BentoTile
						icon={muted ? <VolumeXIcon size={14} /> : <Volume2Icon size={14} />}
						title={t("controlCenter.mute")}
						subtitle={muted ? t("controlCenter.muted") : t("controlCenter.soundOn")}
						active={muted}
						tileClass="bg-[#eb6f92]/16 border-[#eb6f92]/28"
						iconClass="bg-[#eb6f92] text-[#191724]"
						onClick={() => void ccAction("setVolume", { muted: !muted })}
						onContextMenu={() => void ccAction("openSettings", "sound")}
					/>
					<BentoTile
						icon={batteryPlugged ? <BatteryChargingIcon size={14} /> : <BatteryIcon size={14} />}
						title={batteryPct != null ? `${batteryPct}%` : t("controlCenter.power.settings")}
						subtitle={
							batteryPct == null
								? t("controlCenter.acPower")
								: batteryPlugged
									? t("controlCenter.pluggedIn")
									: t("controlCenter.onBattery")
						}
						active={batteryPlugged}
						tileClass="bg-[#30d158]/14 border-[#30d158]/24"
						iconClass="bg-[#30d158]/24 text-[#30d158]"
						onClick={() => void ccAction("openSettings", "power")}
					/>
				</div>
			</div>

			{/* Bottom full-width 3-segment Thermal / Power Mode bar */}
			<div className="grid h-9 shrink-0 grid-cols-3 gap-1 rounded-full border border-white/8 bg-white/6 p-1">
				{modes.map((m) => {
					const selected = powerMode === m.id;
					return (
						<button
							key={m.id}
							type="button"
							onClick={() => void ccAction("setPowerMode", m.id)}
							className={cn(
								"cursor-pointer rounded-full text-[12px] font-bold transition-colors",
								selected ? "bg-[#e0def4] text-[#191724] shadow-sm" : "text-text-dim hover:bg-white/6 hover:text-text",
							)}
						>
							{m.label}
						</button>
					);
				})}
			</div>
		</div>
	);
}

function VerticalPillSlider({
	title,
	value,
	fillColor,
	icon,
	onChange,
}: {
	title: string;
	value: number;
	fillColor: string;
	icon: ReactNode;
	onChange: (value: number) => void;
}) {
	const island = useIsland();
	const trackRef = useRef<HTMLDivElement>(null);
	const [draft, setDraft] = useState<number | null>(null);
	const lastSent = useRef(0);
	const display = draft ?? value;

	const ratioFromEvent = (e: PointerEvent<HTMLDivElement>) => {
		const rect = trackRef.current?.getBoundingClientRect();
		if (!rect || rect.height <= 0) return value;
		return Math.max(0, Math.min(1, (rect.bottom - e.clientY) / rect.height));
	};

	const commit = (v: number, force = false) => {
		setDraft(v);
		const now = performance.now();
		if (force || now - lastSent.current >= 45) {
			lastSent.current = now;
			onChange(v);
		}
	};

	return (
		<div
			ref={trackRef}
			title={title}
			className="relative flex h-full w-16 cursor-ns-resize flex-col items-center justify-between overflow-hidden rounded-[22px] border border-white/10 bg-white/8 py-2.5 select-none"
			onPointerDown={(e) => {
				e.currentTarget.setPointerCapture(e.pointerId);
				island.keepOpen(true, "cc-slider");
				commit(ratioFromEvent(e), true);
			}}
			onPointerMove={(e) => {
				if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
				commit(ratioFromEvent(e));
			}}
			onPointerUp={(e) => {
				if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
				commit(ratioFromEvent(e), true);
				setDraft(null);
				island.keepOpen(false, "cc-slider");
			}}
			onLostPointerCapture={() => {
				setDraft(null);
				island.keepOpen(false, "cc-slider");
			}}
		>
			{/* Fill rising from bottom */}
			<div
				className="pointer-events-none absolute inset-x-0 bottom-0 transition-[height] duration-75"
				style={{
					height: `${Math.max(display * 100, 0)}%`,
					backgroundColor: fillColor,
				}}
			/>

			<span
				className={cn(
					"pointer-events-none relative z-10 text-[12px] font-bold tabular-nums",
					display > 0.8 ? "text-[#191724]" : "text-text",
				)}
			>
				{Math.round(display * 100)}%
			</span>

			<span className={cn("pointer-events-none relative z-10", display > 0.16 ? "text-[#191724]" : "text-text-dim")}>
				{icon}
			</span>
		</div>
	);
}

function BentoTile({
	icon,
	title,
	subtitle,
	active,
	disabled,
	tileClass,
	iconClass,
	onClick,
	onContextMenu,
}: {
	icon: ReactNode;
	title: string;
	subtitle: string;
	active: boolean;
	disabled?: boolean;
	tileClass: string;
	iconClass: string;
	onClick: () => void;
	onContextMenu?: () => void;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			onContextMenu={(e) => {
				if (!onContextMenu) return;
				e.preventDefault();
				onContextMenu();
			}}
			className={cn(
				"flex min-w-0 cursor-pointer flex-col justify-between rounded-[16px] border px-2.5 py-2 text-left transition-colors disabled:cursor-default disabled:opacity-45",
				active ? tileClass : "border-white/8 bg-white/6 hover:bg-white/10",
			)}
		>
			<span
				className={cn(
					"grid size-7 place-items-center rounded-full transition-colors",
					active ? iconClass : "bg-white/10 text-text-dim",
				)}
			>
				{icon}
			</span>
			<div className="flex min-w-0 flex-col leading-tight">
				<span className="truncate text-[12px] font-bold text-text">{title}</span>
				<span className="truncate text-[10.5px] text-text-dim">{subtitle}</span>
			</div>
		</button>
	);
}
