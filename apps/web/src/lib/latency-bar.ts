import type { ServerSegment } from "@dial-in/shared";

export interface BarPart {
  name: string;
  durMs: number | null;
  desc?: string;
  /** Percent of the whole bar. */
  left: number;
  width: number;
}

export interface LatencyBar {
  /** The Worker's own total. It contains every other server step. */
  edge: BarPart | null;
  inside: BarPart[];
  /** What D1 says its query took. Part of the d1 round trip, so drawn inside it. */
  sql: BarPart | null;
  /** Time to first byte minus the Worker's total. Null when it cannot be worked out. */
  networkMs: number | null;
  networkWidth: number;
}

export function latencyBar(
  ttfbMs: number | null,
  segments: readonly ServerSegment[],
): LatencyBar {
  const edgeSegment = segments.find(({ name }) => name === "edge");
  const sqlSegment = segments.find(({ name }) => name === "sql");
  const steps = segments.filter((s) => s !== edgeSegment && s !== sqlSegment);
  const edgeMs = edgeSegment?.durMs ?? null;
  // Two clocks: if the Worker claims longer than the browser waited, a remainder would
  // be negative and so there is no network figure to show.
  const networkMs =
    ttfbMs !== null && edgeMs !== null && ttfbMs >= edgeMs ? ttfbMs - edgeMs : null;

  const stepsMs = steps.reduce((sum, { durMs }) => sum + (durMs ?? 0), 0);
  // Without an edge total the steps are drawn against the browser's own wait.
  const containerMs = edgeMs ?? stepsMs;
  const totalMs = Math.max(ttfbMs ?? 0, containerMs);
  const percent = (ms: number) => (totalMs > 0 ? (ms / totalMs) * 100 : 0);
  // Steps can run at the same time, so their sum may pass the container. Shrink to fit.
  const fit = stepsMs > containerMs && stepsMs > 0 ? containerMs / stepsMs : 1;

  let left = 0;
  const inside = steps.map((step) => {
    const width = percent((step.durMs ?? 0) * fit);
    const part = { ...step, left, width };
    left += width;
    return part;
  });
  const d1 = inside.find(({ name }) => name === "d1");
  return {
    edge: edgeSegment ? { ...edgeSegment, left: 0, width: percent(edgeMs ?? 0) } : null,
    inside,
    sql: sqlSegment
      ? {
          ...sqlSegment,
          left: d1?.left ?? 0,
          width: Math.min(percent((sqlSegment.durMs ?? 0) * fit), d1?.width ?? 0),
        }
      : null,
    networkMs,
    networkWidth: networkMs === null ? 0 : percent(networkMs),
  };
}

/** Workers freeze their clock while code runs, so a real step can measure exactly 0. */
export const formatMs = (ms: number | null, missing = "unavailable") =>
  ms === null
    ? missing
    : ms === 0
      ? "0 ms, below the clock"
      : `${ms < 100 ? ms.toFixed(1) : Math.round(ms)} ms`;
