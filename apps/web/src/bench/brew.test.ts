import { brewInputSchema, evaluateBrew, METHODS } from "@dial-in/shared";
import { expect, it } from "vitest";
import {
  benchStore,
  chooseMethod,
  chooseRoast,
  setField,
  sliderRange,
  toggleTaste,
} from "./brew.ts";

it.each(METHODS)("starts %s from numbers the engine accepts and scores 100", (method) => {
  chooseMethod(method);
  const { brew } = benchStore.get();
  expect(brewInputSchema.safeParse(brew).success).toBe(true);
  expect(evaluateBrew(brew, "v1-stable").score).toBe(100);
});

it("keeps the roast when the method changes", () => {
  chooseRoast("dark");
  chooseMethod("aeropress");
  expect(benchStore.get().brew).toMatchObject({ method: "aeropress", roast: "dark" });
});

it("forgets the taste when a number changes, and only then", () => {
  toggleTaste("sour");
  const { doseG } = benchStore.get().brew;
  setField("doseG", doseG);
  expect(benchStore.get().taste).toBe("sour");
  setField("doseG", doseG + 0.1);
  expect(benchStore.get().taste).toBeNull();
});

it("never leaves the API limits or stores float noise", () => {
  setField("tempC", 400);
  expect(benchStore.get().brew.tempC).toBe(100);
  setField("doseG", 15.1 + 0.2);
  expect(benchStore.get().brew.doseG).toBe(15.3);
});

it("widens the slider for a value outside its usual travel", () => {
  expect(sliderRange("espresso_51", "yieldG", 120)).toMatchObject({ min: 15, max: 120 });
});
