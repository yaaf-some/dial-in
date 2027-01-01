import type {
  BrewInput,
  EngineVersion,
  Evaluation,
  Method,
  Range,
  Ring,
  Roast,
  Taste,
} from "./schemas.ts";

type Targets = Evaluation["targets"];
type Advice = Evaluation["advice"];
type Diagnostic = Evaluation["diagnostics"][number];
type Dial = keyof Targets;
type Shift = Pick<Targets, "ratio" | "tempC">;
/** A taste that asks for a change. */
type Complaint = Exclude<Taste, "balanced">;
type Misses = Record<Dial, number>;

// Which way each complaint moves the dials: 1 raises the number, -1 lowers it. Sour wants
// more extraction, bitter and astringent want less, and hollow wants a stronger cup. Dose
// is left out, because it is set by the basket or the recipe and not by taste.
const TASTE_MOVES: Record<Complaint, Record<Exclude<Dial, "doseG">, 1 | -1>> = {
  sour: { ratio: 1, timeS: 1, tempC: 1 },
  bitter: { ratio: -1, timeS: -1, tempC: -1 },
  astringent: { ratio: -1, timeS: -1, tempC: -1 },
  hollow: { ratio: -1, timeS: 1, tempC: 1 },
};

export const ENGINE_FOR_RING: Record<Ring, EngineVersion> = {
  stable: "v1-stable",
  canary: "v2-canary",
};

export const METHOD_TARGETS: Record<Method, Targets> = {
  espresso_51: { doseG: [14, 16], ratio: [2.0, 2.3], timeS: [25, 32], tempC: [90, 96] },
  espresso_58: { doseG: [18, 20], ratio: [1.9, 2.2], timeS: [24, 30], tempC: [90, 96] },
  aeropress: { doseG: [14, 18], ratio: [12, 16], timeS: [90, 135], tempC: [80, 96] },
};

// Light beans are dense and give up their flavour slowly. Dark beans give it up fast.
const ROAST_SHIFTS: Record<"espresso" | "aeropress", Partial<Record<Roast, Shift>>> = {
  espresso: {
    light: { ratio: [2.2, 2.4], tempC: [94, 96] },
    medium_dark: { ratio: [1.8, 2.0], tempC: [90, 92] },
    dark: { ratio: [1.6, 1.9], tempC: [88, 91] },
  },
  aeropress: {
    light: { ratio: [14, 17], tempC: [92, 96] },
    medium_dark: { ratio: [12, 15], tempC: [84, 90] },
    dark: { ratio: [11, 14], tempC: [80, 85] },
  },
};

// Points lost per 100 % outside the window. Temperature is high because a few degrees
// is a small percentage but a large change in the cup.
const PENALTY: Record<Dial, number> = { doseG: 80, ratio: 150, timeS: 120, tempC: 250 };

// Flow limits are multiples of the fastest and slowest flow the targets allow, so a shot
// that is only a little off gets plain grind advice and not a diagnosis.
const CHANNELING_MARGIN = 1.5;
const CHOKING_MARGIN = 0.65;
// Past this the puck gave no resistance at all, so the grind is wrong and not the prep.
const NO_RESISTANCE_MARGIN = 2;

const isEspresso = (method: Method) => method !== "aeropress";
const mid = ([lo, hi]: Range) => (lo + hi) / 2;
const round = (value: number, decimals = 0) => Number(value.toFixed(decimals)) || 0;

/** Signed relative distance outside the window, 0 inside it. */
const miss = (value: number, [lo, hi]: Range) =>
  value < lo ? (value - lo) / lo : value > hi ? (value - hi) / hi : 0;

const formatRatio = ([lo, hi]: Range) => {
  const decimals = hi < 10 ? 1 : 0;
  return `1:${lo.toFixed(decimals)}–${hi.toFixed(decimals)}`;
};
const formatTemp = ([lo, hi]: Range) => `${lo}–${hi} °C`;

function flowWindow(doseG: number, targets: Targets): Range {
  const [ratioLo, ratioHi] = targets.ratio;
  const [timeLo, timeHi] = targets.timeS;
  return [(doseG * ratioLo) / timeHi, (doseG * ratioHi) / timeLo];
}

function compassFor(input: BrewInput, targets: Targets): Evaluation["compass"] {
  // Logs make half and double the target equally far away. tanh keeps both axes smooth
  // and inside -1 to 1 where a hard clamp would leave a corner.
  const ratio = Math.log(input.yieldG / input.doseG / mid(targets.ratio));
  const time = Math.log(input.timeS / mid(targets.timeS));
  const temp = input.tempC - mid(targets.tempC);
  return {
    extraction: round(Math.tanh(1.5 * time + 0.7 * ratio + 0.04 * temp), 3),
    strength: round(Math.tanh(-2 * ratio), 3),
  };
}

