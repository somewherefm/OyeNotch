import { providerAction } from "../../core/bridge";
import { WALLPAPER_PROVIDER, type WallpaperItem } from "./types";

const MAX_CONCURRENT = 4;
const MAX_CACHE = 220;

const cache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

interface QueueJob {
	path: string;
	key: string;
	resolve: (url: string | null) => void;
}

const queue: QueueJob[] = [];
let active = 0;

export function thumbCacheKey(item: Pick<WallpaperItem, "path" | "modifiedMs" | "size">): string {
	return `${item.path}|${item.modifiedMs}|${item.size}`;
}

export function getCachedThumb(item: Pick<WallpaperItem, "path" | "modifiedMs" | "size">): string | undefined {
	return cache.get(thumbCacheKey(item));
}

export function requestThumb(item: Pick<WallpaperItem, "path" | "modifiedMs" | "size">): Promise<string | null> {
	const key = thumbCacheKey(item);
	const hit = cache.get(key);
	if (hit) return Promise.resolve(hit);

	const pending = inFlight.get(key);
	if (pending) return pending;

	const promise = new Promise<string | null>((resolve) => {
		queue.push({ path: item.path, key, resolve });
		pump();
	});
	inFlight.set(key, promise);
	return promise;
}

function pump() {
	while (active < MAX_CONCURRENT && queue.length > 0) {
		const job = queue.shift();
		if (!job) break;
		active += 1;
		void providerAction<{ dataUrl?: string }>(WALLPAPER_PROVIDER, "thumbnail", { path: job.path })
			.then((res) => {
				const url = typeof res?.dataUrl === "string" && res.dataUrl.length > 0 ? res.dataUrl : null;
				if (url) {
					if (cache.size >= MAX_CACHE) {
						const oldest = cache.keys().next().value;
						if (oldest) cache.delete(oldest);
					}
					cache.set(job.key, url);
				}
				job.resolve(url);
			})
			.catch(() => job.resolve(null))
			.finally(() => {
				active -= 1;
				inFlight.delete(job.key);
				pump();
			});
	}
}
