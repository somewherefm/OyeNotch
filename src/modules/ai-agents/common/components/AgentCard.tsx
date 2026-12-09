import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { SectionLabel } from "../../../../components/ui/text";
import { command } from "../../../../core/bridge";
import { cn } from "../../../../core/cn";
import { useLocale, useT } from "../../../../core/i18n";
import { formatTokens } from "../format";
import type { AgentDefinition, AgentSnapshot } from "../types";
import { LimitBar } from "./LimitBar";

const LIMITS_REFRESH_MS = 2 * 60_000;

/** Antigravity summary: Desktop plan quota on the left, today's CLI tokens on the right. */
export function AgentCard({ agent, snapshot, now }: { agent: AgentDefinition; snapshot: AgentSnapshot; now: number }) {
	const tr = useT();
	const locale = useLocale();
	const t = snapshot.tokensToday;
	const total = t ? formatTokens(t.input + t.output + t.cacheRead + t.cacheWrite) : "--";
	const responses = t?.messages;

	// The card is only mounted while the panel is visible.
	const { refreshLimits } = snapshot;
	useEffect(() => {
		if (!refreshLimits) return;
		refreshLimits();
		const id = setInterval(refreshLimits, LIMITS_REFRESH_MS);
		return () => clearInterval(id);
	}, [refreshLimits]);

	const staleLabel =
		snapshot.quotaStale && snapshot.quotaUpdatedAt != null
			? tr("antigravity.staleAsOf", { time: formatAsOfTime(snapshot.quotaUpdatedAt, now, locale) })
			: null;

	return (
		<div className="grid grid-cols-[1.35fr_1fr] gap-3" style={{ "--agent": agent.color } as React.CSSProperties}>
			<div className="flex flex-col gap-2.5 rounded-[20px] bg-card px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--hairline)]">
				<div className="flex items-center gap-2 text-(--agent)">
					<agent.Icon size={18} />
					<span className="text-[15px] font-[650] text-text">{agent.name}</span>
					{staleLabel && (
						<span className="rounded-full bg-warn/15 px-2 py-0.5 text-[10.5px] font-semibold text-warn tabular-nums">
							{staleLabel}
						</span>
					)}
					{snapshot.model && (
						<span
							className="ml-auto max-w-36 truncate rounded-full bg-[color-mix(in_srgb,var(--agent)_18%,transparent)] px-2 py-0.5 text-[11px] font-[650] text-(--agent)"
							title={snapshot.model}
						>
							{snapshot.model}
						</span>
					)}
				</div>
				{snapshot.limits.length && (!snapshot.quotaStale || staleLabel) ? (
					<button
						type="button"
						className="-m-1.5 flex w-[calc(100%+12px)] flex-col gap-2 rounded-[10px] p-1.5 text-left transition-[background] duration-200 enabled:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default"
						disabled={!agent.usageUrl}
						aria-label={`${agent.name}: ${snapshot.limits.map((l) => `${l.label} ${Math.round(l.usedPct)}%`).join(", ")}`}
						onClick={(e) => {
							e.stopPropagation();
							if (agent.usageUrl) command("open_external", { url: agent.usageUrl });
						}}
					>
						{snapshot.limits.map((l) => (
							<LimitBar key={l.id} limit={l} color={agent.color} now={now} stale={!!staleLabel} />
						))}
					</button>
				) : (
					<p className="text-[12px] text-text-dim">{snapshot.limitsHint ?? tr("agents.noLimits")}</p>
				)}
				{snapshot.setup && <SetupButton setup={snapshot.setup} color={agent.color} compact={!!staleLabel} />}
			</div>

			<div className="flex flex-col gap-1 rounded-[20px] bg-card px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--hairline)]">
				<SectionLabel>{tr("agents.tokensToday")}</SectionLabel>
				<motion.span
					key={total}
					className="text-[30px] font-bold tracking-[-0.02em] tabular-nums"
					initial={{ opacity: 0.4 }}
					animate={{ opacity: 1 }}
				>
					{total}
				</motion.span>
				{t ? (
					responses != null && (
						<span className="text-[11px] text-text-dim tabular-nums">
							{tr(responses === 1 ? "agents.usage.response" : "agents.usage.responses", { n: responses })}
						</span>
					)
				) : (
					<span className="text-[11px] text-text-dim">{snapshot.metricsHint ?? tr("agents.noSessions")}</span>
				)}
				{t && (
					<dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-[11.5px] [&_dd]:text-right [&_dd]:text-text-dim [&_dd]:tabular-nums [&_dt]:text-text-dim">
						<dt>{tr("agents.tokens.input")}</dt>
						<dd>{formatTokens(t.input)}</dd>
						<dt>{tr("agents.tokens.output")}</dt>
						<dd>{formatTokens(t.output)}</dd>
						<dt>{tr("agents.tokens.cacheRead")}</dt>
						<dd>{formatTokens(t.cacheRead)}</dd>
						{t.cacheWrite > 0 && (
							<>
								<dt>{tr("agents.tokens.cacheWrite")}</dt>
								<dd>{formatTokens(t.cacheWrite)}</dd>
							</>
						)}
					</dl>
				)}
			</div>
		</div>
	);
}

function formatAsOfTime(ms: number, now: number, locale: string): string {
	const d = new Date(ms);
	const cur = new Date(now);
	const hh = String(d.getHours()).padStart(2, "0");
	const mm = String(d.getMinutes()).padStart(2, "0");
	const sameDay =
		d.getFullYear() === cur.getFullYear() && d.getMonth() === cur.getMonth() && d.getDate() === cur.getDate();
	if (sameDay) return `${hh}:${mm}`;
	const day = d.toLocaleDateString(locale, { month: "short", day: "numeric" });
	return `${day}, ${hh}:${mm}`;
}

function SetupButton({
	setup,
	color,
	compact,
}: {
	setup: NonNullable<AgentSnapshot["setup"]>;
	color: string;
	compact: boolean;
}) {
	const t = useT();
	const [state, setState] = useState<"idle" | "busy" | "error">("idle");
	return (
		<div className={compact ? "flex items-center justify-between gap-2 pt-0.5" : undefined}>
			<p className={compact ? "min-w-0 truncate text-[11px] text-text-dim" : "mb-2 text-[11.5px]/[1.4] text-text-dim"}>
				{setup.message}
			</p>
			<motion.button
				type="button"
				className={cn(
					"h-7 shrink-0 cursor-pointer rounded-[14px] px-3.5 text-[12px] font-bold text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60",
					state === "error" && "bg-danger text-base",
				)}
				style={state === "error" ? undefined : { background: color }}
				whileTap={{ scale: 0.94 }}
				disabled={state === "busy"}
				onClick={async (e) => {
					e.stopPropagation();
					setState("busy");
					try {
						await setup.action();
						setState("idle");
					} catch {
						setState("error");
					}
				}}
			>
				{state === "busy" ? t("agents.setup.busy") : state === "error" ? t("agents.setup.failed") : setup.actionLabel}
			</motion.button>
		</div>
	);
}
