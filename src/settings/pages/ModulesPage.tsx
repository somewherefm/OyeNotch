import { ChevronRightIcon, GripVerticalIcon } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useNavigate } from "react-router";
import { Card } from "../../components/ui/card";
import { cn } from "../../core/cn";
import { useT } from "../../core/i18n";
import { useOrderedModules } from "../../core/plugins/modules";
import { layoutSettings, moduleEnabled, readSetting, setSetting } from "../../core/settings";
import type { IslandModule } from "../../core/types";
import { Lead, Title } from "../components/Heading";
import { PlacementSelect } from "../components/PlacementSelect";
import { Toggle } from "../components/Toggle";

/**
 * Every module of the island in one list: drag to reorder the tabs, choose
 * which ones sit in the tab bar (the rest stay one click away in the
 * launcher), turn them on or off, and click one to open its own settings.
 * (Pointer-driven reorder: HTML drag & drop doesn't reach the webview while
 * Tauri handles file drops.)
 */
export function ModulesPage({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const ordered = useOrderedModules(values);
	const move = (id: string, delta: -1 | 1) => {
		const ids = ordered.map((m) => m.id);
		const index = ids.indexOf(id);
		const target = index + delta;
		if (index < 0 || target < 0 || target >= ids.length) return;
		const next = [...ids];
		[next[index], next[target]] = [next[target], next[index]];
		setSetting(layoutSettings.order, next);
	};

	return (
		<>
			<Title>{t("modules.title")}</Title>
			<Lead>{t("modules.desc")}</Lead>
			<Card>
				<Reorder.Group
					as="ul"
					axis="y"
					className="list-none py-1.5"
					values={ordered.map((m) => m.id)}
					onReorder={(ids: string[]) => setSetting(layoutSettings.order, ids)}
				>
					{ordered.map((m) => (
						<ModuleRow
							key={m.id}
							module={m}
							enabled={readSetting(values, moduleEnabled(m))}
							onMove={(delta) => move(m.id, delta)}
						/>
					))}
				</Reorder.Group>
			</Card>
		</>
	);
}

function ModuleRow({
	module,
	enabled,
	onMove,
}: {
	module: IslandModule;
	enabled: boolean;
	onMove: (delta: -1 | 1) => void;
}) {
	const t = useT();
	const drag = useDragControls();
	const navigate = useNavigate();
	const open = () => navigate(`/modules/${module.id}`);
	const title = t(module.title);
	return (
		<Reorder.Item
			as="li"
			value={module.id}
			className="relative flex h-10.5 items-center gap-2.5 rounded-[9px] bg-transparent px-1 hover:bg-white/4"
			dragListener={false}
			dragControls={drag}
			whileDrag={{ scale: 1.02, boxShadow: "0 10px 24px -10px rgba(0,0,0,0.6)" }}
		>
			<button
				type="button"
				className="grid h-7 w-5 cursor-grab touch-none place-items-center rounded-[6px] text-text-faint focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing"
				aria-label={t("layout.drag")}
				title={t("layout.drag")}
				onPointerDown={(e) => drag.start(e)}
				onKeyDown={(e) => {
					if (e.key === "ArrowUp") {
						e.preventDefault();
						onMove(-1);
					} else if (e.key === "ArrowDown") {
						e.preventDefault();
						onMove(1);
					}
				}}
			>
				<GripVerticalIcon size={14} aria-hidden="true" />
			</button>
			<button
				type="button"
				className="group/open flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[7px] text-left focus-visible:outline-2 focus-visible:outline-accent"
				title={t("modules.open")}
				onClick={open}
			>
				<span className={cn("grid w-4.5 shrink-0 place-items-center", !enabled && "opacity-40")}>
					{module.settingsIcon}
				</span>
				<span
					className={cn(
						"min-w-0 flex-1 truncate text-[13px] font-semibold underline-offset-3 group-hover/open:underline",
						!enabled && "opacity-40",
					)}
				>
					{title}
				</span>
			</button>
			{!module.backgroundOnly && (
				<PlacementSelect
					moduleId={module.id}
					disabled={!enabled}
					compact
					aria-label={`${title} — ${t("layout.place")}`}
				/>
			)}
			<Toggle aria-label={title} checked={enabled} onChange={(v) => setSetting(moduleEnabled(module), v)} />
			<button
				type="button"
				tabIndex={-1}
				aria-hidden="true"
				className="grid h-7 w-5.5 shrink-0 cursor-pointer place-items-center rounded-[7px] text-text-dim hover:bg-white/6 hover:text-text"
				title={t("modules.open")}
				onClick={open}
			>
				<ChevronRightIcon size={15} aria-hidden="true" />
			</button>
		</Reorder.Item>
	);
}
