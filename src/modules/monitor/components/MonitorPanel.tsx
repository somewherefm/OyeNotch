import { type ReactNode, useEffect } from "react";
import { SectionLabel } from "../../../components/ui/text";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useLocale, useT } from "../../../core/i18n";
import { DISK_GOLD, levelColor, MONITOR_PROVIDER, type MonitorState, NETWORK_BLUE, tempColor } from "../types";
import { Sparkline } from "./Sparkline";

const GIB = 1024 ** 3;

export function formatGb(bytes: number, locale: string) {
	const gb = bytes / GIB;
	return `${new Intl.NumberFormat(locale, { maximumFractionDigits: gb >= 10 ? 0 : 1 }).format(gb)} GB`;
}

export function formatRate(bytesPerSec: number, locale: string) {
	const units = ["B/s", "KB/s", "MB/s", "GB/s"];
	let v = bytesPerSec;
	let u = 0;
	while (v >= 1000 && u < units.length - 1) {
		v /= 1024;
		u++;
	}
	return `${new Intl.NumberFormat(locale, { maximumFractionDigits: v >= 100 || u === 0 ? 0 : 1 }).format(v)} ${units[u]}`;
}

/** CPU, memory, GPU (with VRAM), disk I/O and network, each with its last minute. */
export function MonitorPanel({ state }: { state: MonitorState | undefined }) {
	const t = useT();
	const locale = useLocale();

	// While the panel is open the backend publishes every sample.
	useEffect(() => {
		providerAction(MONITOR_PROVIDER, "watch", true);
		return () => void providerAction(MONITOR_PROVIDER, "watch", false);
	}, []);

	if (!state || (state.cpu == null && state.memoryUsed == null)) {
		return <div className="grid h-full place-items-center text-[13px] text-text-dim">{t("monitor.loading")}</div>;
	}

	const memory = state.memoryUsed != null && state.memoryTotal ? (state.memoryUsed / state.memoryTotal) * 100 : null;
	const percent = (v: number | null) => (v == null ? "—" : `${Math.round(v)}%`);
	const gpuDetail =
		state.gpu == null
			? t("monitor.unavailable")
			: state.gpuMemoryUsed != null && state.gpuMemoryUsed > 0
				? t("monitor.vram", { used: formatGb(state.gpuMemoryUsed, locale) })
				: "";

	return (
		<div className="grid h-full grid-cols-5 gap-2">
			<Tile
				label={t("monitor.cpu")}
				badge={
					state.tempC != null ? (
						<span className="text-[10.5px] font-bold tabular-nums" style={{ color: tempColor(state.tempC) }}>
							{Math.round(state.tempC)}°C
						</span>
					) : undefined
				}
				value={percent(state.cpu)}
				detail={t("monitor.threads", { n: state.cores })}
				color={levelColor(state.cpu ?? 0)}
				chart={<Sparkline values={state.history.cpu} color={levelColor(state.cpu ?? 0)} max={100} />}
			/>
			<Tile
				label={t("monitor.memory")}
				value={percent(memory)}
				detail={
					state.memoryUsed != null && state.memoryTotal != null
						? t("monitor.memoryDetail", {
								used: formatGb(state.memoryUsed, locale),
								total: formatGb(state.memoryTotal, locale),
							})
						: ""
				}
				color={levelColor(memory ?? 0)}
				chart={<Sparkline values={state.history.memory} color={levelColor(memory ?? 0)} max={100} />}
			/>
			<Tile
				label={t("monitor.gpu")}
				value={percent(state.gpu)}
				detail={gpuDetail}
				color={levelColor(state.gpu ?? 0)}
				chart={<Sparkline values={state.history.gpu} color={levelColor(state.gpu ?? 0)} max={100} />}
			/>
			<Tile
				label={t("monitor.disk")}
				value={`${t("common.monitorRead")} ${formatRate(state.diskRead ?? 0, locale)}`}
				detail={`${t("common.monitorWrite")} ${formatRate(state.diskWrite ?? 0, locale)}`}
				color={DISK_GOLD}
				small
				chart={<Sparkline values={state.history.disk ?? []} color={DISK_GOLD} />}
			/>
			<Tile
				label={t("monitor.network")}
				value={`↓ ${formatRate(state.down ?? 0, locale)}`}
				detail={`↑ ${formatRate(state.up ?? 0, locale)}`}
				color={NETWORK_BLUE}
				small
				chart={<Sparkline values={state.history.down} color={NETWORK_BLUE} />}
			/>
		</div>
	);
}

function Tile({
	label,
	badge,
	value,
	detail,
	color,
	chart,
	small,
}: {
	label: string;
	badge?: ReactNode;
	value: string;
	detail: string;
	color: string;
	chart: ReactNode;
	small?: boolean;
}) {
	return (
		<div className="flex min-w-0 flex-col rounded-[14px] bg-card px-2.5 pt-2 pb-1.5 shadow-[inset_0_0_0_1px_var(--hairline)]">
			<div className="flex items-center justify-between gap-1">
				<SectionLabel size="sm">{label}</SectionLabel>
				{badge}
			</div>
			<span
				className={cn(
					"mt-0.5 truncate text-[21px]/[1.15] font-bold whitespace-nowrap tabular-nums",
					small && "text-[13.5px]/[1.75]",
				)}
				style={{ color }}
			>
				{value}
			</span>
			<span className="min-h-[14px] truncate text-[10.5px] text-text-dim tabular-nums">{detail || "\u00a0"}</span>
			{chart}
		</div>
	);
}
