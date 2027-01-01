import { describe, expect, it } from "vitest";
import { formatMs, latencyBar } from "./latency-bar.ts";

describe("latencyBar", () => {
  it("draws the steps inside edge and the rest as network", () => {
    const bar = latencyBar(20, [
      { name: "edge", durMs: 10 },
      { name: "cache", durMs: 2 },
      { name: "d1", durMs: 6 },
    ]);
    expect(bar.edge).toMatchObject({ left: 0, width: 50 });
    expect(bar.inside).toMatchObject([
      { name: "cache", left: 0, width: 10 },
      { name: "d1", left: 10, width: 30 },
    ]);
    expect(bar.networkMs).toBe(10);
    expect(bar.networkWidth).toBe(50);
  });

  it("never lets overlapping steps leave the edge container", () => {
    const bar = latencyBar(10, [
      { name: "edge", durMs: 5 },
      { name: "cache", durMs: 5 },
      { name: "d1", durMs: 5 },
    ]);
    const last = bar.inside.at(-1);
    expect((last?.left ?? 0) + (last?.width ?? 0)).toBeCloseTo(50);
    expect(last?.durMs).toBe(5);
  });

  it("counts the sql time as part of d1 and not as a step of its own", () => {
    const bar = latencyBar(20, [
      { name: "edge", durMs: 10 },
      { name: "cache", durMs: 2 },
      { name: "d1", durMs: 8 },
      { name: "sql", durMs: 4 },
    ]);
    expect(bar.inside.map(({ name }) => name)).toEqual(["cache", "d1"]);
    expect(bar.inside[1]).toMatchObject({ left: 10, width: 40 });
    expect(bar.sql).toMatchObject({ left: 10, width: 20, durMs: 4 });
  });

  it("has no network figure when a clock is missing or they disagree", () => {
    const edge = [{ name: "edge", durMs: 5 }];
    expect(latencyBar(null, edge)).toMatchObject({ networkMs: null, networkWidth: 0 });
    expect(latencyBar(4, edge)).toMatchObject({ networkMs: null, edge: { width: 100 } });
    expect(latencyBar(4, [])).toMatchObject({ networkMs: null, edge: null });
  });

  it("gives frozen and unknown durations no width", () => {
    const bar = latencyBar(4, [
      { name: "edge", durMs: 0 },
      { name: "engine", durMs: 0 },
      { name: "cache", durMs: null },
    ]);
    expect(bar.inside.map(({ width }) => width)).toEqual([0, 0]);
    expect(bar.networkWidth).toBe(100);
  });
});

it("labels zero and missing durations honestly", () => {
  expect(formatMs(0)).toBe("0 ms, below the clock");
  expect(formatMs(null)).toBe("unavailable");
  expect(formatMs(2.84)).toBe("2.8 ms");
  expect(formatMs(240.4)).toBe("240 ms");
});
