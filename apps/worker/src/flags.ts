// Each isolate remembers a flag for this long, because most requests need one and KV reads
// are the first free quota to run out. KV caches at the edge for as long again, so a
// flipped flag reaches everyone within about two minutes.
const TTL_S = 60;

const remembered = new Map<string, { value: Promise<string | null>; until: number }>();

/** For tests, which change flags faster than the real world does. */
export const forgetFlags = () => remembered.clear();

/** Rejects when KV cannot be read. A failure is not remembered. */
function read(kv: KVNamespace, key: string): Promise<string | null> {
  const known = remembered.get(key);
  if (known && known.until > Date.now()) return known.value;
  const value = kv.get(key, { type: "text", cacheTtl: TTL_S }).catch((error) => {
    remembered.delete(key);
    console.error(JSON.stringify({ event: "flag_read_failed", key, error: `${error}` }));
    throw error;
  });
  remembered.set(key, { value, until: Date.now() + TTL_S * 1000 });
  return value;
}

/** A flag that cannot be read falls back to its default instead of taking the API down. */
const readOr = (kv: KVNamespace, key: string) => read(kv, key).catch(() => null);

export async function canaryDefaultPct(kv: KVNamespace): Promise<number> {
  const raw = (await readOr(kv, "canary_default_pct"))?.trim() ?? "";
  const pct = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
  return pct <= 100 ? pct : 0;
}

/** Off when KV cannot be read: a kill switch that fails open is not one. */
export async function writesEnabled(kv: KVNamespace): Promise<boolean> {
  try {
    return (await read(kv, "writes_enabled"))?.trim().toLowerCase() !== "false";
  } catch {
    return false;
  }
}

export async function bannerNotice(kv: KVNamespace): Promise<string | null> {
  return (await readOr(kv, "banner_notice"))?.trim() || null;
}
