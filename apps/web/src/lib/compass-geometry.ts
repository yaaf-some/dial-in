import { type BrewInput, type EngineVersion, evaluateBrew } from "@dial-in/shared";

export interface Point {
  x: number;
  y: number;
}
export type Compass = { extraction: number; strength: number };

/**
 * The engine's two axes fill a square and the instrument is round. This maps one onto
 * the other smoothly: each axis keeps its scale and the corners land on the rim.
 * y grows downwards, as in SVG.
 */
export const toDisc = ({ extraction: x, strength: y }: Compass): Point => ({
  x: x * Math.sqrt(1 - (y * y) / 2),
  y: -y * Math.sqrt(1 - (x * x) / 2),
});

const cross = (o: Point, a: Point, b: Point) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const line: Point[] = [];
    for (const point of list) {
      while (line.length > 1) {
        const [o, a] = line.slice(-2) as [Point, Point];
        if (cross(o, a, point) > 0) break;
        line.pop();
      }
      line.push(point);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

const STEPS = [0, 0.25, 0.5, 0.75, 1];

/**
 * The outline of every brew inside the engine's own windows. Taken from the engine, so
 * the drawn target moves when the engine's targets do.
 */
export function targetZone(
  brew: Pick<BrewInput, "method" | "roast">,
  version: EngineVersion,
): Point[] {
  const at = (ratio: number, timeS: number, tempC: number) =>
    evaluateBrew({ ...brew, doseG: 10, yieldG: ratio * 10, timeS, tempC }, version);
  const { ratio, timeS, tempC } = at(2, 30, 90).targets;
  const between = ([lo, hi]: readonly [number, number]) =>
    STEPS.map((t) => lo + (hi - lo) * t);
  return hull(
    between(ratio).flatMap((r) =>
      between(timeS).flatMap((s) =>
        between(tempC).map((c) => toDisc(at(r, s, c).compass)),
      ),
    ),
  );
}

export const insideZone = (zone: readonly Point[], point: Point) =>
  zone.every((a, i) => cross(a, zone[(i + 1) % zone.length] ?? a, point) >= -1e-3);

/** The needle's reading in words, for people who cannot see it. */
export function describeCompass(compass: Compass, zone: readonly Point[]): string {
  const point = toDisc(compass);
  if (insideZone(zone, point)) return "Inside the target zone";
  const xs = zone.map(({ x }) => x);
  const ys = zone.map(({ y }) => y);
  const words = [
    point.x < Math.min(...xs) && "under-extracted, leaning sour",
    point.x > Math.max(...xs) && "over-extracted, leaning bitter",
    point.y < Math.min(...ys) && "intense",
    point.y > Math.max(...ys) && "thin",
  ].filter(Boolean);
  return words.length ? `Reads ${words.join(" and ")}` : "Just outside the target zone";
}
