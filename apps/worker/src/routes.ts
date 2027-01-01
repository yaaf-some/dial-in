import {
  brewInputSchema,
  CACHE_BYPASS_HEADER,
  ENGINE_FOR_RING,
  evaluateBrew,
  RING_COOKIE,
  type Ring,
  shotInputSchema,
} from "@dial-in/shared";
import { type Context, Hono } from "hono";
import { getCookie } from "hono/cookie";
import { cachedJson, purge } from "./cache.ts";
import { insertShot, listRecipes, listShots, ping, shotsVersion } from "./db.ts";
import { bannerNotice, canaryDefaultPct, writesEnabled } from "./flags.ts";
import { ApiError, limit, readJson, requireSameOriginJson } from "./guards.ts";
import { Telemetry } from "./telemetry.ts";
import { readSession, resolveRing, writeSession } from "./visitor.ts";

type AppEnv = {
  Bindings: Env;
  Variables: { tel: Telemetry; sessionId: string; ring: Promise<Ring> };
};

export const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const tel = new Telemetry(c.req.raw, c.env.GIT_SHA);
  const session = readSession(c);
  // Started here and awaited later, so a cache hit does not queue behind the flag read.
  const ring = resolveRing(c.env.DIALIN_CONFIG, getCookie(c, RING_COOKIE), session.id);
  c.set("tel", tel);
  c.set("sessionId", session.id);
  c.set("ring", ring);
  await next();

  const { headers } = c.res;
  // The browser must ask every time, or its own cache would hide what the edge did.
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  if (session.isNew) writeSession(c, session.id);
  tel.finish(c.req.raw, c.res.headers, c.res.status, await ring);
});

app.notFound((c) =>
  c.json({ error: { code: "not_found", message: "No such endpoint." } }, 404),
);

app.onError((error, c) => {
  if (error instanceof ApiError) {
    const { code, message, status, headers } = error;
    return c.json({ error: { code, message } }, status, headers);
  }
  const { traceId } = c.get("tel");
  console.error(JSON.stringify({ event: "unhandled", traceId, error: error.message }));
  return c.json(
    { error: { code: "internal", message: "Something broke on our side." } },
    500,
  );
});

app.get("/api/health", async (c) => {
  const tel = c.get("tel");
  const { commit, pop, isolate } = tel;
  let ok = true;
  try {
    await ping(c.env.DIALIN_DB, tel);
  } catch (error) {
    ok = false;
    console.error(
      JSON.stringify({
        event: "health_d1_failed",
        traceId: tel.traceId,
        error: `${error}`,
      }),
    );
  }
  return c.json({ ok, commit, pop, isolate }, ok ? 200 : 503);
});

/**
 * A bypass always costs a database query, so it is limited. Normal reads are not, except
 * on workers.dev, where there is no cache and each one reaches the database too.
 */
async function wantsBypass(c: Context<AppEnv>) {
  const bypass = c.req.header(CACHE_BYPASS_HEADER) === "1";
  if (bypass || new URL(c.req.url).hostname.endsWith(".workers.dev")) {
    await limit(c.env, c.req.raw, c.get("sessionId"), 1);
  }
  return bypass;
}

app.get("/api/recipes", async (c) => {
  const tel = c.get("tel");
  const bypass = await wantsBypass(c);
  return cachedJson(c.req.raw, c.executionCtx, "/api/recipes", bypass, tel, async () => ({
    body: { recipes: await listRecipes(c.env.DIALIN_DB, tel) },
  }));
});

app.get("/api/shots", async (c) => {
  const tel = c.get("tel");
  const bypass = await wantsBypass(c);
  const db = c.env.DIALIN_DB;
  return cachedJson(c.req.raw, c.executionCtx, "/api/shots", bypass, tel, async () => {
    const { shots, version } = await listShots(db, tel);
    return {
      body: { shots },
      isOutdated: async () => (await shotsVersion(db, tel)) !== version,
    };
  });
});

app.get("/api/config", async (c) => {
  const kv = c.env.DIALIN_CONFIG;
  const [writes, banner, pct] = await Promise.all([
    writesEnabled(kv),
    bannerNotice(kv),
    canaryDefaultPct(kv),
  ]);
  return c.json({ writesEnabled: writes, bannerNotice: banner, canaryDefaultPct: pct });
});

app.post("/api/evaluate", async (c) => {
  requireSameOriginJson(c.req.raw);
  await limit(c.env, c.req.raw, c.get("sessionId"), 1);
  const input = await readJson(c.req.raw, brewInputSchema);
  const version = ENGINE_FOR_RING[await c.get("ring")];
  const evaluation = await c
    .get("tel")
    .time("engine", version, () => evaluateBrew(input, version));
  return c.json({ evaluation });
});

app.post("/api/shots", async (c) => {
  const tel = c.get("tel");
  requireSameOriginJson(c.req.raw);
  await limit(c.env, c.req.raw, c.get("sessionId"), 5);
  if (!(await writesEnabled(c.env.DIALIN_CONFIG))) {
    throw new ApiError(503, "writes_disabled", "Logging shots is paused right now.");
  }
  const input = await readJson(c.req.raw, shotInputSchema);
  const version = ENGINE_FOR_RING[await c.get("ring")];
  const evaluation = await tel.time("engine", version, () =>
    evaluateBrew(input, version),
  );
  const shot = await insertShot(c.env.DIALIN_DB, tel, input, evaluation);
  if (!shot) throw new ApiError(400, "unknown_recipe", "recipeId: no such recipe.");
  await purge(c.req.raw, "/api/shots", tel);
  return c.json({ shot, evaluation }, 201);
});
