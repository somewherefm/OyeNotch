import { PluginIcon } from "../../components/plugins/Segments";
import { Card } from "../../components/ui/card";
import { Empty } from "../../components/ui/text";
import { useT } from "../../core/i18n";
import { useAllModules } from "../../core/plugins/modules";
import { isRunnable, pluginKey, pluginShortcutId, usePlugins } from "../../core/plugins/store";
import { moduleEnabled, readSetting } from "../../core/settings";
import { moduleShortcutId } from "../../core/shortcuts";
import { Lead, Title } from "../components/Heading";
import { ShortcutRow } from "../components/ShortcutRow";

/** Every enabled module's global shortcut in one list (each module's page has its own too). */
export function ShortcutsPage({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const modules = useAllModules().filter((m) => !m.backgroundOnly && readSetting(values, moduleEnabled(m)));
	const pluginShortcuts = usePlugins()
		.filter((p) => isRunnable(p, values))
		.flatMap((plugin) =>
			(plugin.manifest?.shortcuts ?? []).map((shortcut) => ({
				id: pluginShortcutId(plugin.id, shortcut.id),
				label: `${t(pluginKey(plugin.id, plugin.manifest?.name ?? plugin.id))}: ${t(pluginKey(plugin.id, shortcut.label))}`,
				icon: <PluginIcon pluginId={plugin.id} path={plugin.manifest?.icon} />,
			})),
		);
	return (
		<>
			<Title>{t("shortcuts.title")}</Title>
			<Lead>{t("shortcuts.desc")}</Lead>
			{!modules.length && !pluginShortcuts.length ? (
				<Card className="py-8">
					<Empty>{t("common.shortcutsEmpty")}</Empty>
				</Card>
			) : (
				<Card>
					{modules.map((module) => (
						<ShortcutRow
							key={module.id}
							id={moduleShortcutId(module)}
							values={values}
							label={t(module.title)}
							icon={module.settingsIcon}
							hint={false}
						/>
					))}
					{pluginShortcuts.map((s) => (
						<ShortcutRow key={s.id} id={s.id} values={values} label={s.label} icon={s.icon} hint={false} />
					))}
				</Card>
			)}
		</>
	);
}
