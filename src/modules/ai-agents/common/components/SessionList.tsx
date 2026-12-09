import { PinIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "../../../../core/cn";
import { useT } from "../../../../core/i18n";
import { contextSeverity } from "../context";
import { formatAgo, formatElapsed } from "../format";
import type { AgentSessionRef } from "../types";
import { StatusDot, StatusGlyph } from "./StatusGlyph";

/**
 * "Now" list: every recent session across agents, busiest first. With a
 * single agent the rows show only their state (the card above already says
 * which agent it is); the agent icon comes back when several are listed.
 */
export function SessionList({
	items,
	now,
	showAgent,
	pinnedSessionId,
	onTogglePin,
}: {
	items: AgentSessionRef[];
	now: number;
	showAgent: boolean;
	pinnedSessionId?: string | null;
	onTogglePin?: (sessionId: string) => void;
}) {
	const t = useT();
	if (!items.length) {
		return <div className="py-1.5 text-[12.5px] text-text-dim">{t("agents.noSessions")}</div>;
	}

	return (
		<ul className="list-none">
			<AnimatePresence initial={false}>
				{items.map(({ agent, session }) => {
					const running = session.status === "working" || session.status === "waiting";
					const clickable = !!(agent.openSession && session.cwd);
					const isPinned = !!pinnedSessionId && pinnedSessionId === session.id;
					const canPin = !!onTogglePin && session.status !== "limitsReset";
					const severity = session.contextPct != null ? contextSeverity(session.contextPct) : "normal";
					const time =
						running && session.turnStartedAt
							? formatElapsed(now - session.turnStartedAt)
							: formatAgo(t, session.finishedAt ?? session.lastEventAt, now);
					const rowContent = (
						<>
							{showAgent ? (
								<StatusGlyph agent={agent} status={session.status} size={14} />
							) : (
								<StatusDot status={session.status} color={agent.color} />
							)}
							<span className="max-w-36 shrink-0 truncate font-[650] whitespace-nowrap">
								{session.title || agent.name}
							</span>
							<span
								className={cn("min-w-0 flex-1 truncate text-text-dim", session.status === "waiting" && "text-warn")}
								title={detail(session) ?? undefined}
							>
								{/* Busy: what it's doing. Otherwise what it was asked, which tells apart sessions of one project. */}
								{running ? session.activity : (session.prompt ?? session.summary ?? session.activity)}
							</span>
							{session.contextPct != null && (
								<span
									className={cn(
										"shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums",
										severity === "high"
											? "bg-danger/16 text-danger"
											: severity === "warn"
												? "bg-warn/16 text-warn"
												: "bg-card/75 text-text-dim",
									)}
									title={t("agents.contextUsed")}
								>
									{Math.round(session.contextPct)}%
								</span>
							)}
							<span
								className="min-w-12 shrink-0 text-right text-[12px] font-semibold text-text-dim tabular-nums"
								style={{ color: running ? agent.color : undefined }}
							>
								{time}
							</span>
						</>
					);
					return (
						<motion.li
							key={`${agent.id}:${session.id}`}
							layout
							className="group flex items-center gap-1"
							style={{ "--agent": agent.color } as React.CSSProperties}
							initial={{ opacity: 0, y: -6 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0, height: 0 }}
							transition={{ type: "spring", stiffness: 400, damping: 32 }}
						>
							{clickable ? (
								<button
									type="button"
									className="flex h-7.5 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-1 text-left text-[13px] transition-colors hover:bg-card/70 focus-visible:outline-2 focus-visible:outline-accent"
									title={t("agents.openProject")}
									onClick={(e) => {
										e.stopPropagation();
										agent.openSession?.(session);
									}}
								>
									{rowContent}
								</button>
							) : (
								<div className="flex h-7.5 min-w-0 flex-1 items-center gap-2.5 px-1 text-[13px]">{rowContent}</div>
							)}
							{canPin && (
								<button
									type="button"
									className={cn(
										"grid size-6 shrink-0 cursor-pointer place-items-center rounded-md transition-opacity focus-visible:outline-2 focus-visible:outline-accent",
										isPinned
											? "bg-[color-mix(in_srgb,var(--agent)_18%,transparent)] text-(--agent) opacity-100"
											: "text-text-dim opacity-0 hover:bg-card/80 hover:text-text group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100",
									)}
									title={isPinned ? t("common.contextUnpin") : t("common.contextPin")}
									aria-label={isPinned ? t("common.contextUnpin") : t("common.contextPin")}
									aria-pressed={isPinned}
									onClick={(e) => {
										e.stopPropagation();
										onTogglePin(session.id);
									}}
								>
									<PinIcon size={11} aria-hidden="true" />
								</button>
							)}
						</motion.li>
					);
				})}
			</AnimatePresence>
		</ul>
	);
}

/** Tooltip: the prompt and how the reply started. */
function detail(session: AgentSessionRef["session"]) {
	const parts = [session.prompt && `> ${session.prompt}`, session.summary ?? session.activity].filter(Boolean);
	return parts.length ? parts.join("\n\n") : null;
}
