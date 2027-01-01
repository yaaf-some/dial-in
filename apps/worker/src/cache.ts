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

interface Loaded {
  body: unknown;
  /** Asks the database whether `body` is out of date by now. */
  isOutdated?: () => Promise<boolean>;
}

/**
 * Serves `path` from this location's cache, or loads it and stores it. Only the JSON is
 * stored: headers and cookies that belong to one request are added to the reply later.
 */
export async function cachedJson(
  request: Request,
  ctx: Pick<ExecutionContext, "waitUntil">,
  path: CachedPath,
  bypass: boolean,
  tel: Telemetry,
  load: () => Promise<Loaded>,
): Promise<Response> {
  if (bypass) return jsonResponse(JSON.stringify((await load()).body));

  const key = cacheKey(request.url, path);
  const hit = await tel.time("cache", "", () => edgeCache().match(key));
  tel.cache = hit ? "HIT" : "MISS";
  if (hit) return jsonResponse(await hit.text());

  const { body, isOutdated } = await load();
  const json = JSON.stringify(body);
  // Awaited so that the very next read is a hit, and kept alive if the visitor leaves, so
  // that a copy is never stored without being checked.
  const stored = store(key, path, json, tel, isOutdated);
  ctx.waitUntil(stored);
  await stored;
  return jsonResponse(json);
}

/**
 * A write can save and purge between this request's query and its put, which would bring
 * the old list back for its whole max-age. So the copy is checked after it is stored: a
 * write that the check does not see will purge after the put, and removes the copy itself.
 */
async function store(
  key: string,
  path: CachedPath,
  json: string,
  tel: Telemetry,
  isOutdated: Loaded["isOutdated"],
) {
  const copy = jsonResponse(json, {
    "Cache-Control": `public, max-age=${CACHE_TTL_S[path]}`,
  });
  await tel.time("cache", "", () => edgeCache().put(key, copy));
  if (!isOutdated) return;
  // An unanswered check counts as outdated: a lost copy costs one query, an old one misleads.
  if (await isOutdated().catch(() => true)) {
    await tel.time("cache", "", () => edgeCache().delete(key));
  }
}

/** Clears this location only. Others keep their copy until its max-age runs out. */
export async function purge(request: Request, path: CachedPath, tel: Telemetry) {
  const key = cacheKey(request.url, path);
  const deleted = await tel.time("cache", "", () => edgeCache().delete(key));
  tel.cache = deleted ? "PURGED" : "MISS";
}
