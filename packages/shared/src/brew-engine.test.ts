import { describe, expect, it } from "vitest";
import { ENGINE_FOR_RING, evaluateBrew, METHOD_TARGETS } from "./brew-engine.ts";
import {
  BREW_LIMITS,
  type BrewInput,
  brewInputSchema,
  ENGINE_VERSIONS,
  type Evaluation,
  evaluationSchema,
  METHODS,
  ROASTS,
  TASTES,
  type Taste,
} from "./schemas.ts";

const shot = (overrides: Partial<BrewInput> = {}): BrewInput => ({
  method: "espresso_51",
  roast: "medium",
  doseG: 15,
  yieldG: 32,
  timeS: 28,
  tempC: 93,
  ...overrides,
});
const press = (overrides: Partial<BrewInput> = {}): BrewInput =>
  shot({ method: "aeropress", yieldG: 210, timeS: 112, tempC: 88, ...overrides });
const v1 = (input: BrewInput) => evaluateBrew(input, "v1-stable");
const v2 = (input: BrewInput) => evaluateBrew(input, "v2-canary");
const codes = (input: BrewInput) => v2(input).diagnostics.map(({ code }) => code);

describe("targets", () => {
  it("maps each ring to its engine", () => {
    expect(ENGINE_FOR_RING).toEqual({ stable: "v1-stable", canary: "v2-canary" });
  });

  it.each(
    METHODS.flatMap((method) => ENGINE_VERSIONS.map((version) => ({ method, version }))),
  )("scores the centre of $method 100 with nothing to change in $version", (c) => {
    const { doseG, ratio, timeS, tempC } = METHOD_TARGETS[c.method];
    const dose = (doseG[0] + doseG[1]) / 2;
    const input = shot({
      method: c.method,
      doseG: dose,
      yieldG: (dose * (ratio[0] + ratio[1])) / 2,
      timeS: Math.round((timeS[0] + timeS[1]) / 2),
      tempC: (tempC[0] + tempC[1]) / 2,
    });
    const result = evaluateBrew(input, c.version);
    expect(result.score).toBe(100);
    expect(result.advice.lever).toBe("none");
    expect(result.compass.extraction).toBeCloseTo(0, 1);
    expect(result.compass.strength).toBeCloseTo(0, 5);
  });

  it("moves ratio and temperature the right way for each roast", () => {
    for (const make of [shot, press]) {
      const targets = ROASTS.map((roast) => v2(make({ roast })).targets);
      for (const [i, lighter] of targets.slice(0, -1).entries()) {
        const darker = targets[i + 1];
        expect(lighter.ratio[1]).toBeGreaterThan(darker?.ratio[1] ?? Infinity);
        expect(lighter.tempC[1]).toBeGreaterThanOrEqual(darker?.tempC[1] ?? Infinity);
      }
    }
  });
});

