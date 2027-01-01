import type { Point } from "./compass-geometry.ts";

export interface SpringState {
  position: Point;
  velocity: Point;
}

const STIFFNESS = 900;
const DAMPING = 46;
const MAX_STEP_S = 1 / 240;

/** Moves a spring towards its target. Small fixed steps keep it stable on slow frames. */
export function stepSpring(state: SpringState, target: Point, seconds: number) {
  let { position, velocity } = state;
  for (let left = Math.min(seconds, 0.1); left > 0; left -= MAX_STEP_S) {
    const dt = Math.min(left, MAX_STEP_S);
    const pull = (axis: "x" | "y") =>
      velocity[axis] +
      ((target[axis] - position[axis]) * STIFFNESS - velocity[axis] * DAMPING) * dt;
    velocity = { x: pull("x"), y: pull("y") };
    position = { x: position.x + velocity.x * dt, y: position.y + velocity.y * dt };
  }
  return { position, velocity };
}

export const isSettled = ({ position, velocity }: SpringState, target: Point) =>
  Math.hypot(target.x - position.x, target.y - position.y) < 5e-4 &&
  Math.hypot(velocity.x, velocity.y) < 5e-3;

/**
 * Drives a needle outside React: one write per frame while it moves, and no frames at
 * all while it rests.
 */
export function createNeedle(
  start: Point,
  draw: (point: Point) => void,
  isReduced: () => boolean,
) {
  let state: SpringState = { position: start, velocity: { x: 0, y: 0 } };
  let target = start;
  let frame = 0;
  let last = 0;
  const rest = () => {
    state = { position: target, velocity: { x: 0, y: 0 } };
    frame = 0;
    draw(target);
  };
  const tick = (now: number) => {
    state = stepSpring(state, target, Math.max(0, now - last) / 1000);
    last = now;
    if (isSettled(state, target)) return rest();
    draw(state.position);
    frame = requestAnimationFrame(tick);
  };
  draw(start);
  return {
    aim(next: Point) {
      target = next;
      if (isReduced()) {
        cancelAnimationFrame(frame);
        rest();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
    stop: () => cancelAnimationFrame(frame),
  };
}