/**
 * The misses whose correction moves the cup the way the taste asks. Taste sets the
 * direction and the numbers set the size, so the others are set to 0. Correcting a number
 * that is below its window raises it, which is why the signs are opposite.
 */
function helpful(misses: Misses, taste: Complaint): Misses {
  const moves = TASTE_MOVES[taste];
  const keep = (dial: keyof typeof moves) =>
    Math.sign(misses[dial]) === -moves[dial] ? misses[dial] : 0;
  return {
    doseG: misses.doseG,
    ratio: keep("ratio"),
    timeS: keep("timeS"),
    tempC: keep("tempC"),
  };
}

/** Advice for a brew with at least one number outside its window. */
function correct(
  input: BrewInput,
  targets: Targets,
  misses: Misses,
): Advice | null {
  const { method, doseG, yieldG, timeS, tempC } = input;
  const espresso = isEspresso(method);
  const cost = (dial: Dial) => Math.abs(misses[dial]) * PENALTY[dial];
  const dials: Dial[] = ["timeS", "ratio", "doseG", "tempC"];
  let worst = dials.reduce((a, b) => (cost(b) > cost(a) ? b : a));
  if (cost(worst) === 0) return null;

  // Dose sets the yield to aim for, and in espresso both set how long a grind takes.
  // Correcting a later one first only means correcting it again.
  // advice-convergence.test.ts measures this.
  const inOrder: Dial[] = espresso ? ["doseG", "ratio", "timeS"] : ["doseG", "ratio"];
  if (inOrder.includes(worst)) worst = inOrder.find((dial) => misses[dial]) ?? worst;

  const low = misses[worst] < 0;
  switch (worst) {
    case "doseG":
      return {
        lever: "dose",
        summary: `${low ? "Raise" : "Lower"} the dose to about ${mid(targets.doseG)} g; ${doseG} g is too ${low ? "little" : "much"} for this ${espresso ? "basket" : "recipe"}.`,
        aim: { field: "doseG", value: mid(targets.doseG) },
      };
    case "ratio": {
      const aim = round(doseG * mid(targets.ratio));
      const action = espresso
        ? low
          ? "Let the shot run to"
          : "Stop the shot at"
        : `${low ? "Raise" : "Cut"} the water to`;
      const taste = low ? "strong" : "thin";
      return {
        lever: "yield",
        summary: `${action} about ${aim} g; a ratio of 1:${round(yieldG / doseG, 1)} tends to taste ${taste}.`,
        aim: { field: "yieldG", value: aim },
      };
    }
    case "tempC": {
      const aim = round(mid(targets.tempC));
      return {
        lever: "temperature",
        summary: `${low ? "Raise" : "Lower"} the water to about ${aim} °C; ${tempC} °C extracts too ${low ? "little" : "much"}.`,
        aim: { field: "tempC", value: aim },
      };
    }
    case "timeS": {
      const aim = round(mid(targets.timeS));
      const gap = Math.abs(aim - timeS);
      if (!espresso) {
        return {
          lever: "time",
          summary: `Steep for about ${aim} s; this brew was ${gap} s too ${low ? "short" : "long"}.`,
          aim: { field: "timeS", value: aim },
        };
      }
      const amount = gap > 8 ? "clearly" : "a touch";
      return {
        lever: "grind",
        summary: `Grind ${amount} ${low ? "finer" : "coarser"} and aim for ${aim} s; the shot ran ${gap} s ${low ? "fast" : "slow"}.`,
        aim: { field: "timeS", value: aim },
      };
    }
  }
}

/**
 * One step from where the brew is, steered by how it tasted. It moves a dial only inside
 * its window and never backwards, so it is safe for a brew that has a number outside one.
 * "why" says what the numbers look like, to explain the step.
 */