describe("advice", () => {
  it("grinds finer for a fast espresso and reads it as under-extracted", () => {
    const result = v1(shot({ timeS: 23 }));
    expect(result.advice).toEqual({
      lever: "grind",
      summary: "Grind a touch finer and aim for 29 s; the shot ran 6 s fast.",
      aim: { field: "timeS", value: 29 },
    });
    expect(result.compass.extraction).toBeLessThan(0);
    expect(result.score).toBeLessThan(100);
  });

  it("grinds coarser for a slow espresso and reads it as over-extracted", () => {
    const result = v1(shot({ timeS: 42 }));
    expect(result.advice.lever).toBe("grind");
    expect(result.advice.summary).toContain("coarser");
    expect(result.compass.extraction).toBeGreaterThan(0);
  });

  it("changes the steep time and not the grind for AeroPress", () => {
    expect(v1(press({ timeS: 60 })).advice.lever).toBe("time");
  });

  it("lets a shot run on when it was stopped early at a healthy flow", () => {
    const result = v1(shot({ yieldG: 21, timeS: 19 }));
    expect(result.advice.lever).toBe("yield");
    expect(result.advice.summary).toContain("32 g");
    expect(result.compass.strength).toBeGreaterThan(0);
  });

  it("sets the yield before the grind when both are off", () => {
    expect(v1(shot({ yieldG: 42, timeS: 24 })).advice).toMatchObject({
      lever: "yield",
      aim: { field: "yieldG", value: 32 },
    });
  });

  it("stops a long shot earlier and reads it as thin", () => {
    const result = v1(shot({ yieldG: 42 }));
    expect(result.advice.summary).toMatch(/^Stop the shot at about 32 g/);
    expect(result.compass.strength).toBeLessThan(0);
  });

  it("sets the dose before the yield and the grind", () => {
    for (const input of [shot({ doseG: 18 }), shot({ doseG: 13, timeS: 40 })]) {
      expect(v1(input).advice).toMatchObject({
        lever: "dose",
        aim: { field: "doseG", value: 15 },
      });
    }
  });

  it("moves the water temperature when only that is off", () => {
    const { advice } = v1(shot({ tempC: 86 }));
    expect(advice.lever).toBe("temperature");
    expect(advice.summary).toMatch(/^Raise the water to about 93 °C/);
  });
});

describe("taste", () => {
  it.each([
    { input: shot({ perceivedTaste: "sour" }), lever: "grind", says: "finer" },
    { input: shot({ perceivedTaste: "bitter" }), lever: "grind", says: "coarser" },
    { input: shot({ perceivedTaste: "astringent" }), lever: "grind", says: "coarser" },
    {
      input: shot({ perceivedTaste: "sour", timeS: 32 }),
      lever: "temperature",
      says: "Raise",
    },
    { input: shot({ perceivedTaste: "hollow" }), lever: "yield", says: "30 g" },
    {
      input: shot({ perceivedTaste: "hollow", yieldG: 30 }),
      lever: "dose",
      says: "15.5 g",
    },
    { input: press({ perceivedTaste: "sour" }), lever: "time", says: "127 s" },
    { input: press({ perceivedTaste: "bitter" }), lever: "time", says: "97 s" },
    { input: shot({ perceivedTaste: "balanced" }), lever: "none", says: "nothing" },
  ])("$input.method in range and $input.perceivedTaste moves $lever", (c) => {
    const { advice } = v1(c.input);
    expect(advice.lever).toBe(c.lever);
    expect(advice.summary).toContain(c.says);
  });

  it.each([
    // Fast, long and sour: the yield is long too, but stopping sooner extracts less.
    { input: shot({ yieldG: 36, timeS: 21, perceivedTaste: "sour" }), says: "finer" },
    // Short, slow and astringent: running on would extract even more.
    {
      input: shot({ yieldG: 27, timeS: 40, perceivedTaste: "astringent" }),
      says: "coarser",
    },
    {
      input: shot({ yieldG: 12, timeS: 30, perceivedTaste: "sour" }),
      says: "run to about 32 g",
    },
  ])("lets $input.perceivedTaste pick which wrong number to fix", (c) => {
    for (const version of ENGINE_VERSIONS) {
      expect(evaluateBrew(c.input, version).advice.summary).toContain(c.says);
    }
  });

  it.each([
    shot({ timeS: 45, perceivedTaste: "sour" }),
    shot({ timeS: 15, perceivedTaste: "bitter" }),
  ])("says so when a $perceivedTaste shot ran the other way", (input) => {
    for (const version of ENGINE_VERSIONS) {
      const { advice } = evaluateBrew(input, version);
      expect(advice).toMatchObject({ lever: "prep", aim: null });
      expect(advice.summary).toContain("do not usually go together");
    }
  });

  it("names the number that disagrees and still moves the right way", () => {
    const { advice } = v1(shot({ yieldG: 36, perceivedTaste: "sour" }));
    expect(advice).toMatchObject({ lever: "grind", aim: { value: 31 } });
    expect(advice.summary).toContain("even though the yield is long");
  });

  it("leaves a balanced cup alone even off the usual numbers", () => {
    for (const version of ENGINE_VERSIONS) {
      const input = shot({ timeS: 14, perceivedTaste: "balanced" });
      expect(evaluateBrew(input, version).advice.lever).toBe("none");
    }
  });

  it("never moves extraction against the taste, and never answers sour like bitter", () => {
    // 1 means the advice extracts more, -1 less, 0 neither. Dose follows the basket.
    const direction = (
      brew: BrewInput,
      { lever, summary, aim }: Evaluation["advice"],
    ) => {
      if (lever === "grind") {
        return summary.includes("finer") ? 1 : summary.includes("coarser") ? -1 : 0;
      }
      if (!aim || lever === "dose" || aim.field === "flowRateGs") return 0;
      return Math.sign(aim.value - brew[aim.field]);
    };
    const wrong: unknown[] = [];
    for (const method of METHODS)
      for (const roast of ROASTS)
        for (const doseG of [12, 15, 19, 22])
          for (const ratio of method === "aeropress" ? [8, 14, 20] : [0.8, 1.8, 2.2, 3])
            for (const timeS of [8, 21, 28, 42, 110, 240])
              for (const tempC of [80, 91, 93, 99])
                for (const version of ENGINE_VERSIONS) {
                  const yieldG = Math.round(doseG * ratio);
                  const brew = shot({ method, roast, doseG, yieldG, timeS, tempC });
                  const advise = (perceivedTaste: Taste) =>
                    evaluateBrew({ ...brew, perceivedTaste }, version).advice;
                  const sour = advise("sour");
                  const bitter = advise("bitter");
                  if (
                    direction(brew, sour) < 0 ||
                    direction(brew, bitter) > 0 ||
                    direction(brew, advise("astringent")) > 0 ||
                    sour.summary === bitter.summary
                  ) {
                    wrong.push({ brew, version });
                  }
                }
    expect(wrong.slice(0, 3)).toEqual([]);
  });

  it("never changes the score or the compass", () => {
    for (const version of ENGINE_VERSIONS) {
      for (const input of [shot(), shot({ timeS: 18 }), press({ tempC: 99 })]) {
        const plain = evaluateBrew(input, version);
        for (const perceivedTaste of TASTES) {
          const tasted = evaluateBrew({ ...input, perceivedTaste }, version);
          expect(tasted.score).toBe(plain.score);
          expect(tasted.compass).toEqual(plain.compass);
        }
      }
    }
  });
});

