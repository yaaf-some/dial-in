import {
  BREW_LIMITS,
  type BrewInput,
  type Method,
  type Recipe,
  type Roast,
  type Taste,
} from "@dial-in/shared";
import { createStore } from "../lib/store.ts";

export type Field = "doseG" | "yieldG" | "timeS" | "tempC";
export type Brew = Pick<BrewInput, "method" | "roast" | Field>;

export interface Bench {
  brew: Brew;
  /** The recipe the numbers started from, until the method changes. */
  recipeId: string | null;
  taste: Taste | null;
}

const ESPRESSO_TRAVEL = {
  doseG: { min: 10, max: 24 },
  yieldG: { min: 15, max: 80 },
  timeS: { min: 10, max: 60 },
  tempC: { min: 80, max: 100 },
};
/**
 * The API takes 10 to 400 g for any method. An espresso slider over that range would jump
 * several grams per pixel, so each method gets the stretch where its brews really are.
 */
const TRAVEL: Record<Method, Record<Field, { min: number; max: number }>> = {
  espresso_51: ESPRESSO_TRAVEL,
  espresso_58: ESPRESSO_TRAVEL,
  aeropress: {
    doseG: { min: 8, max: 26 },
    yieldG: { min: 100, max: 360 },
    timeS: { min: 30, max: 240 },
    tempC: { min: 75, max: 100 },
  },
};

/** Widens to fit a loaded recipe that lies outside the usual travel. */
export function sliderRange(method: Method, field: Field, value: number) {
  const { min, max } = TRAVEL[method][field];
  return {
    min: Math.min(min, value),
    max: Math.max(max, value),
    step: BREW_LIMITS[field].step,
  };
}

const DEFAULTS: Record<Method, Brew> = {
  espresso_51: {
    method: "espresso_51",
    roast: "medium",
    doseG: 15,
    yieldG: 31,
    timeS: 26,
    tempC: 92,
  },
  espresso_58: {
    method: "espresso_58",
    roast: "medium",
    doseG: 18,
    yieldG: 36,
    timeS: 26,
    tempC: 93,
  },
  aeropress: {
    method: "aeropress",
    roast: "medium",
    doseG: 15,
    yieldG: 220,
    timeS: 105,
    tempC: 90,
  },
};

export const benchStore = createStore<Bench>({
  brew: DEFAULTS.espresso_51,
  recipeId: null,
  taste: null,
});

/** Roast is a fact about the beans in the hopper, so it survives a change of method. */
export const chooseMethod = (method: Method) =>
  benchStore.set(({ brew }) => ({
    brew: { ...DEFAULTS[method], roast: brew.roast },
    recipeId: null,
    taste: null,
  }));

export const chooseRoast = (roast: Roast) =>
  benchStore.set((bench) => ({ ...bench, brew: { ...bench.brew, roast } }));

export const setField = (field: Field, value: number) =>
  benchStore.set((bench) => {
    const { min, max } = BREW_LIMITS[field];
    const next = Math.min(max, Math.max(min, Number(value.toFixed(1))));
    if (next === bench.brew[field]) return bench;
    // New numbers are a new shot, and nobody has tasted that one yet.
    return { ...bench, brew: { ...bench.brew, [field]: next }, taste: null };
  });

export const toggleTaste = (taste: Taste) =>
  benchStore.set((bench) => ({ ...bench, taste: bench.taste === taste ? null : taste }));

export const loadRecipe = (recipe: Recipe) => {
  const { id, method, roast, doseG, yieldG, timeS, tempC } = recipe;
  benchStore.set({
    brew: { method, roast, doseG, yieldG, timeS, tempC },
    recipeId: id,
    taste: null,
  });
};
