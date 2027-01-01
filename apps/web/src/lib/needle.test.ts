import { expect, it } from "vitest";
import { isSettled, type SpringState, stepSpring } from "./needle.ts";

const rest: SpringState = { position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
const target = { x: 1, y: -0.5 };

it.each([1 / 120, 1 / 60, 1 / 12])(
  "settles within half a second at %f s a frame",
  (dt) => {
    let state = rest;
    for (let t = 0; t < 0.5; t += dt) {
      state = stepSpring(state, target, dt);
      expect(state.position.x).toBeLessThan(1.1);
    }
    expect(isSettled(state, target)).toBe(true);
  },
);

it("covers most of the way in a tenth of a second, so it keeps up with a hand", () => {
  expect(stepSpring(rest, target, 0.1).position.x).toBeGreaterThan(0.75);
});
