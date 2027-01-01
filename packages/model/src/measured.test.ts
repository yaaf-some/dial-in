/**
 * The model against shots measured in a laboratory. The limits are a little above what it
 * scores today, so a change that makes it worse fails here.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitSteadyLaw, flowAt, steadyFlow } from "./puck.ts";

const [, ...lines] = readFileSync(
  new URL("../measured/brews.csv", import.meta.url),
  "utf8",
)
  .trim()
  .split("\n");
const rows = lines.map((line) => {
  const [run = 0, timeS = 0, pressureBar = 0, flowGs = 0] = line.split(",").map(Number);
  return { run, timeS, pressureBar, flowGs };
});

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const rmse = (errors: number[]) => Math.sqrt(mean(errors.map((e) => e * e)));

/** The last ten seconds of each run, when the puck has stopped changing. */
const steady = [...new Set(rows.map((row) => row.run))].map((run) => {
  const last = rows.filter((row) => row.run === run).slice(-10);
  return {
    pressureBar: mean(last.map((row) => row.pressureBar)),
    flowGs: mean(last.map((row) => row.flowGs)),
  };
});

type Point = (typeof steady)[number];

/** Error when each pressure is predicted from a fit to the other ten. */
const heldOut = (predict: (others: Point[], pressureBar: number) => number) =>
  rmse(
    steady.map(
      (point, i) =>
        predict(
          steady.filter((_, j) => j !== i),
          point.pressureBar,
        ) - point.flowGs,
    ),
  );

describe("against measured shots", () => {
  it("reads 11 runs", () => {
    expect(steady).toHaveLength(11);
    expect(rows).toHaveLength(1100);
  });

  it("predicts the flow at a pressure it was not fitted to", () => {
    const puck = heldOut((others, bar) => steadyFlow(bar, fitSteadyLaw(others)));
    // The two obvious guesses: flow in proportion to pressure, and the average flow.
    const straightLine = heldOut((others, bar) => {
      const across = others.reduce((sum, p) => sum + p.pressureBar * p.flowGs, 0);
      const within = others.reduce((sum, p) => sum + p.pressureBar ** 2, 0);
      return (bar * across) / within;
    });
    const average = heldOut((others) => mean(others.map((p) => p.flowGs)));
    expect(puck).toBeLessThan(0.31);
    expect(straightLine).toBeGreaterThan(2 * puck);
    expect(average).toBeGreaterThan(2 * puck);
  });

  it("follows every run through time", () => {
    const errors = rows.map((row) => flowAt(row.timeS, row.pressureBar) - row.flowGs);
    expect(rmse(errors)).toBeLessThan(0.33);
    expect(rmse(errors.filter((_, i) => (rows[i]?.timeS ?? 0) >= 40))).toBeLessThan(0.28);
  });
});