function refine(input: BrewInput, targets: Targets, why?: string): Advice {
  const { method, doseG, yieldG, timeS, tempC, perceivedTaste: taste } = input;
  if (!taste || taste === "balanced") {
    return {
      lever: "none",
      summary: "Every number is on target, so change nothing.",
      aim: null,
    };
  }
  const shortest = Math.ceil(round(doseG * targets.ratio[0], 2));
  if (taste === "hollow") {
    if (yieldG - shortest >= 1) {
      return {
        lever: "yield",
        summary: `Cut the ${isEspresso(method) ? "yield" : "water"} to about ${shortest} g to fill out the hollow taste.`,
        aim: { field: "yieldG", value: shortest },
      };
    }
    const moreDose = round(Math.min(targets.doseG[1], doseG + 0.5), 1);
    return moreDose > doseG
      ? {
          lever: "dose",
          summary: `Raise the dose to ${moreDose} g at the same ratio to add body.`,
          aim: { field: "doseG", value: moreDose },
        }
      : {
          lever: "prep",
          summary: `Keep ${doseG} g and spread the grounds more evenly; a hollow cup at these numbers points to uneven extraction.`,
          aim: null,
        };
  }

  // Move one dial towards the edge of its window, taking the next one when it is there.
  const push = taste === "sour";
  const step = (value: number, [lo, hi]: Range, size: number) =>
    push
      ? Math.max(value, Math.min(hi, value + size))
      : Math.min(value, Math.max(lo, value - size));
  const because = why ?? `the numbers are in range but the cup is ${taste}`;
  const grind = push ? "finer" : "coarser";
  const aimTime = step(timeS, targets.timeS, isEspresso(method) ? 3 : 15);
  if (Math.abs(aimTime - timeS) >= 2) {
    return isEspresso(method)
      ? {
          lever: "grind",
          summary: `Grind a touch ${grind} and aim for ${aimTime} s; ${because}.`,
          aim: { field: "timeS", value: aimTime },
        }
      : {
          lever: "time",
          summary: `Steep for ${aimTime} s instead of ${timeS} s; ${because}.`,
          aim: { field: "timeS", value: aimTime },
        };
  }
  const aimTemp = step(tempC, targets.tempC, 2);
  if (aimTemp !== tempC) {
    return {
      lever: "temperature",
      summary: `${push ? "Raise" : "Lower"} the water to ${aimTemp} °C; ${why ?? `the time is at its limit and the cup is still ${taste}`}.`,
      aim: { field: "tempC", value: aimTemp },
    };
  }
  return {
    lever: "grind",
    summary: `Grind one small step ${grind} and hold ${yieldG} g; ${why ?? `time and temperature are at their limits and the cup is still ${taste}`}.`,
    aim: null,
  };
}

const side = (miss: number, over: string, under: string) => (miss > 0 ? over : under);

/** Says which numbers disagree with the taste, for a brew where none of them explain it. */
function conflict(
  input: BrewInput,
  targets: Targets,
  misses: Misses,
  taste: Complaint,
): Advice {
  const moves = TASTE_MOVES[taste];
  const espresso = isEspresso(input.method);
  const opposes = (dial: keyof typeof moves) => Math.sign(misses[dial]) === moves[dial];

  // A shot that already ran long enough, or short enough, for this taste to be unlikely
  // can mean the water did not pass evenly through the puck. Another grind change would
  // hide that, so the next shot keeps the grind.
  if (espresso && opposes("timeS")) {
    const speed = misses.timeS > 0 ? "slow" : "fast";
    return {
      lever: "prep",
      summary: `${taste[0]?.toUpperCase()}${taste.slice(1)} but ${speed}, which do not usually go together, so water may have run unevenly. Keep the grind, break up clumps, tamp level and pull it again.`,
      aim: null,
    };
  }
  const odd = [
    opposes("ratio") &&
      `the ${espresso ? "yield" : "water"} is ${side(misses.ratio, "long", "short")}`,
    opposes("timeS") && `the steep is ${side(misses.timeS, "long", "short")}`,
    opposes("tempC") && `the water is ${side(misses.tempC, "hot", "cool")}`,
  ].filter(Boolean);
  return refine(
    input,
    targets,
    `the cup is ${taste} even though ${odd.join(" and ")}, so change this first and taste again`,
  );
}

/**
 * One change for the next brew. With a complaint about the taste, only a change that
 * moves the cup the right way is offered. Without one, the numbers decide alone.
 */
function advise(input: BrewInput, targets: Targets, misses: Misses): Advice {
  const { perceivedTaste: taste } = input;
  const off = Object.values(misses).some((value) => value !== 0);
  if (!off) return refine(input, targets);
  if (taste === "balanced") {
    return {
      lever: "none",
      summary:
        "You called it balanced, so change nothing. Some numbers are outside the usual window, which matters only if the cup changes.",
      aim: null,
    };
  }
  if (!taste) return correct(input, targets, misses) ?? refine(input, targets);
  const advice = correct(input, targets, helpful(misses, taste));
  if (!advice) return conflict(input, targets, misses, taste);
  if (advice.lever !== "dose") return advice;
  return { ...advice, summary: `${advice.summary} Then judge the ${taste} taste again.` };
}

/** Whether a flow diagnosis may replace the advice without working against the taste. */
function flowFits(code: Diagnostic["code"], advice: Advice, taste?: Taste) {
  if (!taste) return true;
  if (taste === "balanced" || advice.lever !== "grind") return false;
  // A gushing shot is told to grind finer and a choked one to grind coarser.
  const moreExtraction = code === "channeling";
  return moreExtraction === (TASTE_MOVES[taste].timeS === 1);
}

