import { type BrewInput, evaluateBrew, METHODS, ROASTS } from "@dial-in/shared";
import { describe, expect, it } from "vitest";
import { describeCompass, insideZone, targetZone, toDisc } from "./compass-geometry.ts";

const brew: BrewInput = {
  method: "espresso_51",
  roast: "medium",
  doseG: 15,
  yieldG: 32,
  timeS: 28,
  tempC: 93,
};

describe("toDisc", () => {
  it("keeps the axes and never leaves the dial", () => {
    expect(toDisc({ extraction: 0.5, strength: 0 })).toEqual({ x: 0.5, y: -0 });
    for (const extraction of [-1, -0.4, 0.7, 1])
      for (const strength of [-1, 0.2, 1]) {
        const { x, y } = toDisc({ extraction, strength });
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(1 + 1e-9);
      }
  });
});

describe("targetZone", () => {
  it("holds every brew the engine scores 100, for every method and roast", () => {
    for (const method of METHODS)
      for (const roast of ROASTS)
        for (const version of ["v1-stable", "v2-canary"] as const) {
          const zone = targetZone({ method, roast }, version);
          const doseG = method === "espresso_58" ? 19 : 15;
          let scored = 0;
          for (let yieldG = 20; yieldG <= 260; yieldG += 3)
            for (let timeS = 20; timeS <= 140; timeS += 3)
              for (const tempC of [81, 88, 91, 95]) {
                const result = evaluateBrew(
                  { method, roast, doseG, yieldG, timeS, tempC },
                  version,
                );
                if (result.score !== 100) continue;
                scored++;
                expect(insideZone(zone, toDisc(result.compass))).toBe(true);
              }
          expect(scored).toBeGreaterThan(0);
        }
  });
});

it("says in words where the needle points", () => {
  const zone = targetZone(brew, "v1-stable");
  const words = (change: Partial<BrewInput>) =>
    describeCompass(evaluateBrew({ ...brew, ...change }, "v1-stable").compass, zone);
  expect(words({})).toBe("Inside the target zone");
  expect(words({ timeS: 12 })).toBe("Reads under-extracted, leaning sour");
  expect(words({ timeS: 50, yieldG: 20 })).toBe(
    "Reads over-extracted, leaning bitter and intense",
  );
});
