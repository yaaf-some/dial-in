import { env } from "cloudflare:workers";
import {
  evaluateBrew,
  METHODS,
  recipesResponseSchema,
  shotsResponseSchema,
} from "@dial-in/shared";
import { beforeAll, expect, it } from "vitest";
import { freshStorage, get } from "./helpers.ts";

beforeAll(freshStorage);

it("seeds 6 recipes that sit inside the v2 targets for their roast", async () => {
  const { recipes } = recipesResponseSchema.parse(
    await (await get("/api/recipes")).json(),
  );
  expect(recipes).toHaveLength(6);
  expect(new Set(recipes.map((r) => r.method))).toEqual(new Set(METHODS));
  expect(new Set(recipes.map((r) => r.roast)).size).toBe(4);
  for (const recipe of recipes) {
    const { targets, ratio, score } = evaluateBrew(recipe, "v2-canary");
    const measured = { ...recipe, ratio };
    for (const dial of ["doseG", "ratio", "timeS", "tempC"] as const) {
      const [lo, hi] = targets[dial];
      expect(measured[dial], `${recipe.id} ${dial}`).toBeGreaterThanOrEqual(lo);
      expect(measured[dial], `${recipe.id} ${dial}`).toBeLessThanOrEqual(hi);
    }
    expect(score, recipe.id).toBe(100);
  }
});

it("seeds 8 shots that say exactly what the engine says", async () => {
  const { shots } = shotsResponseSchema.parse(await (await get("/api/shots")).json());
  expect(shots).toHaveLength(8);
  for (const shot of shots) {
    const now = evaluateBrew(shot, shot.engineVersion);
    expect(
      { id: shot.id, score: shot.score, advice: shot.adviceSummary },
      "The engine changed. Put its new output in migrations/0002_seed.sql, or in a new migration once 0002 has shipped.",
    ).toEqual({ id: shot.id, score: now.score, advice: now.advice.summary });
    expect(shot.isSeeded).toBe(true);
  }
});

it("links each seeded shot to a recipe with the same method and roast", async () => {
  const { results } = await env.DIALIN_DB.prepare(
    `SELECT shots.id FROM shots LEFT JOIN recipes ON recipes.id = shots.recipe_id
     WHERE recipes.method IS NOT shots.method OR recipes.roast IS NOT shots.roast`,
  ).run();
  expect(results).toEqual([]);
});
