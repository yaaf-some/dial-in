import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { healthResponseSchema, TELEMETRY_HEADERS } from "@dial-in/shared";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  expectError,
  freshStorage,
  GOOD_BREW,
  get,
  ORIGIN,
  post,
  segments,
} from "./helpers.ts";
import worker from "./index.ts";

beforeAll(freshStorage);
afterEach(() => vi.restoreAllMocks());

const SECRET = "D1_ERROR: no such table: secret_table";
const brokenDb = {
  prepare() {
    throw new Error(SECRET);
  },
} as unknown as D1Database;
const call = (path: string, overrides: Partial<Env> = {}, init: RequestInit = {}) =>
  worker.fetch(
    new Request(`${ORIGIN}${path}`, init) as Parameters<typeof worker.fetch>[0],
    { ...env, ...overrides },
    createExecutionContext(),
  );

function expectTelemetry(res: Response) {
  const header = (name: keyof typeof TELEMETRY_HEADERS) =>
    res.headers.get(TELEMETRY_HEADERS[name]);
  expect(header("commit")).toBe(env.GIT_SHA);
  expect(header("ring")).toBe("stable");
  expect(header("isolate")).toMatch(/^(cold|warm)$/);
  expect(header("cache")).toMatch(/^(HIT|MISS|PURGED|BYPASS)$/);
  expect(header("traceId")).toMatch(/^[0-9a-f]{32}$/);
  expect(header("pop")).toBeTruthy();
  expect(segments(res)[0]?.name).toBe("edge");
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
}

it("is cold once per isolate and warm after that", async () => {
  const states = [];
  for (let i = 0; i < 3; i++) {
    const res = await get("/api/health");
    const body = healthResponseSchema.parse(await res.json());
    expect(body.isolate).toBe(res.headers.get(TELEMETRY_HEADERS.isolate));
    states.push(body.isolate);
  }
  expect(states).toEqual(["cold", "warm", "warm"]);
});

it("describes a 200", async () => {
  const res = await get("/api/health");
  expect(res.status).toBe(200);
  expectTelemetry(res);
  expect(healthResponseSchema.parse(await res.json())).toMatchObject({
    ok: true,
    commit: env.GIT_SHA,
  });
});

it.each([
  ["GET", "/api/nope"],
  ["DELETE", "/api/shots"],
])("describes a 404 for %s %s", async (method, path) => {
  const res = await call(path, {}, { method });
  expectTelemetry(res);
  expect(segments(res).map((s) => s.name)).toEqual(["edge"]);
  await expectError(res, 404, "not_found");
});

it("describes a 500 and keeps the cause in the log", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const res = await call("/api/shots", { DIALIN_DB: brokenDb });
  expectTelemetry(res);
  expect(JSON.stringify(await expectError(res, 500, "internal"))).not.toContain("secret");
  expect(log.mock.calls.join()).toContain(SECRET);
});

it("health turns 503 when D1 fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const res = await call("/api/health", { DIALIN_DB: brokenDb });
  expect(res.status).toBe(503);
  expectTelemetry(res);
  const text = await res.text();
  expect(healthResponseSchema.parse(JSON.parse(text)).ok).toBe(false);
  expect(text).not.toContain("secret");
});

it("serves the defaults when KV fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const brokenKv = { get: () => Promise.reject(new Error("KV down")) };
  const res = await call("/api/shots", {
    DIALIN_CONFIG: brokenKv as unknown as KVNamespace,
  });
  expect(res.status).toBe(200);
  expectTelemetry(res);
});

it("names only work that ran and measures it", async () => {
  const res = await post("/api/evaluate", GOOD_BREW, { ring: "canary" });
  expect(segments(res).map(({ name, desc }) => ({ name, desc }))).toEqual([
    { name: "edge", desc: "Worker total" },
    { name: "engine", desc: "v2-canary" },
  ]);

  // A query that takes 30 ms has to show up as at least that, inside the edge total.
  const slowDb = {
    prepare: () => ({
      async run() {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return { results: [], meta: { duration: 1.25 } };
      },
    }),
  } as unknown as D1Database;
  const byName = Object.fromEntries(
    segments(await call("/api/health", { DIALIN_DB: slowDb })).map((s) => [s.name, s]),
  );
  expect(byName.d1?.desc).toBe("SELECT 1");
  expect(byName.d1?.durMs).toBeGreaterThanOrEqual(29);
  expect(byName.edge?.durMs).toBeGreaterThanOrEqual(byName.d1?.durMs ?? Infinity);
  expect(byName.sql).toEqual({ name: "sql", durMs: 1.25, desc: "D1 reported" });
});

it("reports the location Cloudflare gives it, and LOCAL without one", async () => {
  const pop = async (init: RequestInit) =>
    (await call("/api/health", {}, init)).headers.get(TELEMETRY_HEADERS.pop);
  expect(await pop({ cf: { colo: "DUS" } } as RequestInit)).toBe("DUS");
  expect(await pop({})).toBe("LOCAL");
});

it("continues a valid traceparent and ignores a broken one", async () => {
  const id = "4bf92f3577b34da6a3ce929d0e0e4736";
  const traceFor = async (traceparent: string) =>
    (await get("/api/health", { headers: { traceparent } })).headers.get(
      TELEMETRY_HEADERS.traceId,
    );
  expect(await traceFor(`00-${id}-00f067aa0ba902b7-01`)).toBe(id);
  for (const bad of [
    `00-${id}-0000000000000000-01`,
    `00-${"0".repeat(32)}-00f067aa0ba902b7-01`,
    id,
  ]) {
    expect(await traceFor(bad)).toMatch(/^(?!4bf92f35|0{32})[0-9a-f]{32}$/);
  }
});

it("logs one line per request without the session or the address", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const session = crypto.randomUUID();
  const res = await get("/api/shots?secret=1", {
    session,
    headers: { "CF-Connecting-IP": "203.0.113.9" },
  });
  expect(log).toHaveBeenCalledTimes(1);
  const line = String(log.mock.calls[0]?.[0]);
  expect(JSON.parse(line)).toEqual({
    traceId: res.headers.get(TELEMETRY_HEADERS.traceId),
    path: "/api/shots",
    status: 200,
    cache: res.headers.get(TELEMETRY_HEADERS.cache),
    ring: "stable",
    ms: expect.any(Number),
  });
  expect(line).not.toMatch(new RegExp(`${session}|203\\.0\\.113\\.9`));
});
