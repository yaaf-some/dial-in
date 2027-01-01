import { z } from "zod";

export const METHODS = ["espresso_51", "espresso_58", "aeropress"] as const;
export const ROASTS = ["light", "medium", "medium_dark", "dark"] as const;
export const TASTES = ["sour", "balanced", "bitter", "hollow", "astringent"] as const;
export const ENGINE_VERSIONS = ["v1-stable", "v2-canary"] as const;
export const RINGS = ["stable", "canary"] as const;

export const methodSchema = z.enum(METHODS);
export const roastSchema = z.enum(ROASTS);
export const tasteSchema = z.enum(TASTES);
export const engineVersionSchema = z.enum(ENGINE_VERSIONS);
export const ringSchema = z.enum(RINGS);

export type Method = z.infer<typeof methodSchema>;
export type Roast = z.infer<typeof roastSchema>;
export type Taste = z.infer<typeof tasteSchema>;
export type EngineVersion = z.infer<typeof engineVersionSchema>;
export type Ring = z.infer<typeof ringSchema>;

/** Hard bounds for anything a visitor can send. Sliders in the UI use the same numbers. */
export const BREW_LIMITS = {
  doseG: { min: 5, max: 30, step: 0.1 },
  yieldG: { min: 10, max: 400, step: 1 },
  timeS: { min: 5, max: 300, step: 1 },
  tempC: { min: 75, max: 100, step: 1 },
} as const;

/** Largest request body the API reads, in bytes. */
export const MAX_BODY_BYTES = 2048;

const bounded = ({ min, max }: { min: number; max: number }) =>
  z.number().min(min).max(max);

/**
 * What a visitor can send. Every field is an enum or a bounded number and unknown keys
 * are rejected, so there is no free text to sanitise.
 */
export const brewInputSchema = z.strictObject({
  method: methodSchema,
  roast: roastSchema,
  doseG: bounded(BREW_LIMITS.doseG),
  yieldG: bounded(BREW_LIMITS.yieldG),
  timeS: bounded(BREW_LIMITS.timeS).int(),
  tempC: bounded(BREW_LIMITS.tempC).int(),
  perceivedTaste: tasteSchema.optional(),
});
export type BrewInput = z.infer<typeof brewInputSchema>;

export const shotInputSchema = brewInputSchema.extend({
  recipeId: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .nullish(),
  perceivedTaste: tasteSchema,
});
export type ShotInput = z.infer<typeof shotInputSchema>;

export const recipeSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  method: methodSchema,
  roast: roastSchema,
  doseG: z.number(),
  yieldG: z.number(),
  timeS: z.number(),
  tempC: z.number(),
  grindNote: z.string(),
  tastingNotes: z.string(),
});
export type Recipe = z.infer<typeof recipeSchema>;

export const shotSchema = z.object({
  id: z.string(),
  recipeId: z.string().nullable(),
  method: methodSchema,
  roast: roastSchema,
  doseG: z.number(),
  yieldG: z.number(),
  timeS: z.number(),
  tempC: z.number(),
  perceivedTaste: tasteSchema,
  engineVersion: engineVersionSchema,
  score: z.number(),
  adviceSummary: z.string(),
  isSeeded: z.boolean(),
  createdAt: z.string(),
});
export type Shot = z.infer<typeof shotSchema>;

const rangeSchema = z.tuple([z.number(), z.number()]);
export type Range = z.infer<typeof rangeSchema>;

export const evaluationSchema = z.object({
  engineVersion: engineVersionSchema,
  /** 0 to 100. 100 means every measured value sits inside its target. */
  score: z.number(),
  /** Grams out per gram in, two decimals. */
  ratio: z.number(),
  /** Grams per second, two decimals. */
  flowRateGs: z.number(),
  targets: z.object({
    doseG: rangeSchema,
    ratio: rangeSchema,
    timeS: rangeSchema,
    tempC: rangeSchema,
  }),
  /** Where the brew sits on the compass. Both axes run from -1 to 1 and 0 is dialled in. */
  compass: z.object({
    /** -1 under-extracted (sour), 1 over-extracted (bitter). */
    extraction: z.number(),
    /** -1 thin, 1 intense. */
    strength: z.number(),
  }),
  /** The single change to make next. */
  advice: z.object({
    lever: z.enum(["none", "grind", "yield", "dose", "time", "temperature", "prep"]),
    summary: z.string(),
    /**
     * The number the summary tells you to hit. Flow is used when the summary names a yield
     * and a time together. Null when there is nothing to change or no number to aim for.
     */
    aim: z
      .object({
        field: z.enum(["doseG", "yieldG", "timeS", "tempC", "flowRateGs"]),
        value: z.number(),
      })
      .nullable(),
  }),
  /** v2 only. Empty for v1. */
  diagnostics: z.array(
    z.object({
      code: z.enum(["channeling", "choking", "roast_compensation"]),
      summary: z.string(),
    }),
  ),
  /** v2 only: what changed against v1 for this same brew. Null for v1. */
  delta: z
    .object({
      scoreChange: z.number(),
      changes: z.array(z.object({ field: z.string(), v1: z.string(), v2: z.string() })),
    })
    .nullable(),
});
export type Evaluation = z.infer<typeof evaluationSchema>;

export const recipesResponseSchema = z.object({ recipes: z.array(recipeSchema) });
export const shotsResponseSchema = z.object({ shots: z.array(shotSchema) });
export const evaluateResponseSchema = z.object({ evaluation: evaluationSchema });
export const logShotResponseSchema = z.object({
  shot: shotSchema,
  evaluation: evaluationSchema,
});
export const healthResponseSchema = z.object({
  ok: z.boolean(),
  commit: z.string(),
  pop: z.string(),
  isolate: z.enum(["cold", "warm"]),
});
export const configResponseSchema = z.object({
  writesEnabled: z.boolean(),
  bannerNotice: z.string().nullable(),
  canaryDefaultPct: z.number().int().min(0).max(100),
});
export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
