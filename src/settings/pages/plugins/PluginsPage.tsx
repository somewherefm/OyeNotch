import {
	ArrowUpCircleIcon,
	BadgeCheckIcon,
	BookOpenIcon,
	ChevronRightIcon,
	CloudOffIcon,
	CodeXmlIcon,
	ExternalLinkIcon,
	FolderOpenIcon,
	PackagePlusIcon,
	RefreshCwIcon,
	RotateCcwIcon,
	SearchIcon,
	Settings2Icon,
	ShieldAlertIcon,
	TriangleAlertIcon,
	XIcon,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { PluginIcon } from "../../../components/plugins/Segments";
import { Button, IconButton, LinkButton } from "../../../components/ui/button";
import { Block, Card, Collapsible, Desc, List, ListItem, RowText } from "../../../components/ui/card";
import { Input, Segmented } from "../../../components/ui/form";
import { Chip, Empty, SectionLabel } from "../../../components/ui/text";
import { command, isTauri } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { matchLocale, useLocale, useT } from "../../../core/i18n";
import {
	pluginEnabled,
	pluginKey,
	setPluginUpdatesCount,
	usePlugins,
	usePluginUpdatesCount,
} from "../../../core/plugins/store";
import type { CatalogEntry, CatalogSource, PluginInfo, PluginSource, ZipPreview } from "../../../core/plugins/types";
import { readSetting, setSetting } from "../../../core/settings";
import { Lead, Title } from "../../components/Heading";
import { Toggle } from "../../components/Toggle";
import {
	ConfirmInstall,
	Dialog,
	formatBytes,
	OfficialChip,
	PermissionList,
	PersistentChip,
	TrustNotice,
	useLocalize,
} from "./shared";

type Tab = "installed" | "marketplace" | "sources";

const OFFICIAL_SOURCE_ID = "github:somewherefm/oyenotch-plugins";

/** Remembered while the settings window stays open. */
let lastTab: Tab = "marketplace";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function formatClockTime(ts: number | null): string {
	if (!ts) return "";
	return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Resolve a manifest key inside a `ZipPreview`'s locale table. */
function zipText(preview: ZipPreview, key: string | undefined, locale: string): string {
	if (!key) return "";
	const codes = matchLocale(locale, Object.keys(preview.messages));
	for (const code of codes) {
		const hit = preview.messages[code]?.[key];
		if (hit) return hit;
	}
	return preview.messages.en?.[key] ?? key;
}

/**
 * Plugins: clean Windhawk-style Store, Installed list, and Sources.
 */
export function PluginsPage({ values }: { values: Record<string, unknown> }) {
	const t = useT();
	const updatesCount = usePluginUpdatesCount();
	const [tab, setTab] = useState<Tab>(lastTab);
	const pick = (next: Tab) => {
		lastTab = next;
		setTab(next);
	};
	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<Title>{t("plugins.title")}</Title>
				<Segmented
					aria-label={t("plugins.title")}
					value={tab}
					onChange={pick}
					options={[
						{ value: "marketplace", label: t("plugins.tabs.marketplace") },
						{
							value: "installed",
							label:
								updatesCount > 0 ? `${t("plugins.tabs.installed")} (${updatesCount})` : t("plugins.tabs.installed"),
						},
						{ value: "sources", label: t("plugins.tabs.sources") },
					]}
				/>
			</div>
			<Lead>{t("plugins.desc")}</Lead>
			{tab === "installed" && <Installed values={values} onBrowse={() => pick("marketplace")} />}
			{tab === "marketplace" && <Store onSources={() => pick("sources")} />}
			{tab === "sources" && <Sources />}
		</>
	);
}

function Installed({ values, onBrowse }: { values: Record<string, unknown>; onBrowse: () => void }) {
	const t = useT();
	const plugins = usePlugins();
	return (
		<>
			{plugins.length ? (
				<Card className="py-1.5">
					<ul className="list-none">
						{plugins.map((p) => (
							<InstalledRow key={p.id} plugin={p} enabled={readSetting(values, pluginEnabled(p.id))} />
						))}
					</ul>
				</Card>
			) : (
				<Card className="flex flex-col items-center gap-3 py-8">
					<Empty>{t("plugins.installed.empty")}</Empty>
					<Button variant="primary" onClick={onBrowse}>
						{t("plugins.tabs.marketplace")}
					</Button>
				</Card>
			)}
			<DeveloperMode />
		</>
	);
}

function InstalledRow({ plugin, enabled }: { plugin: PluginInfo; enabled: boolean }) {
	const t = useT();
	const navigate = useNavigate();
	const broken = !!plugin.problem || !plugin.manifest;
	const name = plugin.manifest ? t(pluginKey(plugin.id, plugin.manifest.name)) : plugin.id;
	const isOfficial = plugin.source === OFFICIAL_SOURCE_ID;
	const open = () => navigate(`/plugins/${plugin.id}`);
	return (
		<li className="flex min-h-12 items-center gap-2.5 rounded-[9px] px-1.5 hover:bg-white/4">
			<button
				type="button"
				className="group/open flex min-w-0 flex-1 items-center gap-3 rounded-[7px] py-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
				onClick={open}
			>
				<span className={cn("grid size-7 flex-none place-items-center", (!enabled || broken) && "opacity-40")}>
					<PluginIcon pluginId={plugin.id} path={plugin.manifest?.icon} size={20} />
				</span>
				<span className="flex min-w-0 flex-1 flex-col">
					<span className="flex flex-wrap items-center gap-1.5">
						<span className="truncate text-[13.5px] font-semibold group-hover/open:underline">{name}</span>
						{isOfficial && (
							<BadgeCheckIcon
								size={13}
								className="flex-none text-accent"
								aria-label={t("plugins.marketplace.officialBadge")}
							/>
						)}
						<span className="shrink-0 text-[11.5px] text-text-faint">
							{t("plugins.version", { version: plugin.version })}
						</span>
						{plugin.dev && (
							<Chip className="shrink-0" icon={<CodeXmlIcon size={12} />}>
								{t("plugins.dev")}
							</Chip>
						)}
						{plugin.manifest?.persistent && <PersistentChip />}
					</span>
					{broken ? (
						<Desc tone="error" className="truncate">
							{plugin.problem === "tampered"
								? t("plugins.problem.tampered")
								: t("plugins.problem.invalid", { error: plugin.error ?? "" })}
						</Desc>
					) : (
						plugin.manifest?.description && (
							<Desc className="truncate">{t(pluginKey(plugin.id, plugin.manifest.description))}</Desc>
						)
					)}
				</span>
			</button>
			<Toggle
				aria-label={name}
				checked={enabled}
				disabled={broken}
				onChange={(v) => setSetting(pluginEnabled(plugin.id), v)}
			/>
			<button
				type="button"
				tabIndex={-1}
				aria-hidden="true"
				className="grid h-7 w-5.5 shrink-0 place-items-center rounded-[7px] text-text-dim hover:bg-white/6 hover:text-text"
				onClick={open}
			>
				<ChevronRightIcon size={15} aria-hidden="true" />
			</button>
		</li>
	);
}

/** Load a plugin from a folder while writing it. */
const DOCS_URL = "https://github.com/somewherefm/OyeNotch/tree/main/docs/plugins";
const openDocs = () => (isTauri ? command("open_external", { url: DOCS_URL }) : window.open(DOCS_URL, "_blank"));

function DeveloperMode() {
	const t = useT();
	const [path, setPath] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const run = async (f: () => Promise<unknown>) => {
		setBusy(true);
		setError(null);
		try {
			await f();
		} catch (e) {
			setError(message(e));
		} finally {
			setBusy(false);
		}
	};
	const load = () => run(() => command("plugin_load_dev", { path }));
	const pick = () =>
		run(async () => {
			const folder = await command<string | null>("plugin_pick_dev_folder");
			if (folder) {
				setPath(folder);
				await command("plugin_load_dev", { path: folder });
			}
		});
	return (
		<Collapsible title={t("plugins.devMode.title")}>
			<Block>
				<Desc>{t("plugins.devMode.desc")}</Desc>
				<div className="flex flex-wrap gap-2">
					<Input
						aria-label={t("plugins.devMode.title")}
						className="min-w-44 flex-1 font-mono text-[12px]"
						placeholder={t("plugins.devMode.placeholder")}
						value={path}
						onChange={(e) => setPath(e.target.value)}
						onKeyDown={(e) => e.key === "Enter" && path && load()}
					/>
					<Button onClick={pick} disabled={busy}>
						<FolderOpenIcon size={14} />
						{t("plugins.devMode.pick")}
					</Button>
					<Button variant="primary" onClick={load} disabled={busy || !path.trim()}>
						{t("plugins.devMode.load")}
					</Button>
				</div>
				{error && <Desc tone="error">{error}</Desc>}
				<div className="flex gap-2">
					<Button onClick={() => run(() => command("plugins_reload"))} disabled={busy}>
						<RefreshCwIcon size={13} />
						{t("plugins.devMode.reload")}
					</Button>
					<Button onClick={openDocs}>
						<BookOpenIcon size={13} />
						{t("plugins.devMode.docs")}
					</Button>
				</div>
			</Block>
		</Collapsible>
	);
}

interface PendingStoreInstall {
	kind: "store";
	source: PluginSource;
	official: boolean;
	entry: CatalogEntry;
}

interface PendingZipInstall {
	kind: "zip";
	preview: ZipPreview;
}

type PendingInstall = PendingStoreInstall | PendingZipInstall;

function Store({ onSources }: { onSources: () => void }) {
	const t = useT();
	const locale = useLocale();
	const localize = useLocalize();
	const navigate = useNavigate();
	const detailTitleId = useId();

	const [catalog, setCatalog] = useState<CatalogSource[] | null>(null);
	const [query, setQuery] = useState("");
	const [detail, setDetail] = useState<{ source: PluginSource; official: boolean; entry: CatalogEntry } | null>(null);
	const [pending, setPending] = useState<PendingInstall | null>(null);
	const [busy, setBusy] = useState(false);
	const [updatingId, setUpdatingId] = useState<string | null>(null);
	const [updatingAll, setUpdatingAll] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [bannerError, setBannerError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setCatalog(null);
		setBannerError(null);
		try {
			const next = (await command<CatalogSource[]>("plugin_catalog")) ?? [];
			setCatalog(next);
			const totalUpdates = next.reduce(
				(sum, src) => sum + src.plugins.filter((p) => p.compatible && p.update).length,
				0,
			);
			setPluginUpdatesCount(totalUpdates);
		} catch (e) {
			setCatalog([]);
			setBannerError(message(e));
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const updatable = useMemo(() => {
		if (!catalog) return [];
		const list: { source: PluginSource; official: boolean; entry: CatalogEntry }[] = [];
		for (const src of catalog) {
			for (const entry of src.plugins) {
				if (entry.compatible && entry.update) list.push({ source: src.source, official: src.official, entry });
			}
		}
		return list;
	}, [catalog]);

	const hasThirdParty = useMemo(() => (catalog ?? []).some((s) => !s.official), [catalog]);

	/**
	 * Updates that add zero new permissions install in 1 click; installs and
	 * permission-escalating updates always open the permission review modal.
	 */
	const requestInstallOrUpdate = async (source: PluginSource, official: boolean, entry: CatalogEntry) => {
		setError(null);
		setBannerError(null);
		const safeSilentUpdate = entry.update && (entry.newPermissions?.length ?? 0) === 0;
		if (safeSilentUpdate) {
			setUpdatingId(entry.id);
			try {
				await command("plugin_install", {
					source: source.id,
					id: entry.id,
					approved: entry.permissions,
				});
				setDetail(null);
				await load();
			} catch (e) {
				setBannerError(message(e));
			} finally {
				setUpdatingId(null);
			}
			return;
		}
		setDetail(null);
		setPending({ kind: "store", source, official, entry });
	};

	const updateAllSafe = async () => {
		if (!updatable.length || updatingAll) return;
		setUpdatingAll(true);
		setBannerError(null);
		try {
			const escalated: PendingStoreInstall[] = [];
			for (const item of updatable) {
				if ((item.entry.newPermissions?.length ?? 0) > 0) {
					escalated.push({ kind: "store", ...item });
					continue;
				}
				await command("plugin_install", {
					source: item.source.id,
					id: item.entry.id,
					approved: item.entry.permissions,
				});
			}
			await load();
			if (escalated.length > 0) {
				setPending(escalated[0]);
			}
		} catch (e) {
			setBannerError(message(e));
		} finally {
			setUpdatingAll(false);
		}
	};

	const pickLocalZip = async () => {
		setBannerError(null);
		try {
			const picked = await command<string | null>("plugin_pick_zip");
			if (!picked) return;
			const preview = await command<ZipPreview>("plugin_inspect_zip", { path: picked });
			if (!preview.compatible) {
				setBannerError(`${preview.manifest.id}: ${t("plugins.marketplace.incompatible")}`);
				return;
			}
			setError(null);
			setPending({ kind: "zip", preview });
		} catch (e) {
			setBannerError(message(e));
		}
	};

	const acceptPending = async () => {
		if (!pending) return;
		setBusy(true);
		setError(null);
		try {
			if (pending.kind === "store") {
				await command("plugin_install", {
					source: pending.source.id,
					id: pending.entry.id,
					approved: pending.entry.permissions,
				});
			} else {
				await command("plugin_install_zip", {
					path: pending.preview.path,
					expectedSha256: pending.preview.sha256,
					approved: pending.preview.manifest.permissions,
				});
			}
			setPending(null);
			await load();
		} catch (e) {
			setError(message(e));
		} finally {
			setBusy(false);
		}
	};

	const needle = query.trim().toLowerCase();
	const filteredCatalog = useMemo(() => {
		if (!catalog) return [];
		return catalog
			.map((src) => {
				const plugins = src.plugins.filter((entry) => {
					if (!needle) return true;
					const hay = [
						entry.id,
						localize(entry.name),
						localize(entry.description),
						entry.author ?? "",
						...(entry.tags ?? []),
					]
						.join(" ")
						.toLowerCase();
					return hay.includes(needle);
				});
				return { ...src, plugins };
			})
			.filter((src) => src.plugins.length > 0 || (src.error && !needle));
	}, [catalog, needle, localize]);

	const pendingName =
		pending === null
			? null
			: pending.kind === "store"
				? localize(pending.entry.name)
				: zipText(pending.preview, pending.preview.manifest.name, locale);
	const pendingPermissions =
		pending === null ? [] : pending.kind === "store" ? pending.entry.permissions : pending.preview.manifest.permissions;
	const pendingNewPermissions =
		pending === null
			? []
			: pending.kind === "store"
				? (pending.entry.newPermissions ?? [])
				: pending.preview.newPermissions;
	const pendingUpdate =
		pending === null ? false : pending.kind === "store" ? pending.entry.update : pending.preview.update;
	const pendingPersistent =
		pending === null
			? false
			: pending.kind === "store"
				? !!pending.entry.persistent
				: !!pending.preview.manifest.persistent;
	const pendingOfficial = pending?.kind === "store" ? pending.official : false;
	const pendingLocalMeta =
		pending?.kind === "zip"
			? { size: formatBytes(pending.preview.sizeBytes), hash: pending.preview.sha256.slice(0, 12) }
			: null;

	return (
		<>
			{/* Minimal Windhawk-style toolbar: Search + .zip + Refresh */}
			<div className="flex flex-wrap items-center gap-2">
				<div className="relative min-w-48 flex-1">
					<SearchIcon
						size={14}
						className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-faint"
					/>
					<Input
						aria-label={t("plugins.marketplace.searchPlaceholder")}
						className="w-full pl-8.5"
						placeholder={t("plugins.marketplace.searchPlaceholder")}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</div>
				{updatable.length > 0 && (
					<Button variant="primary" onClick={updateAllSafe} disabled={updatingAll}>
						<ArrowUpCircleIcon size={14} />
						{updatingAll
							? t("plugins.marketplace.updating")
							: t("plugins.marketplace.updateAll", { count: updatable.length })}
					</Button>
				)}
				<Button onClick={pickLocalZip}>
					<PackagePlusIcon size={14} />
					{t("plugins.marketplace.installZip")}
				</Button>
				<IconButton
					aria-label={t("plugins.marketplace.refresh")}
					title={t("plugins.marketplace.refresh")}
					onClick={load}
					disabled={!catalog}
				>
					<RefreshCwIcon size={14} />
				</IconButton>
			</div>

			{hasThirdParty && <TrustNotice />}
			{bannerError && (
				<Card className="py-2.5">
					<Desc tone="error">{bannerError}</Desc>
				</Card>
			)}

			{!catalog ? (
				<Empty className="py-10">{t("plugins.marketplace.loading")}</Empty>
			) : !catalog.length ? (
				<Card className="flex flex-col items-center gap-3 py-8">
					<Empty>{t("plugins.marketplace.empty")}</Empty>
					<Button onClick={onSources}>{t("plugins.tabs.sources")}</Button>
				</Card>
			) : !filteredCatalog.length ? (
				<Card className="flex flex-col items-center gap-2 py-8">
					<Empty>{t("plugins.marketplace.noResults")}</Empty>
				</Card>
			) : (
				filteredCatalog.map(({ source, official, name, plugins, error: sourceError, cached, fetchedAt }) => (
					<section key={source.id} className="flex flex-col gap-2">
						{(catalog.length > 1 || cached) && (
							<div className="flex flex-wrap items-center justify-between gap-2 px-1">
								<SectionLabel>{localize(name) || source.label}</SectionLabel>
								{cached && (
									<span className="inline-flex items-center gap-1.5 text-[11.5px] text-warn">
										<CloudOffIcon size={12} />
										{t("plugins.marketplace.cachedNotice", { time: formatClockTime(fetchedAt) })}
									</span>
								)}
							</div>
						)}
						{sourceError && !cached && (
							<Card className="py-3">
								<Desc tone="error">{t("plugins.marketplace.error", { error: sourceError })}</Desc>
							</Card>
						)}
						<div className="grid grid-cols-2 gap-3">
							{plugins.map((entry) => (
								<ExploreCard
									key={entry.id}
									entry={entry}
									official={official}
									busy={updatingId === entry.id}
									onOpen={() => setDetail({ source, official, entry })}
									onConfigure={() => navigate(`/plugins/${entry.id}`)}
									onInstall={() => void requestInstallOrUpdate(source, official, entry)}
								/>
							))}
						</div>
					</section>
				))
			)}

			{/* Clean Plugin Detail Modal */}
			<Dialog open={detail !== null} wide aria-labelledby={detailTitleId} onBackdrop={() => setDetail(null)}>
				{detail && (
					<PluginDetailBody
						titleId={detailTitleId}
						entry={detail.entry}
						official={detail.official}
						busy={updatingId === detail.entry.id}
						onClose={() => setDetail(null)}
						onConfigure={() => {
							const id = detail.entry.id;
							setDetail(null);
							navigate(`/plugins/${id}`);
						}}
						onInstall={() => void requestInstallOrUpdate(detail.source, detail.official, detail.entry)}
					/>
				)}
			</Dialog>

			{/* Permission Review / Confirmation Modal (Store & Local .zip) */}
			<ConfirmInstall
				name={pendingName}
				update={pendingUpdate}
				official={pendingOfficial}
				localMeta={pendingLocalMeta}
				permissions={pendingPermissions}
				newPermissions={pendingNewPermissions}
				persistent={pendingPersistent}
				busy={busy}
				error={error}
				onCancel={() => setPending(null)}
				onAccept={acceptPending}
			/>
		</>
	);
}

/** Minimal Windhawk Explore-style card: icon, title, concise description, action. */
function ExploreCard({
	entry,
	official,
	busy,
	onOpen,
	onConfigure,
	onInstall,
}: {
	entry: CatalogEntry;
	official: boolean;
	busy: boolean;
	onOpen: () => void;
	onConfigure: () => void;
	onInstall: () => void;
}) {
	const t = useT();
	const localize = useLocalize();
	const action = !entry.compatible ? (
		<Chip icon={<TriangleAlertIcon size={12} />}>{t("plugins.marketplace.incompatible")}</Chip>
	) : entry.update ? (
		<Button variant="primary" onClick={onInstall} disabled={busy}>
			{busy ? t("plugins.marketplace.updating") : t("plugins.marketplace.update", { version: entry.version })}
		</Button>
	) : entry.installed ? (
		<Button onClick={onConfigure}>
			<Settings2Icon size={13} />
			{t("plugins.marketplace.configure")}
		</Button>
	) : entry.installedFromOther ? (
		<Chip>{t("plugins.marketplace.installedOther")}</Chip>
	) : (
		<Button variant="primary" onClick={onInstall} disabled={busy}>
			{t("plugins.marketplace.install")}
		</Button>
	);

	return (
		<Card className="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-white/[0.055]">
			<button
				type="button"
				onClick={onOpen}
				className="flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-accent"
			>
				<div className="flex items-center gap-2.5">
					{entry.icon ? (
						<img src={entry.icon} alt="" width={24} height={24} className="flex-none rounded-md" />
					) : (
						<span className="size-6 flex-none rounded-md bg-white/8" />
					)}
					<span className="truncate text-[14px] font-semibold">{localize(entry.name)}</span>
					{official && (
						<BadgeCheckIcon
							size={14}
							className="flex-none text-accent"
							aria-label={t("plugins.marketplace.officialBadge")}
						/>
					)}
				</div>
				{entry.description && <Desc className="line-clamp-2 min-h-[2.6em]">{localize(entry.description)}</Desc>}
			</button>
			<div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-0.5">
				<span className="text-[11.5px] text-text-faint tabular-nums">
					{t("plugins.version", { version: entry.version })}
				</span>
				{action}
			</div>
		</Card>
	);
}

function PluginDetailBody({
	titleId,
	entry,
	official,
	busy,
	onClose,
	onConfigure,
	onInstall,
}: {
	titleId: string;
	entry: CatalogEntry;
	official: boolean;
	busy: boolean;
	onClose: () => void;
	onConfigure: () => void;
	onInstall: () => void;
}) {
	const t = useT();
	const localize = useLocalize();
	const openHome = () =>
		entry.homepage &&
		(isTauri ? command("open_external", { url: entry.homepage }) : window.open(entry.homepage, "_blank"));

	return (
		<>
			<div className="flex items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					{entry.icon ? (
						<img src={entry.icon} alt="" width={34} height={34} className="flex-none rounded-lg" />
					) : (
						<span className="size-8.5 flex-none rounded-lg bg-white/8" />
					)}
					<div className="min-w-0">
						<div className="flex items-center gap-2">
							<h2 id={titleId} className="truncate text-[17px] font-bold">
								{localize(entry.name)}
							</h2>
							{official && <OfficialChip />}
						</div>
						<p className="text-[12px] text-text-faint">
							{t("plugins.version", { version: entry.version })}
							{entry.author && ` · ${entry.author}`}
							{entry.sizeBytes ? ` · ${formatBytes(entry.sizeBytes)}` : ""}
						</p>
					</div>
				</div>
				<IconButton
					size="sm"
					aria-label={t("plugins.confirm.cancel")}
					title={t("plugins.confirm.cancel")}
					onClick={onClose}
				>
					<XIcon size={14} />
				</IconButton>
			</div>

			{entry.description && <p className="text-[13px]/relaxed text-text-dim">{localize(entry.description)}</p>}

			{!!entry.screenshots?.length && (
				<div className="flex gap-2 overflow-x-auto pb-1">
					{entry.screenshots.map((shot) => (
						<img
							key={shot}
							src={shot}
							alt=""
							className="h-32 w-auto flex-none rounded-lg border border-white/10 object-cover"
						/>
					))}
				</div>
			)}

			{entry.changelog && (
				<div className="rounded-xl bg-white/4 px-3.5 py-2.5">
					<SectionLabel className="mb-1 block">{t("plugins.marketplace.changelog")}</SectionLabel>
					<p className="text-[12.5px]/relaxed text-text-dim">{localize(entry.changelog)}</p>
				</div>
			)}

			<div className="rounded-xl bg-white/4 px-3.5 py-2.5">
				<SectionLabel className="mb-1 block">{t("plugins.page.permissions")}</SectionLabel>
				{entry.permissions.length ? (
					<PermissionList permissions={entry.permissions} highlight={entry.update ? entry.newPermissions : undefined} />
				) : (
					<p className="text-[12.5px] text-text-dim">{t("plugins.confirm.none")}</p>
				)}
				{entry.persistent && <p className="mt-1.5 text-[12px] text-warn">{t("plugins.confirm.persistent")}</p>}
			</div>

			<div className="mt-1 flex flex-wrap items-center justify-between gap-2">
				<div>
					{entry.homepage && (
						<LinkButton onClick={openHome} className="inline-flex items-center gap-1.5">
							<ExternalLinkIcon size={12} />
							{entry.homepage.replace(/^https:\/\//, "")}
						</LinkButton>
					)}
				</div>
				<div className="flex items-center gap-2">
					<Button onClick={onClose}>{t("plugins.confirm.cancel")}</Button>
					{!entry.compatible ? (
						<Chip icon={<TriangleAlertIcon size={12} />}>{t("plugins.marketplace.incompatible")}</Chip>
					) : entry.update ? (
						<Button variant="primary" onClick={onInstall} disabled={busy}>
							{busy ? t("plugins.marketplace.updating") : t("plugins.marketplace.update", { version: entry.version })}
						</Button>
					) : entry.installed ? (
						<Button variant="primary" onClick={onConfigure}>
							<Settings2Icon size={13} />
							{t("plugins.marketplace.configure")}
						</Button>
					) : entry.installedFromOther ? (
						<Chip>{t("plugins.marketplace.installedOther")}</Chip>
					) : (
						<Button variant="primary" onClick={onInstall} disabled={busy}>
							{t("plugins.marketplace.install")}
						</Button>
					)}
				</div>
			</div>
		</>
	);
}

function Sources() {
	const t = useT();
	const confirmTitleId = useId();
	const [sources, setSources] = useState<PluginSource[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	/** The source waiting for the user to accept the warning. */
	const [confirming, setConfirming] = useState<string | null>(null);
	const load = useCallback(async () => setSources((await command<PluginSource[]>("plugin_sources")) ?? []), []);
	useEffect(() => {
		void load();
	}, [load]);

	const hasOfficial = sources.some((s) => s.id === OFFICIAL_SOURCE_ID);

	const ask = () => {
		if (!input.trim() || busy) return;
		setError(null);
		setConfirming(input.trim());
	};
	const add = async () => {
		setConfirming(null);
		setBusy(true);
		setError(null);
		try {
			await command("plugin_source_add", { input });
			setInput("");
			await load();
		} catch (e) {
			setError(message(e));
		} finally {
			setBusy(false);
		}
	};
	const restoreOfficial = async () => {
		setBusy(true);
		setError(null);
		try {
			await command("plugin_restore_official");
			await load();
		} catch (e) {
			setError(message(e));
		} finally {
			setBusy(false);
		}
	};
	const remove = async (id: string) => {
		await command("plugin_source_remove", { id });
		await load();
	};

	return (
		<>
			<Card>
				<Block>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<RowText label={t("plugins.tabs.sources")} desc={t("plugins.sources.desc")} />
						{!hasOfficial && (
							<Button onClick={restoreOfficial} disabled={busy}>
								<RotateCcwIcon size={13} />
								{t("plugins.sources.restoreOfficial")}
							</Button>
						)}
					</div>
					{sources.length ? (
						<List>
							{sources.map((s) => (
								<ListItem key={s.id} name={s.label}>
									<div className="flex items-center gap-2">
										{s.id === OFFICIAL_SOURCE_ID && <OfficialChip />}
										<IconButton
											size="sm"
											tone="danger"
											aria-label={t("plugins.sources.remove")}
											title={t("plugins.sources.remove")}
											onClick={() => remove(s.id)}
										>
											<XIcon size={11} />
										</IconButton>
									</div>
								</ListItem>
							))}
						</List>
					) : (
						<Desc>{t("plugins.sources.empty")}</Desc>
					)}
					<div className="flex gap-2">
						<Input
							aria-label={t("plugins.sources.placeholder")}
							className="flex-1"
							placeholder={t("plugins.sources.placeholder")}
							value={input}
							onChange={(e) => setInput(e.target.value)}
							onKeyDown={(e) => e.key === "Enter" && ask()}
						/>
						<Button variant="primary" onClick={ask} disabled={busy || !input.trim()}>
							{busy ? t("plugins.sources.adding") : t("plugins.sources.add")}
						</Button>
					</div>
					{error && <Desc tone="error">{error}</Desc>}
				</Block>
			</Card>
			<Dialog open={confirming !== null} aria-labelledby={confirmTitleId} onBackdrop={() => setConfirming(null)}>
				<h2 id={confirmTitleId} className="text-[17px] font-bold break-all">
					{t("plugins.sources.confirm.title", { source: confirming ?? "" })}
				</h2>
				<p className="flex items-start gap-2 rounded-lg bg-warn/8 px-3 py-2 text-[12.5px]/snug text-text-dim">
					<ShieldAlertIcon size={14} className="mt-0.5 flex-none text-warn" />
					{t("plugins.sources.confirm.body")}
				</p>
				<div className="mt-1 flex justify-end gap-2">
					<Button onClick={() => setConfirming(null)}>{t("plugins.confirm.cancel")}</Button>
					<Button variant="primary" onClick={add}>
						{t("plugins.sources.confirm.accept")}
					</Button>
				</div>
			</Dialog>
		</>
	);
}