describe("v2 against v1", () => {
  it("ignores the roast in v1", () => {
    const [first, ...rest] = ROASTS.map((roast) => v1(shot({ roast })));
    for (const result of rest) expect(result).toEqual(first);
    expect(first?.diagnostics).toEqual([]);
    expect(first?.delta).toBeNull();
  });

  it("explains what a light roast changes", () => {
    const input = shot({ roast: "light" });
    const result = v2(input);
    expect(codes(input)).toEqual(["roast_compensation"]);
    expect(result.score).toBeLessThan(100);
    expect(result.delta).toEqual({
      scoreChange: result.score - v1(input).score,
      changes: [
        { field: "ratio target", v1: "1:2.0–2.3", v2: "1:2.2–2.4" },
        { field: "temperature target", v1: "90–96 °C", v2: "94–96 °C" },
        { field: "advice", v1: v1(input).advice.summary, v2: result.advice.summary },
      ],
    });
  });

  it("reports no change for a medium roast with normal flow", () => {
    const result = v2(shot());
    expect(result.diagnostics).toEqual([]);
    expect(result.delta).toEqual({ scoreChange: 0, changes: [] });
  });

  it("calls a gushing shot channeling and works on the puck", () => {
    const input = shot({ timeS: 14 });
    expect(codes(input)).toEqual(["channeling"]);
    expect(v2(input).advice.lever).toBe("prep");
    expect(v1(input).advice.lever).toBe("grind");
    expect(v2(input).delta?.changes.map(({ field }) => field)).toEqual(["advice"]);
  });

  it("grinds finer when the puck gave no resistance", () => {
    const { advice } = v2(shot({ timeS: 8 }));
    expect(advice.lever).toBe("grind");
    expect(advice.summary).toContain("finer");
  });

  it("calls a crawling shot choking and grinds coarser", () => {
    const input = shot({ yieldG: 12, timeS: 30 });
    expect(codes(input)).toEqual(["choking"]);
    expect(v2(input).advice.lever).toBe("grind");
    expect(v2(input).advice.summary).toContain("coarser");
  });

  it("empties an overfilled basket before touching the grind", () => {
    const overfilled = shot({ doseG: 20, timeS: 80 });
    expect(codes(overfilled)).toEqual(["choking"]);
    expect(v2(overfilled).advice).toMatchObject({
      lever: "dose",
      aim: { field: "doseG", value: 15 },
    });
    expect(v2(shot({ doseG: 16, timeS: 80 })).advice.lever).toBe("grind");
  });

  it("leaves a slightly fast shot and every AeroPress without a flow diagnosis", () => {
    expect(codes(shot({ timeS: 21 }))).toEqual([]);
    expect(codes(press({ timeS: 5 }))).toEqual([]);
    expect(codes(press({ yieldG: 10, timeS: 300 }))).toEqual([]);
  });
});

