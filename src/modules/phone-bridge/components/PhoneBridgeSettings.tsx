import { FolderOpenIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../../components/ui/button";
import { Block, Desc, Row } from "../../../components/ui/card";
import { NumberField } from "../../../components/ui/form";
import { PathBox } from "../../../components/ui/text";
import { providerAction, useProvider } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { readSetting, setSetting, useSettings } from "../../../core/settings";
import { phoneBridgeSettings } from "../settings";
import { type BridgeState, PHONE_BRIDGE_PROVIDER } from "../types";

export function PhoneBridgeSettings() {
	const t = useT();
	const values = useSettings();
	const state = useProvider<BridgeState>(PHONE_BRIDGE_PROVIDER);

	const port = readSetting(values, phoneBridgeSettings.port);
	const autoStop = readSetting(values, phoneBridgeSettings.autoStopMinutes);
	const maxFileMb = readSetting(values, phoneBridgeSettings.maxFileMb);
	const downloadDir = readSetting(values, phoneBridgeSettings.downloadDir) || state?.downloadDir || "";

	const [portDraft, setPortDraft] = useState(String(port));
	const [autoDraft, setAutoDraft] = useState(String(autoStop));
	const [mbDraft, setMbDraft] = useState(String(maxFileMb));

	useEffect(() => setPortDraft(String(port)), [port]);
	useEffect(() => setAutoDraft(String(autoStop)), [autoStop]);
	useEffect(() => setMbDraft(String(maxFileMb)), [maxFileMb]);

	return (
		<>
			<Row as="label" label={t(phoneBridgeSettings.port.label)} desc={t(phoneBridgeSettings.port.description)}>
				<NumberField
					unit={t("common.unitTcp")}
					min={1024}
					max={65535}
					step={1}
					value={portDraft}
					onChange={(e) => setPortDraft(e.target.value)}
					onBlur={() => {
						const n = Math.round(Number(portDraft));
						if (Number.isFinite(n) && n >= 1024 && n <= 65535) setSetting(phoneBridgeSettings.port, n);
						else setPortDraft(String(port));
					}}
					onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
				/>
			</Row>

			<Row
				as="label"
				label={t(phoneBridgeSettings.autoStopMinutes.label)}
				desc={t(phoneBridgeSettings.autoStopMinutes.description)}
			>
				<NumberField
					unit={t("common.unitMin")}
					min={5}
					max={60}
					step={1}
					value={autoDraft}
					onChange={(e) => setAutoDraft(e.target.value)}
					onBlur={() => {
						const n = Math.round(Number(autoDraft));
						if (Number.isFinite(n) && n >= 5 && n <= 60) setSetting(phoneBridgeSettings.autoStopMinutes, n);
						else setAutoDraft(String(autoStop));
					}}
					onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
				/>
			</Row>

			<Row
				as="label"
				label={t(phoneBridgeSettings.maxFileMb.label)}
				desc={t(phoneBridgeSettings.maxFileMb.description)}
			>
				<NumberField
					unit={t("common.unitMb")}
					min={1}
					max={500}
					step={5}
					value={mbDraft}
					onChange={(e) => setMbDraft(e.target.value)}
					onBlur={() => {
						const n = Math.round(Number(mbDraft));
						if (Number.isFinite(n) && n >= 1 && n <= 500) setSetting(phoneBridgeSettings.maxFileMb, n);
						else setMbDraft(String(maxFileMb));
					}}
					onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
				/>
			</Row>

			<Block>
				<Row label={t(phoneBridgeSettings.downloadDir.label)} desc={t(phoneBridgeSettings.downloadDir.description)}>
					<Button onClick={() => void providerAction(PHONE_BRIDGE_PROVIDER, "pick_download_dir")}>
						<FolderOpenIcon size={13} />
						<span>{t("common.browse")}</span>
					</Button>
				</Row>
				<PathBox title={downloadDir || undefined}>{downloadDir || t("common.loading")}</PathBox>
				<Desc>{t("phoneBridge.settings.firewallNote")}</Desc>
			</Block>
		</>
	);
}
