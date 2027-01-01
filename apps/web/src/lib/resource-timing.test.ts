import { expect, it } from "vitest";
import { type Call, matchEntry, type TimingEntry, ttfbOf } from "./resource-timing.ts";

const url = "https://dialin.test/api/shots";
const entry = (startTime: number, edge = 1): TimingEntry => ({
  name: url,
  startTime,
  requestStart: startTime + 1,
  responseStart: startTime + 5,
  responseEnd: startTime + 6,
  serverTiming: [{ name: "edge", duration: edge, description: "" }],
});
const call = (startedAt: number): Call => ({ url, startedAt });
const edgeIs = (ms: number) => (e: TimingEntry) => e.serverTiming?.[0]?.duration === ms;

it("gives each of two overlapping calls to one URL its own entry", () => {
  const [a, b] = [call(10), call(12)];
  // The second call finished first.
  const entries = [entry(12.1), entry(10.1)];
  expect(matchEntry(entries, a, [a, b], edgeIs(1))?.startTime).toBe(10.1);
  expect(matchEntry(entries, b, [a, b], edgeIs(1))?.startTime).toBe(12.1);
});

it("does not take a later call's entry while its own is still missing", () => {
  const [a, b] = [call(10), call(12)];
  expect(matchEntry([entry(12.1)], a, [a, b], edgeIs(1))).toBeNull();
});

it("separates calls from the same instant by server timing, or gives up", () => {
  const [a, b] = [call(10), call(10)];
  const entries = [entry(10, 1), entry(10, 2)];
  expect(matchEntry(entries, b, [a, b], edgeIs(2))).toBe(entries[1]);
  expect(matchEntry([entry(10, 1), entry(10, 1)], b, [a, b], edgeIs(1))).toBeNull();
  expect(matchEntry([entry(10, 1)], b, [a, b], edgeIs(2))).toBeNull();
});

it("ignores other URLs and aborted requests", () => {
  const a = call(10);
  const other = { ...entry(10), name: `${url}?x` };
  const aborted = { ...entry(10), responseStart: 0 };
  expect(matchEntry([other, aborted], a, [a], edgeIs(1))).toBeNull();
});

it("measures from request start to first byte", () => {
  expect(ttfbOf(entry(10))).toBe(4);
  expect(ttfbOf({ ...entry(10), requestStart: 0 })).toBeNull();
});
