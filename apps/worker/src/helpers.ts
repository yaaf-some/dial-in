import { applyD1Migrations, type D1Migration, reset } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { errorResponseSchema, type Ring, TELEMETRY_HEADERS } from "@dial-in/shared";
import { expect } from "vitest";
import { forgetFlags } from "./flags.ts";

export const ORIGIN = "https://dialin.test";
export const edgeCache = (caches as CacheStorage & { default: Cache }).default;

export const GOOD_BREW = {
  method: "espresso_51",
  roast: "medium_dark",
  doseG: 15,
  yieldG: 33,
  timeS: 28,
  tempC: 94,
  perceivedTaste: "balanced",
} as const;

/** Empty D1, KV, cache and limiters, then the real migrations. */
export async function freshStorage() {
  await reset();
  forgetFlags();
  const { TEST_MIGRATIONS } = env as unknown as { TEST_MIGRATIONS: D1Migration[] };
  await applyD1Migrations(env.DIALIN_DB, TEST_MIGRATIONS);
  await edgeCache.delete(`${ORIGIN}/api/shots`);
  await edgeCache.delete(`${ORIGIN}/api/recipes`);
}

export async function setFlag(key: string, value: string) {
  await env.DIALIN_CONFIG.put(key, value);
  forgetFlags();
}

interface Options {
  session?: string;
  ring?: Ring;
  headers?: Record<string, string>;
}

const headersFor = ({ session, ring, headers }: Options) => {
  const cookies = [
    session && `dialin_session=${session}`,
    ring && `dialin_ring=${ring}`,
  ].filter(Boolean);
  return { ...(cookies.length > 0 && { Cookie: cookies.join("; ") }), ...headers };
};

export const get = (path: string, options: Options = {}) =>
  exports.default.fetch(`${ORIGIN}${path}`, { headers: headersFor(options) });

export const post = (path: string, body: unknown, options: Options = {}) =>
  exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headersFor(options) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

export const cacheStatus = (res: Response) => res.headers.get(TELEMETRY_HEADERS.cache);

export const segments = (res: Response) =>
  (res.headers.get("Server-Timing") ?? "").split(", ").map((part) => {
    const match = /^(\w+);dur=(\d+(?:\.\d+)?);desc="([^"]+)"$/.exec(part);
    if (!match) throw new Error(`Malformed Server-Timing segment: ${part}`);
    return { name: match[1], durMs: Number(match[2]), desc: match[3] };
  });

export async function expectError(res: Response, status: number, code: string) {
  const { error } = errorResponseSchema.parse(await res.json());
  expect({ status: res.status, code: error.code }).toEqual({ status, code });
  return error;
}

export const countShots = async () =>
  (await env.DIALIN_DB.prepare("SELECT COUNT(*) AS n FROM shots").first<number>("n")) ??
  0;
