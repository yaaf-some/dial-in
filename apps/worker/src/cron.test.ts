import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vitest";
import { countShots, freshStorage } from "./helpers.ts";
import worker from "./index.ts";

beforeEach(freshStorage);

const visitorIds = async () =>
  (
    await env.DIALIN_DB.prepare("SELECT id FROM shots WHERE is_seeded = 0").run<{
      id: string;
    }>()
  ).results
    .map((row) => row.id)
    .sort();

async function runCron() {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await worker.scheduled(createScheduledController(), env);
  const line = JSON.parse(String(log.mock.calls[0]?.[0]));
  log.mockRestore();
  return line;
}

it("keeps every seed and exactly the newest 100 visitor shots", async () => {
  const id = (i: number) => `v-${String(i).padStart(3, "0")}`;
  // Newer than the seeds, and three rows to each timestamp, so that the cut at 100 falls
  // inside a tie and only the id can decide it.
  const at = (i: number) =>
    new Date(Date.UTC(2027, 0, 1) + Math.floor((i + 1) / 3) * 1000);
  // The row to cut is neither the first nor the last of its tie to be inserted, so a
  // missing id tie-break shows whichever way SQLite walks the tie.
  const insertedAt = (i: number) => (i % 3 === 0 ? i - 1.5 : i);
  const order = Array.from({ length: 130 }, (_, i) => i).sort(
    (a, b) => insertedAt(a) - insertedAt(b),
  );
  await env.DIALIN_DB.batch(
    order.map((i) =>
      env.DIALIN_DB.prepare(
        `INSERT INTO shots SELECT ?1, recipe_id, method, roast, dose_g, yield_g, time_s,
           temp_c, perceived_taste, engine_version, score, advice_summary, 0, ?2
         FROM shots WHERE id = 'seed-shot-1'`,
      ).bind(id(i), at(i).toISOString()),
    ),
  );

  expect(await runCron()).toEqual({ event: "prune", deleted: 30 });
  expect(await visitorIds()).toEqual(Array.from({ length: 100 }, (_, i) => id(i + 30)));
  expect(await countShots()).toBe(108);

  expect(await runCron()).toEqual({ event: "prune", deleted: 0 });
});
