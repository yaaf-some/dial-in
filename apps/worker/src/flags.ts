// Read live per request. KV keeps each value at the edge for this long, so a flipped
// flag reaches every location within about a minute.
const CACHE_TTL_S = 60;

/** A flag that cannot be read falls back to its default instead of taking the API down. */
async function read(kv: KVNamespace, key: string): Promise<string | null> {
  try {
    return await kv.get(key, { type: "text", cacheTtl: CACHE_TTL_S });
  } catch (error) {
    console.error(JSON.stringify({ event: "flag_read_failed", key, error: `${error}` }));
    return null;
  }
}

export async function canaryDefaultPct(kv: KVNamespace): Promise<number> {
  const raw = (await read(kv, "canary_default_pct"))?.trim() ?? "";
  const pct = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
  return pct <= 100 ? pct : 0;
}

export async function writesEnabled(kv: KVNamespace): Promise<boolean> {
  return (await read(kv, "writes_enabled"))?.trim().toLowerCase() !== "false";
}

export async function bannerNotice(kv: KVNamespace): Promise<string | null> {
  return (await read(kv, "banner_notice"))?.trim() || null;
}