describe("every input a slider can reach", () => {
  it("moves the compass smoothly, one way, as time and yield change", () => {
    for (const version of ENGINE_VERSIONS) {
      const sweep = (inputs: BrewInput[]) =>
        inputs.map((input) => evaluateBrew(input, version).compass);
      const range = (from: number, to: number) =>
        Array.from({ length: to - from + 1 }, (_, i) => from + i);
      const byTime = sweep(range(5, 300).map((timeS) => shot({ timeS })));
      const byYield = sweep(range(10, 400).map((yieldG) => shot({ yieldG })));
      for (const points of [byTime, byYield]) {
        for (const [i, point] of points.slice(1).entries()) {
          const before = points[i] ?? point;
          const rise = point.extraction - before.extraction;
          expect(rise).toBeGreaterThanOrEqual(0);
          expect(rise).toBeLessThan(0.12);
          expect(before.strength - point.strength).toBeGreaterThanOrEqual(0);
          expect(before.strength - point.strength).toBeLessThan(0.12);
        }
      }
    }
  });

  it("gives a valid evaluation across the extremes of the limits", () => {
    const { doseG, yieldG, timeS, tempC } = BREW_LIMITS;
    const problems: unknown[] = [];
    for (const method of METHODS)
      for (const roast of ROASTS)
        for (const dose of [doseG.min, 15, 19, doseG.max])
          for (const out of [yieldG.min, 33, 210, yieldG.max])
            for (const time of [timeS.min, 28, 110, timeS.max])
              for (const temp of [tempC.min, 90, tempC.max])
                for (const perceivedTaste of [undefined, ...TASTES])
                  for (const version of ENGINE_VERSIONS) {
                    const input = brewInputSchema.parse({
                      method,
                      roast,
                      doseG: dose,
                      yieldG: out,
                      timeS: time,
                      tempC: temp,
                      perceivedTaste,
                    });
                    const result = evaluateBrew(input, version);
                    const { score, compass, advice } = result;
                    const valid =
                      evaluationSchema.safeParse(result).success &&
                      Number.isInteger(score) &&
                      score >= 0 &&
                      score <= 100 &&
                      Math.abs(compass.extraction) <= 1 &&
                      Math.abs(compass.strength) <= 1 &&
                      !/NaN|Infinity|undefined|—/.test(JSON.stringify(result)) &&
                      (advice.lever !== "none" ||
                        score === 100 ||
                        perceivedTaste === "balanced");
                    if (!valid) problems.push({ input, result });
                  }
    expect(problems).toEqual([]);
  });
});
