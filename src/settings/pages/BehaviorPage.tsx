import { useEffect, useState } from "react";
import { Block, Card, Row } from "../../components/ui/card";
import { Input, NumberField, Select } from "../../components/ui/form";
import {
	type ContextRules,
	contextSettings,
	DEFAULT_CONTEXT_RULES,
	DEFAULT_KEEP_PILL_MAXIMIZED,
	formatProcessList,
	parseProcessList,
} from "../../core/foregroundContext";
import { gestureSettings, hudSettings } from "../../core/gestures";
import { useT } from "../../core/i18n";
import {
	behaviorSettings,
	type CloseTrigger,
	monitorSettings,
	type OpenTrigger,
	openTrigger,
	positionSettings,
	readSetting,
	type SettingDef,
	setSetting,
} from "../../core/settings";
import { GroupLabel, Lead, Title } from "../components/Heading";
import { Toggle, ToggleRow } from "../components/Toggle";

/** How the island opens, closes, hides, responds to gestures, HUDs, and foreground apps. */
export function BehaviorPage({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const { openOn, closeOn, hideInFullscreen } = behaviorSettings;
	const scrollVolume = readSetting(values, gestureSettings.scrollVolume);
	const hudVolume = readSetting(values, hudSettings.volume);
	const hudBrightness = readSetting(values, hudSettings.brightness);
	const contextEnabled = readSetting(values, contextSettings.enabled);
	const rules = readSetting(values, contextSettings.rules) ?? DEFAULT_CONTEXT_RULES;
	const keepPill = readSetting(values, contextSettings.keepPillWhenMaximized) ?? DEFAULT_KEEP_PILL_MAXIMIZED;

	const updateRules = (key: keyof ContextRules, raw: string) => {
		setSetting(contextSettings.rules, {
			...DEFAULT_CONTEXT_RULES,
			...rules,
			[key]: parseProcessList(raw),
		});
	};

	const updateKeepPill = (key: "dev" | "media", checked: boolean) => {
		setSetting(contextSettings.keepPillWhenMaximized, {
			...DEFAULT_KEEP_PILL_MAXIMIZED,
			...keepPill,
			[key]: checked,
		});
	};

	return (
		<>
			<Title>{t("behavior.title")}</Title>
			<Lead>{t("behavior.lead")}</Lead>

			<GroupLabel>{t("settings.groups.triggers")}</GroupLabel>
			<Card>
				<Row as="label" label={t(openOn.label)} desc={t(openOn.description)}>
					<Select value={openTrigger(values)} onChange={(e) => setSetting(openOn, e.target.value as OpenTrigger)}>
						<option value="hover">{t("behavior.openOn.hover")}</option>
						<option value="click">{t("behavior.openOn.click")}</option>
					</Select>
				</Row>
				<Row as="label" label={t(closeOn.label)} desc={t(closeOn.description)}>
					<Select
						value={readSetting(values, closeOn)}
						onChange={(e) => setSetting(closeOn, e.target.value as CloseTrigger)}
					>
						<option value="leave">{t("behavior.closeOn.leave")}</option>
						<option value="clickOutside">{t("behavior.closeOn.clickOutside")}</option>
					</Select>
				</Row>
			</Card>

			<GroupLabel>{t("settings.groups.gestures")}</GroupLabel>
			<Card>
				<ToggleRow def={gestureSettings.scrollVolume} value={scrollVolume} />
				<ClampedNumberRow
					def={gestureSettings.scrollVolumeStep}
					value={readSetting(values, gestureSettings.scrollVolumeStep)}
					unit="%"
					min={1}
					max={20}
					step={1}
					disabled={!scrollVolume}
				/>
				<ToggleRow
					def={gestureSettings.middleClickMedia}
					value={readSetting(values, gestureSettings.middleClickMedia)}
				/>
				<ToggleRow
					def={gestureSettings.rightClickSettings}
					value={readSetting(values, gestureSettings.rightClickSettings)}
				/>
			</Card>

			<GroupLabel>{t("settings.groups.hud")}</GroupLabel>
			<Card>
				<ToggleRow def={hudSettings.volume} value={hudVolume} />
				<ToggleRow def={hudSettings.brightness} value={hudBrightness} />
				<ClampedNumberRow
					def={hudSettings.durationMs}
					value={readSetting(values, hudSettings.durationMs)}
					unit={t("common.unitMs")}
					min={500}
					max={5000}
					step={100}
					disabled={!hudVolume && !hudBrightness}
				/>
			</Card>

			<GroupLabel>{t("settings.groups.awareness")}</GroupLabel>
			<Card>
				<ToggleRow def={contextSettings.enabled} value={contextEnabled} />
				{contextEnabled && (
					<>
						<ProcessListBlock
							label={t("context.rules.dev.label")}
							desc={t("context.rules.dev.desc")}
							list={rules.dev ?? DEFAULT_CONTEXT_RULES.dev}
							onCommit={(raw) => updateRules("dev", raw)}
						/>
						<ProcessListBlock
							label={t("context.rules.media.label")}
							desc={t("context.rules.media.desc")}
							list={rules.media ?? DEFAULT_CONTEXT_RULES.media}
							onCommit={(raw) => updateRules("media", raw)}
						/>
						<ProcessListBlock
							label={t("context.rules.quiet.label")}
							desc={t("context.rules.quiet.desc")}
							list={rules.quiet ?? DEFAULT_CONTEXT_RULES.quiet}
							onCommit={(raw) => updateRules("quiet", raw)}
						/>
						<Row as="label" label={t("context.keepPill.dev.label")} desc={t("context.keepPill.dev.desc")}>
							<Toggle checked={keepPill.dev === true} onChange={(v) => updateKeepPill("dev", v)} />
						</Row>
						<Row as="label" label={t("context.keepPill.media.label")} desc={t("context.keepPill.media.desc")}>
							<Toggle checked={keepPill.media === true} onChange={(v) => updateKeepPill("media", v)} />
						</Row>
					</>
				)}
			</Card>

			<GroupLabel>{t("settings.groups.windows")}</GroupLabel>
			<Card>
				<ToggleRow def={hideInFullscreen} value={readSetting(values, hideInFullscreen)} />
				<ToggleRow def={monitorSettings.avoidMaximized} value={readSetting(values, monitorSettings.avoidMaximized)} />
			</Card>

			<GroupLabel>{t("settings.groups.positioning")}</GroupLabel>
			<Card>
				<ToggleRow def={positionSettings.returnToCenter} value={readSetting(values, positionSettings.returnToCenter)} />
				<ClampedNumberRow
					def={positionSettings.returnDelay}
					value={readSetting(values, positionSettings.returnDelay)}
					unit={t("common.unitSec")}
					min={1}
					max={3600}
					step={1}
					disabled={!readSetting(values, positionSettings.returnToCenter)}
				/>
			</Card>
		</>
	);
}

function ProcessListBlock({
	label,
	desc,
	list,
	onCommit,
}: {
	label: string;
	desc: string;
	list: readonly string[];
	onCommit: (raw: string) => void;
}) {
	const formatted = formatProcessList(list);
	const [draft, setDraft] = useState(formatted);
	useEffect(() => setDraft(formatted), [formatted]);

	return (
		<Block>
			<Row label={label} desc={desc} />
			<Input
				type="text"
				aria-label={label}
				className="w-full font-mono text-[12px]"
				value={draft}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={() => onCommit(draft)}
				onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
			/>
		</Block>
	);
}

function ClampedNumberRow({
	def,
	value,
	unit,
	min,
	max,
	step,
	disabled,
}: {
	def: SettingDef<number>;
	value: number;
	unit: string;
	min: number;
	max: number;
	step: number;
	disabled: boolean;
}) {
	const t = useT();
	const [draft, setDraft] = useState(String(value));
	useEffect(() => setDraft(String(value)), [value]);
	const commit = () => {
		const n = Math.round(Number(draft));
		if (Number.isFinite(n) && n >= min && n <= max) setSetting(def, n);
		else setDraft(String(value));
	};

	return (
		<Row as="label" label={t(def.label)} desc={def.description ? t(def.description) : undefined} disabled={disabled}>
			<NumberField
				unit={unit}
				min={min}
				max={max}
				step={step}
				value={draft}
				disabled={disabled}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
			/>
		</Row>
	);
}
