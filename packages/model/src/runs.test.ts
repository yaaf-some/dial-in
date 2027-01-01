import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flowMiss, modelRun, parseRuns, valueAt } from "./runs.ts";

const runs = parseRuns(
  readFileSync(new URL("../measured/brews.csv", import.meta.url), "utf8"),
);
const run = (bar: number) => {
  const found = runs.find((r) => r.referenceBar === bar);
  if (!found) throw new Error(`no run at ${bar} bar`);
  return found;
};

describe("the measured shots", () => {
  it("are read as eleven runs of a hundred samples", () => {
    expect(runs.map((r) => r.referenceBar)).toEqual([
      1, 2, 3.5, 4, 5, 6, 7, 8, 9, 11, 13,
    ]);
    expect(runs.every((r) => r.points.length === 100)).toBe(true);
  });

  it("refuse a file that is something else", () => {
    expect(() => parseRuns("<!doctype html>")).toThrow();
  });

  it("are read between samples", () => {
    const samples = [
      { timeS: 0, flowGs: 1 },
      { timeS: 2, flowGs: 3 },
    ];
    expect(valueAt(samples, 1, "flowGs")).toBe(2);
    expect(valueAt(samples, 0, "flowGs")).toBe(1);
    expect(valueAt(samples, 9, "flowGs")).toBe(3);
  });

  it("show that 13 bar puts less in the cup than 6 bar", () => {
    const cup = (bar: number) => run(bar).points.at(-1)?.massG ?? 0;
    expect(cup(13)).toBeLessThan(cup(6));
  });

  it("are followed by the model at 9 bar", () => {
    const model = modelRun(run(9));
    expect(model).toHaveLength(100);
    expect(flowMiss(run(9), model)).toBeLessThan(0.2);
  });
});
