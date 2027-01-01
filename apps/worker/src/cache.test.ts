import { env } from "cloudflare:workers";
import { logShotResponseSchema, shotsResponseSchema } from "@dial-in/shared";
import { beforeEach, expect, it } from "vitest";
import {
  cacheStatus,
  edgeCache,
  freshStorage,
  GOOD_BREW,
  get,
  ORIGIN,
  post,
  segments,
} from "./helpers.ts";

beforeEach(freshStorage);

const BYPASS = { headers: { "X-Dialin-Cache-Bypass": "1" } };
const readShots = async (res: Response) =>
  shotsResponseSchema.parse(await res.json()).shots;
const names = (res: Response) => segments(res).map((s) => s.name);

it("goes MISS, HIT, log a shot, PURGED, MISS with the new shot, HIT", async () => {
  const first = await get("/api/shots");
  expect(cacheStatus(first)).toBe("MISS");
  expect(names(first)).toEqual(["edge", "cache", "d1", "sql"]);
  await first.text();

  const hit = await get("/api/shots");
  expect(cacheStatus(hit)).toBe("HIT");
  expect(names(hit)).toEqual(["edge", "cache"]);
  expect(await readShots(hit)).toHaveLength(8);

  const logged = await post("/api/shots", { ...GOOD_BREW, recipeId: "night-shift-51" });
  expect(logged.status).toBe(201);
  expect(cacheStatus(logged)).toBe("PURGED");
  expect(names(logged)).toEqual(["edge", "cache", "d1", "engine", "sql"]);
  const { shot } = logShotResponseSchema.parse(await logged.json());

  const miss = await get("/api/shots");
  expect(cacheStatus(miss)).toBe("MISS");
  expect((await readShots(miss))[0]).toEqual(shot);

  const again = await get("/api/shots");
  expect(cacheStatus(again)).toBe("HIT");
  expect((await readShots(again))[0]).toEqual(shot);
});

it("says MISS, not PURGED, when a shot is logged and nothing was cached", async () => {
  const logged = await post("/api/shots", GOOD_BREW);
  expect(logged.status).toBe(201);
  expect(cacheStatus(logged)).toBe("MISS");
});

it.each(["/api/shots", "/api/recipes"])(
  "bypass on %s does not fill the cache",
  async (path) => {
    const bypassed = await get(path, BYPASS);
    expect(cacheStatus(bypassed)).toBe("BYPASS");
    expect(names(bypassed)).toEqual(["edge", "d1", "sql"]);
    expect(await edgeCache.match(`${ORIGIN}${path}`)).toBeUndefined();
    expect(cacheStatus(await get(path))).toBe("MISS");
  },
);

it("bypass does not read the cache", async () => {
  await get("/api/shots");
  await env.DIALIN_DB.prepare("DELETE FROM shots WHERE id = 'seed-shot-1'").run();
  expect(await readShots(await get("/api/shots"))).toHaveLength(8);
  expect(await readShots(await get("/api/shots", BYPASS))).toHaveLength(7);
});

it("ignores the query string, so it cannot be used to skip the cache", async () => {
  await get("/api/shots?a=1");
  expect(cacheStatus(await get("/api/shots?b=2"))).toBe("HIT");
});

it.each([
  ["/api/shots", 300],
  ["/api/recipes", 3600],
])("stores only JSON and a max-age for %s", async (path, ttl) => {
  const reply = await get(path);
  // Both sides matter: the reply had these headers and the stored copy does not.
  expect(reply.headers.get("Set-Cookie")).toContain("dialin_session=");
  expect(reply.headers.get("Cache-Control")).toBe("no-store");

  const stored = await edgeCache.match(`${ORIGIN}${path}`);
  expect(stored?.headers.get("Cache-Control")).toBe(`public, max-age=${ttl}`);
  expect(await stored?.text()).toBe(await reply.text());
  const leaked = [...(stored?.headers.keys() ?? [])].filter((name) =>
    /^(set-cookie|server-timing|x-dialin-)/.test(name),
  );
  expect(leaked).toEqual([]);

  const hit = await get(path);
  expect(cacheStatus(hit)).toBe("HIT");
  expect(hit.headers.get("Cache-Control")).toBe("no-store");
  expect(hit.headers.get("Set-Cookie")).not.toBe(reply.headers.get("Set-Cookie"));
});

it("returns the latest 25 shots, newest first", async () => {
  await env.DIALIN_DB.batch(
    Array.from({ length: 30 }, (_, i) =>
      env.DIALIN_DB.prepare(
        `INSERT INTO shots SELECT ?1, recipe_id, method, roast, dose_g, yield_g, time_s,
           temp_c, perceived_taste, engine_version, score, advice_summary, 0, ?2
         FROM shots WHERE id = 'seed-shot-1'`,
      ).bind(
        `new-${String(i).padStart(2, "0")}`,
        `2027-01-01T00:00:${String(i).padStart(2, "0")}.000Z`,
      ),
    ),
  );
  const ids = (await readShots(await get("/api/shots"))).map((s) => s.id);
  expect(ids).toEqual(
    Array.from({ length: 25 }, (_, i) => `new-${String(29 - i).padStart(2, "0")}`),
  );
});
