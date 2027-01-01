/**
 * Closed-loop check of the advice: brew, follow the one change the engine names, brew
 * again, and repeat until the score is 100.
 *
 * This simulates the levers, not real coffee. It proves that the advice is consistent and
 * leads to the engine's own targets. It says nothing about how the cup tastes.
 *
 * The puck model, for espresso:
 * - Grind changes the flow and so the time. Yield stays as it was.
 * - Dose at a fixed grind slows the flow in proportion to the depth of the coffee bed.
 * - Stopping at another yield changes the time in proportion, because flow is constant.
 * - Prep removes half of the excess flow. The rest is left for the grind.
 * - Water temperature changes nothing else.
 * In an AeroPress the steep time, water, dose and temperature are all set directly.
 *
 * Nobody lands a grind change exactly, so every start also runs with a grinder that moves
 * 30 % too little and 30 % too much (measured on a log scale).
 */
import { describe, expect, it } from "vitest";
import { evaluateBrew } from "./brew-engine.ts";
import {
  BREW_LIMITS,
  type BrewInput,
  brewInputSchema,
  ENGINE_VERSIONS,
  type EngineVersion,
  type Evaluation,
  METHODS,
  ROASTS,
} from "./schemas.ts";

const GIVE_UP_AFTER = 50;
// Holds the worst start found in a one-off sweep of 120,960 starts per case (20 g, 17 g,
// 8 s), so the maxima below are not only true for a lucky grid.
const GRID = {
  doseG: [5, 9, 13, 15, 20, 30],
  yieldG: [10, 17, 32, 45, 210, 400],
  timeS: [5, 8, 15, 27, 45, 110, 300],
  tempC: [75, 88, 93, 100],
};

/** Keeps a brew on the steps and inside the bounds that the sliders allow. */
const snap = (field: keyof typeof BREW_LIMITS, value: number) => {
  const { min, max, step } = BREW_LIMITS[field];
  const stepped = Number((Math.round(value / step) * step).toFixed(1));
  return Math.min(max, Math.max(min, stepped));
};

function follow(
  brew: BrewInput,
  { lever, aim }: Evaluation["advice"],
  grindGain: number,
): BrewInput {
  if (!aim) throw new Error(`No aim for lever ${lever} on ${JSON.stringify(brew)}`);
  const { field, value } = aim;
  const withTime = (timeS: number) => ({ ...brew, timeS: snap("timeS", timeS) });

  if (lever === "grind" || lever === "prep") {
    const aimTime = field === "flowRateGs" ? brew.yieldG / value : value;
    if (lever === "grind") {
      return withTime(brew.timeS * (aimTime / brew.timeS) ** grindGain);
    }
    const flow = brew.yieldG / brew.timeS;
    return withTime(brew.yieldG / ((flow + brew.yieldG / aimTime) / 2));
  }
  if (field === "flowRateGs") throw new Error(`Lever ${lever} cannot set a flow`);
  const next = { ...brew, [field]: snap(field, value) };
  if (brew.method === "aeropress") return next;
  const slowdown = (next.doseG / brew.doseG) * (next.yieldG / brew.yieldG);
  return { ...next, timeS: snap("timeS", next.timeS * slowdown) };
}

type Run = { steps: number; outcome: "dialled in" | "cycle" | "gave up"; path: string[] };

function dialIn(start: BrewInput, version: EngineVersion, grindGain: number): Run {
  const path: string[] = [];
  let brew = start;
  for (let steps = 0; steps <= GIVE_UP_AFTER; steps++) {
    const { score, advice } = evaluateBrew(brew, version);
    const state = `${brew.doseG} g, ${brew.yieldG} g, ${brew.timeS} s, ${brew.tempC} C`;
    const seen = path.some((entry) => entry.startsWith(`${state} `));
    path.push(`${state} -> ${score}, ${advice.lever}`);
    if (score === 100) return { steps, outcome: "dialled in", path };
    if (seen) return { steps, outcome: "cycle", path };
    brew = follow(brew, advice, grindGain);
  }
  return { steps: GIVE_UP_AFTER, outcome: "gave up", path };
}

const starts: BrewInput[] = METHODS.flatMap((method) =>
  ROASTS.flatMap((roast) =>
    GRID.doseG.flatMap((doseG) =>
      GRID.yieldG.flatMap((yieldG) =>
        GRID.timeS.flatMap((timeS) =>
          GRID.tempC.map((tempC) =>
            brewInputSchema.parse({ method, roast, doseG, yieldG, timeS, tempC }),
          ),
        ),
      ),
    ),
  ),
);

describe("following the advice", () => {
  // maxSteps is the measured worst case and is asserted exactly, so a change that makes
  // the advice slower or faster shows up here and the number stays true.
  it.each([
    { grinder: "exact", grindGain: 1, version: "v1-stable", maxSteps: 4 },
    { grinder: "exact", grindGain: 1, version: "v2-canary", maxSteps: 6 },
    { grinder: "30 % short", grindGain: 0.7, version: "v1-stable", maxSteps: 6 },
    { grinder: "30 % short", grindGain: 0.7, version: "v2-canary", maxSteps: 7 },
    { grinder: "30 % over", grindGain: 1.3, version: "v1-stable", maxSteps: 6 },
    { grinder: "30 % over", grindGain: 1.3, version: "v2-canary", maxSteps: 7 },
  ] as const)(
    "dials in every start with $version and a grinder that is $grinder",
    (c) => {
      const runs = starts.map((start) => ({
        start,
        ...dialIn(start, c.version, c.grindGain),
      }));
      const failed = runs.filter(({ outcome }) => outcome !== "dialled in");
      const steps = runs.map((run) => run.steps).sort((a, b) => a - b);
      const at = (share: number) => steps[Math.ceil(share * steps.length) - 1];
      console.log(
        `${c.version}, grinder ${c.grinder}: ${runs.length} starts, ${failed.length} failed, steps median ${at(0.5)}, p95 ${at(0.95)}, max ${at(1)}`,
      );
      expect(failed.slice(0, 3)).toEqual([]);
      expect(at(1)).toBe(c.maxSteps);
    },
  );

  it("catches advice that points the wrong way", () => {
    const start = starts.find(
      ({ method, doseG, timeS }) =>
        method === "espresso_51" && doseG === 15 && timeS === 15,
    );
    if (!start) throw new Error("The grid lost its fast espresso");
    for (const version of ENGINE_VERSIONS) {
      expect(dialIn(start, version, 1).outcome).toBe("dialled in");
      expect(dialIn(start, version, -1).outcome).not.toBe("dialled in");
    }
  });
});
