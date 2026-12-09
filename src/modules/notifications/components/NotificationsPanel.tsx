import { ShieldAlertIcon } from "lucide-react";
import { useEffect } from "react";
import { Badge } from "../../../components/Glyph";
import { Button, TextButton } from "../../../components/ui/button";
import { Empty, SectionLabel } from "../../../components/ui/text";
import { command, providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { formatAgo, useNow } from "../../ai-agents/common/format";
import { NOTIFICATION_BLUE, NOTIFICATIONS_PROVIDER, type NotificationsState } from "../types";

/** Latest notifications; click one to open the app that sent it. */
export function NotificationsPanel({ state }: { state: NotificationsState | undefined }) {
	const t = useT();
	const now = useNow(30_000);
	const items = state?.items ?? [];
	const unread = items.some((i) => !i.read);

	const accessIssue =
		state?.error ??
		(state?.access && state.access !== "allowed"
			? state.access === "denied"
				? t("common.notificationsAccessDenied")
				: t("common.notificationsAccessUnavailable")
			: null);

	// Looking at the list counts as reading it.
	useEffect(() => {
		if (unread) providerAction(NOTIFICATIONS_PROVIDER, "markRead");
	}, [unread]);

	const openSettings = () => {
		void command("open_settings").catch(() => {});
	};

	return (
		<div className="flex h-full flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
			<div className="flex items-center justify-between">
				<SectionLabel>{t("notifications.title")}</SectionLabel>
				{items.length > 0 && (
					<TextButton
						onClick={(e) => {
							e.stopPropagation();
							providerAction(NOTIFICATIONS_PROVIDER, "clear");
						}}
					>
						{t("notifications.clear")}
					</TextButton>
				)}
			</div>
			{accessIssue && items.length === 0 ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-2xl bg-card/75 px-4 py-3 text-center shadow-[inset_0_0_0_1px_var(--hairline)]">
					<div className="flex items-center gap-2 text-[12.5px] font-semibold text-danger">
						<ShieldAlertIcon size={15} className="shrink-0" />
						<span>{accessIssue}</span>
					</div>
					<Button variant="soft" onClick={openSettings}>
						{t("common.notificationsOpenSettings")}
					</Button>
				</div>
			) : items.length === 0 ? (
				<Empty>{t("notifications.empty")}</Empty>
			) : (
				<>
					{accessIssue && (
						<div className="flex items-center justify-between gap-2 rounded-xl bg-danger/14 px-3 py-1.5 text-[11.5px] font-semibold text-danger">
							<span className="flex min-w-0 items-center gap-1.5">
								<ShieldAlertIcon size={13} className="shrink-0" />
								<span className="truncate" title={accessIssue}>
									{accessIssue}
								</span>
							</span>
							<TextButton onClick={openSettings}>{t("common.notificationsOpenSettings")}</TextButton>
						</div>
					)}
					<ul className="flex flex-1 list-none flex-col gap-1.5 overflow-y-auto [scrollbar-width:none]" data-scroll>
						{items.map((item) => (
							<li key={item.id}>
								<button
									type="button"
									className="flex w-full cursor-pointer items-start gap-3 rounded-xl bg-card/65 px-2.5 py-2 text-left shadow-[inset_0_0_0_1px_var(--hairline)] transition-colors hover:bg-card/90 focus-visible:outline-2 focus-visible:outline-accent"
									title={item.app ? t("notifications.open", { app: item.app }) : undefined}
									onClick={(e) => {
										e.stopPropagation();
										providerAction(NOTIFICATIONS_PROVIDER, "open", item.id);
									}}
								>
									<Badge icon="bell" image={item.logo} color={NOTIFICATION_BLUE} size={32} radius={9} glyphSize={14} />
									<div className="flex min-w-0 flex-1 flex-col">
										{item.app && <span className="truncate text-[11px] font-semibold text-text-dim">{item.app}</span>}
										<span className="truncate text-[13px] font-semibold text-text">{item.title}</span>
										{item.body && <span className="truncate text-[12px] text-text-dim">{item.body}</span>}
									</div>
									<span className="flex-none text-[11px] text-text-dim tabular-nums">
										{formatAgo(t, item.receivedAt, now)}
									</span>
								</button>
							</li>
						))}
					</ul>
				</>
			)}
		</div>
	);
}
