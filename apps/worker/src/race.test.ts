import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { logShotResponseSchema, shotsResponseSchema } from "@dial-in/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { cacheStatus, freshStorage, GOOD_BREW, get, ORIGIN, post } from "./helpers.ts";
import worker from "./index.ts";

beforeEach(freshStorage);

/** The real D1, except that the answer to the list query is held back by `delay`. */
const slowList = (delay: () => Promise<void>) =>
  new Proxy(env.DIALIN_DB, {
    get(db, key) {
      if (key !== "prepare") return Reflect.get(db, key);
      return (sql: string) => {
        const statement = db.prepare(sql);
        if (!sql.includes("ORDER BY created_at DESC")) return statement;
        return {
          bind: (...values: unknown[]) => ({
            async run() {
              const result = await statement.bind(...values).run();
              await delay();
              return result;
            },
          }),
        };
      };
    },
  });

async function readSlowly(delay: () => Promise<void>) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`${ORIGIN}/api/shots`),
    { ...env, DIALIN_DB: slowList(delay) },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}
const log = async () =>
  logShotResponseSchema.parse(await (await post("/api/shots", GOOD_BREW)).json()).shot.id;
const ids = async (res: Response) =>
  shotsResponseSchema.parse(await res.json()).shots.map((shot) => shot.id);

it("a slow read cannot bring back the list from before a shot was logged", async () => {
  const queried = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const slow = readSlowly(async () => {
    queried.resolve();
    await release.promise;
  });
  await queried.promise;
  const id = await log();
  release.resolve();
  // This reader asked before the shot was saved, so the old list is a fair answer to it.
  expect(await ids(await slow)).not.toContain(id);

  const next = await get("/api/shots");
  expect(cacheStatus(next)).toBe("MISS");
  expect(await ids(next)).toContain(id);
});

it("a list that could not be checked is not kept", async () => {
  const noVersion = new Proxy(env.DIALIN_DB, {
    get: (db, key) =>
      key === "prepare"
        ? (sql: string) => {
            if (sql.startsWith("SELECT (SELECT MAX")) throw new Error("D1 went away");
            return db.prepare(sql);
          }
        : Reflect.get(db, key),
  });
  const ctx = createExecutionContext();
  const request = new Request(`${ORIGIN}/api/shots`);
  const res = await worker.fetch(request, { ...env, DIALIN_DB: noVersion }, ctx);
  await waitOnExecutionContext(ctx);
  expect(await ids(res)).toHaveLength(8);
  expect(cacheStatus(await get("/api/shots"))).toBe("MISS");
});

it("readers and writers at once never leave an old list in the cache", async () => {
  // A fixed seed, so every run tries the same delays.
  let seed = 7;
  const upTo = (ms: number) => {
    seed = (seed * 48271) % 2147483647;
    return new Promise<void>((resolve) => setTimeout(resolve, seed % ms));
  };
  const rounds = 40;
  let old = 0;
  const quiet = vi.spyOn(console, "log").mockImplementation(() => {});
  for (let round = 0; round < rounds; round++) {
    await freshStorage();
    const readers = Array.from({ length: 4 }, async () => {
      await upTo(6);
      await readSlowly(() => upTo(8));
    });
    await upTo(6);
    const [id] = await Promise.all([log(), ...readers]);
    if (!(await ids(await get("/api/shots"))).includes(id)) old++;
  }
  quiet.mockRestore();
  console.info(`race: ${old} of ${rounds} rounds left an old list in the cache`);
  expect(old).toBe(0);
}, 40_000);
