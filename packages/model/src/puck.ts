/**
 * Water through an espresso puck that gives way as it is squeezed and loses coffee as it
 * brews. The equations are those of the paper in SOURCE (CC BY 4.0), written here from
 * the paper. measured.test.ts compares them with the shots the authors measured.
 */
import { PARAMETERS } from "./parameters.ts";

/** The two numbers that set the flow of a finished puck. */
export interface SteadyLaw {
  referencePressureBar: number;
  referenceFlowGs: number;
}

export interface Sample {
  timeS: number;
  flowGs: number;
  /** Coffee in the cup so far. */
  massG: number;
}

const PAPER_PUCK: SteadyLaw = {
  referencePressureBar: PARAMETERS.referencePressureBar.value,
  referenceFlowGs: PARAMETERS.referenceFlowGs.value,
};

/** How much of its top flow a puck passes, for pressure as a share of the reference. */
function pressureResponse(share: number) {
  const p = Math.min(1, Math.max(0, share));
  return 1 - (1 - p) ** 4;
}

/** How easily water passes a bed with this share of empty space. */
function permeability(porosity: number) {
  const f = porosity;
  return (
    (f * (f * (11 * f - 15) + 6) - 6 * (f - 1) ** 3 * Math.log(1 - f)) /
    (6 * (f - 1) ** 2)
  );
}

/** Flow in g/s once the puck has stopped changing. */
export function steadyFlow(basketPressureBar: number, law: SteadyLaw = PAPER_PUCK) {
  return (
    law.referenceFlowGs * pressureResponse(basketPressureBar / law.referencePressureBar)
  );
}

/** Share of the puck that has become empty space by this time, as coffee dissolves. */
export function porosity(timeS: number) {
  const { solublesG, dissolveMidpointS, dissolveWidthS, doseG } = PARAMETERS;
  const progress = Math.tanh((timeS - dissolveMidpointS.value) / dissolveWidthS.value);
  return (0.5 * solublesG.value * (1 + progress)) / doseG.value;
}

/**
 * Flow in g/s at a moment of the shot. An emptier puck passes more water but also gives
 * way at a lower pressure.
 */
export function flowAt(timeS: number, basketPressureBar: number) {
  const now = porosity(timeS);
  const finished = PARAMETERS.solublesG.value / PARAMETERS.doseG.value;
  const yieldPressure = (PAPER_PUCK.referencePressureBar * now) / finished;
  return (
    PAPER_PUCK.referenceFlowGs *
    (permeability(now) / permeability(finished)) *
    pressureResponse(basketPressureBar / yieldPressure)
  );
}

/** A whole shot under a pressure that may change with time. */
export function simulateShot(
  pressureBarAt: (timeS: number) => number,
  durationS: number,
  stepS = 0.1,
): Sample[] {
  const samples: Sample[] = [{ timeS: 0, flowGs: flowAt(0, pressureBarAt(0)), massG: 0 }];
  let massG = 0;
  const steps = Math.round(durationS / stepS);
  for (let step = 1; step <= steps; step++) {
    const timeS = step * stepS;
    const flowGs = flowAt(timeS, pressureBarAt(timeS));
    const before = samples[step - 1]?.flowGs ?? flowGs;
    massG += ((before + flowGs) / 2) * stepS;
    samples.push({ timeS, flowGs, massG });
  }
  return samples;
}

/**
 * The steady law that fits measured (pressure, flow) points best, by least squares. It
 * tries reference pressures 0.005 bar apart, and for each one the best reference flow
 * has a closed form.
 */
export function fitSteadyLaw(
  points: readonly { pressureBar: number; flowGs: number }[],
): SteadyLaw {
  const lowest = Math.max(...points.map((point) => point.pressureBar));
  let best: SteadyLaw = { referencePressureBar: lowest, referenceFlowGs: 0 };
  let bestError = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 4000; i++) {
    const referencePressureBar = lowest + i * 0.005;
    const shape = points.map((p) =>
      pressureResponse(p.pressureBar / referencePressureBar),
    );
    let across = 0;
    let within = 0;
    for (const [n, point] of points.entries()) {
      const share = shape[n] ?? 0;
      across += share * point.flowGs;
      within += share * share;
    }
    const referenceFlowGs = across / within;
    let error = 0;
    for (const [n, point] of points.entries()) {
      error += (referenceFlowGs * (shape[n] ?? 0) - point.flowGs) ** 2;
    }
    if (error < bestError) {
      bestError = error;
      best = { referencePressureBar, referenceFlowGs };
    }
  }
  return best;
}
