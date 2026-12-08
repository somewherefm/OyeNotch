import type { IslandModule } from "../core/types";
import { activitiesModule } from "./activities";
import { aiAgentsModule } from "./ai-agents";
import { askModule } from "./ask";
import { clipboardModule } from "./clipboard";
import { clockModule } from "./clock";
import { controlCenterModule } from "./control-center";
import { devCockpitModule } from "./dev-cockpit";
import { findModule } from "./find";
import { githubModule } from "./github";
import { hydrationModule } from "./hydration";
import { monitorModule } from "./monitor";
import { musicModule } from "./music";
import { notesModule } from "./notes";
import { notificationsModule } from "./notifications";
import { phoneBridgeModule } from "./phone-bridge";
import { shelfModule } from "./shelf";
import { wallpaperModule } from "./wallpaper";
import { weatherModule } from "./weather";

/**
 * Every module the island knows about, in tab order.
 *
 * Each module is a self-contained folder (`src/modules/<name>/`) with its own
 * components, hooks and CSS, exporting an `IslandModule` (see `core/types.ts`).
 * If it needs data from the OS, add a matching provider in
 * `src-tauri/src/providers/<name>/`.
 */
export const modules: IslandModule[] = [
	aiAgentsModule,
	clipboardModule,
	clockModule,
	musicModule,
	monitorModule,
	controlCenterModule,
	devCockpitModule,
	phoneBridgeModule,
	wallpaperModule,
	weatherModule,
	notesModule,
	notificationsModule,
	findModule,
	shelfModule,
	githubModule,
	activitiesModule,
	askModule,
	hydrationModule,
];
