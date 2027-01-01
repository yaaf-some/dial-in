/**
 * The published shots as the page shows them, and what the model says about the same
 * pressure.
 */
import { simulateShot } from "./puck.ts";

export interface Point {
  timeS: number;
  flowGs: number;
  massG: number;
}

export interface MeasuredPoint extends Point {
  /** At the puck, not at the pump. */
  pressureBar: number;
}

export interface Run {
  /** What the machine was set to. */
  referenceBar: number;
  points: MeasuredPoint[];
}

const HEADER = "reference_pressure_bar,time_s,basket_pressure_bar,flow_g_s,mass_g";

/** Reads measured/brews.csv. Throws on anything else, such as an error page. */
export function parseRuns(csv: string): Run[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== HEADER) throw new Error("not the file of measured shots");
  const runs: Run[] = [];
  for (const line of lines) {
    const [referenceBar = 0, timeS = 0, pressureBar = 0, flowGs = 0, massG = 0] = line
      .split(",")
      .map(Number);
    let run = runs.at(-1);
    if (run?.referenceBar !== referenceBar) {
      run = { referenceBar, points: [] };
      runs.push(run);
    }
    run.points.push({ timeS, pressureBar, flowGs, massG });
  }
  return runs;
}

/** A value at any moment, on a straight line between the samples either side of it. */
export function valueAt<K extends string>(
  samples: readonly ({ timeS: number } & Record<K, number>)[],
  timeS: number,
  key: K,
): number {
  const next = samples.findIndex((sample) => sample.timeS >= timeS);
  const after = samples[next === -1 ? samples.length - 1 : next];
  const before = samples[next - 1] ?? after;
  if (!after || !before) return 0;
  const span = after.timeS - before.timeS;
  const share = span > 0 ? Math.min(1, (timeS - before.timeS) / span) : 1;
  return before[key] + (after[key] - before[key]) * share;
}

/** The model given the pressure this run measured, sampled when the run was. */
export function modelRun({ points }: Run): Point[] {
  const end = points.at(-1)?.timeS ?? 0;
  const samples = simulateShot((timeS) => valueAt(points, timeS, "pressureBar"), end);
  return points.map(({ timeS }) => ({
    timeS,
    flowGs: valueAt(samples, timeS, "flowGs"),
    massG: valueAt(samples, timeS, "massG"),
  }));
}

/** How far the model's flow is from the measured flow, root mean square, in g/s. */
export function flowMiss(run: Run, model: readonly Point[]) {
  let sum = 0;
  for (const [n, point] of run.points.entries()) {
    sum += ((model[n]?.flowGs ?? 0) - point.flowGs) ** 2;
  }
  return Math.sqrt(sum / run.points.length);
}