function diagnoseFlow(
  input: BrewInput,
  targets: Targets,
): { diagnostic: Diagnostic; advice: Advice } | null {
  if (!isEspresso(input.method)) return null;
  const flow = input.yieldG / input.timeS;
  const [slowest, fastest] = flowWindow(input.doseG, targets);
  const aimYield = round(input.doseG * mid(targets.ratio));
  const aimTime = round(mid(targets.timeS));
  const aim = `${aimYield} g in ${aimTime} s`;
  const aimFlow = { field: "flowRateGs", value: round(aimYield / aimTime, 2) } as const;
  const shown = `${flow.toFixed(2)} g/s`;
  if (flow > fastest * CHANNELING_MARGIN) {
    return {
      diagnostic: {
        code: "channeling",
        summary: `Flow was ${shown} against at most ${fastest.toFixed(2)} g/s on target, so water may have found a channel through the puck.`,
      },
      advice:
        flow > fastest * NO_RESISTANCE_MARGIN
          ? {
              lever: "grind",
              summary: `Grind clearly finer and aim for ${aim}; at ${shown} the puck barely resisted.`,
              aim: aimFlow,
            }
          : {
              lever: "prep",
              summary: `Keep the grind, break up clumps and tamp level, then aim for ${aim}; ${shown} suggests channeling.`,
              aim: aimFlow,
            },
    };
  }
  if (flow < slowest * CHOKING_MARGIN) {
    return {
      diagnostic: {
        code: "choking",
        summary: `Flow was ${shown} against at least ${slowest.toFixed(2)} g/s on target, so the puck is choking the machine.`,
      },
      advice: {
        lever: "grind",
        summary: `Grind clearly coarser and aim for ${aim}; the shot crept out at ${shown}.`,
        aim: aimFlow,
      },
    };
  }
  return null;
}

function evaluateAgainst(
  input: BrewInput,
  engineVersion: EngineVersion,
  targets: Targets,
): Evaluation {
  const ratio = round(input.yieldG / input.doseG, 2);
  const misses: Record<Dial, number> = {
    doseG: miss(input.doseG, targets.doseG),
    ratio: miss(ratio, targets.ratio),
    timeS: miss(input.timeS, targets.timeS),
    tempC: miss(input.tempC, targets.tempC),
  };
  const lost = (Object.keys(misses) as Dial[]).reduce(
    (sum, dial) => sum + Math.abs(misses[dial]) * PENALTY[dial],
    0,
  );
  return {
    engineVersion,
    // Floor, so that 100 always means every number is inside its window.
    score: Math.max(0, Math.floor(100 - lost)),
    ratio,
    flowRateGs: round(input.yieldG / input.timeS, 2),
    targets,
    compass: compassFor(input, targets),
    advice: advise(input, targets, misses),
    diagnostics: [],
    delta: null,
  };
}

export function evaluateBrew(input: BrewInput, version: EngineVersion): Evaluation {
  const base = METHOD_TARGETS[input.method];
  const v1 = evaluateAgainst(input, "v1-stable", base);
  if (version === "v1-stable") return v1;

  const shift =
    ROAST_SHIFTS[isEspresso(input.method) ? "espresso" : "aeropress"][input.roast];
  const targets = { ...base, ...shift };
  const v2 = evaluateAgainst(input, "v2-canary", targets);
  const flow = diagnoseFlow(input, targets);
  // Too much or too little coffee explains a bad flow better than the grind does.
  const doseIsOff = miss(input.doseG, targets.doseG) !== 0;
  const useFlow =
    flow &&
    !doseIsOff &&
    flowFits(flow.diagnostic.code, flow.advice, input.perceivedTaste);
  const advice = useFlow ? flow.advice : v2.advice;
  const diagnostics = flow ? [flow.diagnostic] : [];

  const rows = [
    {
      field: "ratio target",
      v1: formatRatio(base.ratio),
      v2: formatRatio(targets.ratio),
    },
    {
      field: "temperature target",
      v1: formatTemp(base.tempC),
      v2: formatTemp(targets.tempC),
    },
    { field: "advice", v1: v1.advice.summary, v2: advice.summary },
  ];
  if (shift) {
    diagnostics.push({
      code: "roast_compensation",
      summary: `Targets moved to ${formatRatio(targets.ratio)} and ${formatTemp(targets.tempC)} because ${input.roast.replace("_", "-")} roasts extract ${input.roast === "light" ? "slowly" : "easily"}.`,
    });
  }
  return {
    ...v2,
    advice,
    diagnostics,
    delta: {
      scoreChange: v2.score - v1.score,
      changes: rows.filter((row) => row.v1 !== row.v2),
    },
  };
}
