import type { Telemetry } from "./telemetry.ts";

export const CACHE_TTL_S = { "/api/recipes": 3600, "/api/shots": 300 } as const;
export type CachedPath = keyof typeof CACHE_TTL_S;

// The DOM types loaded for apps/web hide the `default` member that Workers add.
const edgeCache = () => (caches as CacheStorage & { default: Cache }).default;

/** Always https and never a query string, so one path is exactly one entry to purge. */
export const cacheKey = (requestUrl: string, path: CachedPath) =>
  `https://${new URL(requestUrl).host}${path}`;

const jsonResponse = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { "Content-Type": "application/json", ...headers } });

/**
 * Serves `path` from this location's cache, or loads it and stores it. Only the JSON is
 * stored: headers and cookies that belong to one request are added to the reply later.
 */
export async function cachedJson(
  request: Request,
  path: CachedPath,
  bypass: boolean,
  tel: Telemetry,
  load: () => Promise<unknown>,
): Promise<Response> {
  if (bypass) return jsonResponse(JSON.stringify(await load()));

  const key = cacheKey(request.url, path);
  const hit = await tel.time("cache", "", () => edgeCache().match(key));
  tel.cache = hit ? "HIT" : "MISS";
  if (hit) return jsonResponse(await hit.text());

  const body = JSON.stringify(await load());
  const copy = jsonResponse(body, {
    "Cache-Control": `public, max-age=${CACHE_TTL_S[path]}`,
  });
  // Awaited so that the very next read is a hit.
  await tel.time("cache", "", () => edgeCache().put(key, copy));
  return jsonResponse(body);
}

/** Clears this location only. Others keep their copy until its max-age runs out. */
export async function purge(request: Request, path: CachedPath, tel: Telemetry) {
  const key = cacheKey(request.url, path);
  const deleted = await tel.time("cache", "", () => edgeCache().delete(key));
  tel.cache = deleted ? "PURGED" : "MISS";
}
