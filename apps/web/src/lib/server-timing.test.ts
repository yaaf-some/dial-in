import { expect, it } from "vitest";
import { parseServerTiming } from "./server-timing.ts";

it("reads the documented header", () => {
  expect(
    parseServerTiming(
      'edge;dur=1.1;desc="Worker entry", cache;dur=2.4;desc="EDGE MISS", d1;dur=8.7',
    ),
  ).toEqual([
    { name: "edge", durMs: 1.1, desc: "Worker entry" },
    { name: "cache", durMs: 2.4, desc: "EDGE MISS" },
    { name: "d1", durMs: 8.7 },
  ]);
});

it("keeps commas, semicolons and escaped quotes inside a description", () => {
  expect(parseServerTiming('d1;desc="SELECT a, b; \\"x\\"";dur=3, edge;dur=4')).toEqual([
    { name: "d1", durMs: 3, desc: 'SELECT a, b; "x"' },
    { name: "edge", durMs: 4 },
  ]);
});

it("says null, not zero, when a duration is missing or broken", () => {
  expect(
    parseServerTiming("cache;desc=HIT, d1;dur=, engine;dur=abc, edge;dur=0"),
  ).toEqual([
    { name: "cache", durMs: null, desc: "HIT" },
    { name: "d1", durMs: null },
    { name: "engine", durMs: null },
    { name: "edge", durMs: 0 },
  ]);
});

it("returns nothing for a missing or empty header", () => {
  expect(parseServerTiming(null)).toEqual([]);
  expect(parseServerTiming(" , ")).toEqual([]);
});
