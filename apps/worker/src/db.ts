import type { Evaluation, Recipe, Shot, ShotInput } from "@dial-in/shared";
import type { Telemetry } from "./telemetry.ts";

export const SHOTS_LIMIT = 25;
export const KEEP_VISITOR_SHOTS = 100;

interface BrewRow {
  id: string;
  method: Shot["method"];
  roast: Shot["roast"];
  dose_g: number;
  yield_g: number;
  time_s: number;
  temp_c: number;
}
interface RecipeRow extends BrewRow {
  slug: string;
  name: string;
  grind_note: string;
  tasting_notes: string;
}
interface ShotRow extends BrewRow {
  recipe_id: string | null;
  perceived_taste: Shot["perceivedTaste"];
  engine_version: Shot["engineVersion"];
  score: number;
  advice_summary: string;
  is_seeded: number;
  created_at: string;
}

const SHOT_COLUMNS = `id, recipe_id, method, roast, dose_g, yield_g, time_s, temp_c,
  perceived_taste, engine_version, score, advice_summary, is_seeded, created_at`;

const toBrew = (row: BrewRow) => ({
  id: row.id,
  method: row.method,
  roast: row.roast,
  doseG: row.dose_g,
  yieldG: row.yield_g,
  timeS: row.time_s,
  tempC: row.temp_c,
});
const toRecipe = (row: RecipeRow): Recipe => ({
  ...toBrew(row),
  slug: row.slug,
  name: row.name,
  grindNote: row.grind_note,
  tastingNotes: row.tasting_notes,
});
const toShot = (row: ShotRow): Shot => ({
  ...toBrew(row),
  recipeId: row.recipe_id,
  perceivedTaste: row.perceived_taste,
  engineVersion: row.engine_version,
  score: row.score,
  adviceSummary: row.advice_summary,
  isSeeded: row.is_seeded === 1,
  createdAt: row.created_at,
});

/** `d1` is the round trip the Worker waited for, `sql` is what D1 says the query took. */
async function run<T>(tel: Telemetry, name: string, statement: D1PreparedStatement) {
  const result = await tel.time("d1", name, () => statement.run<T>());
  if (typeof result.meta.duration === "number") {
    tel.record("sql", result.meta.duration, "D1 reported");
  }
  return result.results;
}

export async function ping(db: D1Database, tel: Telemetry): Promise<void> {
  await run(tel, "SELECT 1", db.prepare("SELECT 1"));
}

export async function listRecipes(db: D1Database, tel: Telemetry): Promise<Recipe[]> {
  const statement = db.prepare(
    `SELECT id, slug, name, method, roast, dose_g, yield_g, time_s, temp_c,
       grind_note, tasting_notes
     FROM recipes WHERE is_curated = 1 ORDER BY method, name`,
  );
  return (await run<RecipeRow>(tel, "SELECT curated_recipes", statement)).map(toRecipe);
}

// Every insert raises it. created_at would not do: two shots can share a millisecond.
const VERSION = "SELECT MAX(rowid) FROM shots";

/** The list and its version come from one statement, so they always belong together. */
export async function listShots(
  db: D1Database,
  tel: Telemetry,
): Promise<{ shots: Shot[]; version: number | null }> {
  const statement = db
    .prepare(
      `SELECT ${SHOT_COLUMNS}, (${VERSION}) AS version
       FROM shots ORDER BY created_at DESC, id DESC LIMIT ?1`,
    )
    .bind(SHOTS_LIMIT);
  const rows = await run<ShotRow & { version: number }>(
    tel,
    "SELECT recent_shots",
    statement,
  );
  return { shots: rows.map(toShot), version: rows[0]?.version ?? null };
}

export async function shotsVersion(db: D1Database, tel: Telemetry) {
  const name = "SELECT recent_shots + shots_version";
  const [row] = await run<{ version: number | null }>(
    tel,
    name,
    db.prepare(`SELECT (${VERSION}) AS version`),
  );
  return row?.version ?? null;
}

/** Returns null when the recipe does not exist. One statement, so nothing can race it. */
export async function insertShot(
  db: D1Database,
  tel: Telemetry,
  shot: ShotInput,
  evaluation: Evaluation,
): Promise<Shot | null> {
  const statement = db
    .prepare(
      `INSERT INTO shots (id, recipe_id, method, roast, dose_g, yield_g, time_s, temp_c,
         perceived_taste, engine_version, score, advice_summary)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12
       WHERE ?2 IS NULL OR EXISTS (SELECT 1 FROM recipes WHERE id = ?2)
       RETURNING ${SHOT_COLUMNS}`,
    )
    .bind(
      crypto.randomUUID(),
      shot.recipeId ?? null,
      shot.method,
      shot.roast,
      shot.doseG,
      shot.yieldG,
      shot.timeS,
      shot.tempC,
      shot.perceivedTaste,
      evaluation.engineVersion,
      evaluation.score,
      evaluation.advice.summary,
    );
  const [row] = await run<ShotRow>(tel, "INSERT shot", statement);
  return row ? toShot(row) : null;
}

/** Seeded rows stay, and so do the newest visitor rows. Returns how many were deleted. */
export async function pruneShots(db: D1Database): Promise<number> {
  const { meta } = await db
    .prepare(
      `DELETE FROM shots WHERE is_seeded = 0 AND id NOT IN (
         SELECT id FROM shots WHERE is_seeded = 0
         ORDER BY created_at DESC, id DESC LIMIT ?1)`,
    )
    .bind(KEEP_VISITOR_SHOTS)
    .run();
  return meta.changes;
}
