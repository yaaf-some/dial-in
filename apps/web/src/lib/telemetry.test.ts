import { expect, it } from "vitest";
import { spanFromResponse } from "./telemetry.ts";

const request = {
  id: "1",
  timestamp: 5,
  method: "GET",
  path: "/api/shots",
} as const;

it("copies telemetry from the response headers", () => {
  const headers = new Headers({
    "Server-Timing": "edge;dur=3",
    "X-Dialin-Commit": "abc1234",
    "X-Dialin-Ring": "canary",
    "X-Dialin-Pop": "AMS",
    "X-Dialin-Isolate": "warm",
    "X-Dialin-Cache": "HIT",
    "X-Other": "ignored",
  });
  expect(spanFromResponse(request, { status: 200, headers }, 4.2)).toEqual({
    ...request,
    status: 200,
    commitSha: "abc1234",
    pop: "AMS",
    ring: "canary",
    isolate: "warm",
    cache: "HIT",
    timings: { clientTtfbMs: 4.2, serverSegments: [{ name: "edge", durMs: 3 }] },
    rawHeaders: {
      "Server-Timing": "edge;dur=3",
      "X-Dialin-Commit": "abc1234",
      "X-Dialin-Ring": "canary",
      "X-Dialin-Pop": "AMS",
      "X-Dialin-Isolate": "warm",
      "X-Dialin-Cache": "HIT",
    },
  });
});

it("reports missing and unknown values as null", () => {
  const headers = new Headers({ "X-Dialin-Cache": "WARMISH", "X-Dialin-Pop": "" });
  expect(spanFromResponse(request, { status: 502, headers }, null)).toMatchObject({
    status: 502,
    commitSha: null,
    pop: null,
    ring: null,
    isolate: null,
    cache: null,
    timings: { clientTtfbMs: null, serverSegments: [] },
  });
});
