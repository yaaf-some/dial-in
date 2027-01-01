import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// A deploy migrates the database before it ships the code, and a rollback restores only the
// code. So no migration may take away something the previous version still reads or writes.
const DESTRUCTIVE =
  /\b(DROP\s+(TABLE|VIEW|TRIGGER)|RENAME|DELETE\s+FROM|ALTER\s+TABLE\s+\S+\s+DROP)\b/i;

/** Comments and string literals, which may say "drop" without doing it. */
const PROSE = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'/g;

const destructive = (sql) => sql.replace(PROSE, " ").match(DESTRUCTIVE)?.[0];

test("every migration leaves the previous version able to run", () => {
  const folder = new URL("../migrations/", import.meta.url);
  const files = readdirSync(folder).filter((name) => name.endsWith(".sql"));
  assert.ok(files.length > 0, "no migrations found");
  for (const name of files) {
    const found = destructive(readFileSync(new URL(name, folder), "utf8"));
    assert.equal(found, undefined, `${name} would break a rollback: ${found}`);
  }
});

test("the guard sees destructive statements and ignores prose", () => {
  for (const sql of [
    "DROP TABLE shots;",
    "alter table shots drop column score;",
    "ALTER TABLE shots DROP score;",
    "ALTER TABLE shots RENAME TO old_shots;",
    "-- isn't needed\nDELETE FROM shots;",
  ]) {
    assert.ok(destructive(sql), sql);
  }
  for (const sql of [
    "ALTER TABLE shots ADD COLUMN note TEXT;",
    "UPDATE shots SET advice_summary = 'Drop the dose, don''t rename it';",
    "-- DROP TABLE shots;\nCREATE INDEX i ON shots(score);",
  ]) {
    assert.equal(destructive(sql), undefined, sql);
  }
});
