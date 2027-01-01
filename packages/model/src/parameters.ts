/** A number the model takes from a publication, with what is needed to check it. */
export interface Parameter {
  value: number;
  unit: string;
  /** One standard deviation, where the source gives one. */
  std?: number;
  meaning: string;
}

/** Where every number below comes from. */
export const SOURCE = {
  paper: "https://arxiv.org/abs/2512.21528",
  code:
    "https://github.com/RadostW/espresso/tree/b71ac9a321477252dbee3f09feae825d8abc77d2/fit_parameters",
  authors: "Waszkiewicz et al., 2025",
} as const;

/**
 * Fitted by the authors to their own shots: 18.5 g in a 56 mm basket at one grind
 * setting. A change of grind, dose or coffee changes them, so the model does not claim
 * to predict your machine from these alone.
 */
export const PARAMETERS = {
  referencePressureBar: {
    value: 12.39155,
    unit: "bar",
    std: 2.976,
    meaning: "Pressure above which more pressure adds no flow",
  },
  referenceFlowGs: {
    value: 1.896992,
    unit: "g/s",
    std: 0.1471,
    meaning: "Flow of the finished puck at that pressure",
  },
  solublesG: {
    value: 2.25739,
    unit: "g",
    std: 0.00076,
    meaning: "Coffee that dissolves out of the puck over a whole shot",
  },
  dissolveMidpointS: {
    value: 19.83327,
    unit: "s",
    std: 0.014,
    meaning: "Time by which half of it has dissolved",
  },
  dissolveWidthS: {
    value: 9.34126,
    unit: "s",
    std: 0.024,
    meaning: "How spread out in time the dissolving is",
  },
  doseG: { value: 18.5, unit: "g", meaning: "Dry coffee in the basket" },
} as const satisfies Record<string, Parameter>;
