import { describe, expect, it } from "vitest";
import { PARAMETERS } from "./parameters.ts";
import { fitSteadyLaw, flowAt, porosity, simulateShot, steadyFlow } from "./puck.ts";

const { referencePressureBar, referenceFlowGs, solublesG, doseG } = PARAMETERS;
const finished = solublesG.value / doseG.value;

describe("steady flow", () => {
  it("rises with pressure and then stays flat", () => {
    const flows = Array.from({ length: 141 }, (_, i) => steadyFlow(i / 10));
    for (const [i, flow] of flows.slice(1).entries()) {
      expect(flow).toBeGreaterThanOrEqual(flows[i] ?? flow);
    }
    expect(steadyFlow(0)).toBe(0);
    expect(steadyFlow(referencePressureBar.value)).toBe(referenceFlowGs.value);
    expect(steadyFlow(30)).toBe(referenceFlowGs.value);
  });

  it("recovers a law it was given", () => {
    const law = { referencePressureBar: 14, referenceFlowGs: 2.5 };
    const points = [2, 5, 9, 11].map((pressureBar) => ({
      pressureBar,
      flowGs: steadyFlow(pressureBar, law),
    }));
    const fitted = fitSteadyLaw(points);
    expect(fitted.referencePressureBar).toBeCloseTo(14, 1);
    expect(fitted.referenceFlowGs).toBeCloseTo(2.5, 2);
  });
});

describe("a shot", () => {
  it("empties the puck towards the share of coffee that dissolves", () => {
    expect(porosity(0)).toBeLessThan(0.01);
    expect(porosity(200)).toBeCloseTo(finished, 6);
    expect(flowAt(200, 9)).toBeCloseTo(steadyFlow(9), 5);
  });

  it("starts dry and fills the cup without ever taking coffee back out", () => {
    const shot = simulateShot(() => 9, 40);
    expect(shot).toHaveLength(401);
    expect(shot[0]?.massG).toBe(0);
    for (const [i, sample] of shot.slice(1).entries()) {
      expect(sample.flowGs).toBeGreaterThanOrEqual(0);
      expect(sample.massG).toBeGreaterThanOrEqual(shot[i]?.massG ?? 0);
    }
  });
});
