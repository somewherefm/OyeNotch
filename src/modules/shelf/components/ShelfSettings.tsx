import { useEffect, useState } from "react";
import { Row } from "../../../components/ui/card";
import { NumberField } from "../../../components/ui/form";
import { useT } from "../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../core/settings";
import { shelfSettings } from "../dropModel";

export function ShelfSettings() {
	const t = useT();
	const values = useSettings();
	const enabled = readSetting(values, shelfSettings.actionZones);
	const quality = readSetting(values, shelfSettings.imageConvertQuality);
	const [draft, setDraft] = useState(String(quality));

	useEffect(() => setDraft(String(quality)), [quality]);

	const commit = () => {
		const n = Math.round(Number(draft));
		if (Number.isFinite(n) && n >= 1 && n <= 100) setSetting(shelfSettings.imageConvertQuality, n);
		else setDraft(String(quality));
	};

	return (
		<Row
			as="label"
			label={t(shelfSettings.imageConvertQuality.label)}
			desc={t(shelfSettings.imageConvertQuality.description)}
			disabled={!enabled}
		>
			<NumberField
				unit="%"
				min={1}
				max={100}
				step={1}
				value={draft}
				disabled={!enabled}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
			/>
		</Row>
	);
}
