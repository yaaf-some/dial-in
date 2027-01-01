import {
  CACHE_STATUSES,
  type CacheStatus,
  RINGS,
  type Ring,
  TELEMETRY_HEADERS,
  type XRaySpan,
} from "@dial-in/shared";
import { pushRecent } from "./ring-buffer.ts";
import { parseServerTiming } from "./server-timing.ts";
import { createStore } from "./store.ts";

const oneOf = <T extends string>(options: readonly T[], value: string | null): T | null =>
  options.find((option) => option === value) ?? null;

const RAW_HEADERS = ["Server-Timing", ...Object.values(TELEMETRY_HEADERS)];

export function spanFromResponse(
  request: { id: string; timestamp: number; method: "GET" | "POST"; path: string },
  response: Pick<Response, "status" | "headers">,
  clientTtfbMs: number | null,
): XRaySpan {
  const { headers, status } = response;
  const read = (name: keyof typeof TELEMETRY_HEADERS) =>
    headers.get(TELEMETRY_HEADERS[name]) || null;
  return {
    ...request,
    status,
    commitSha: read("commit"),
    pop: read("pop"),
    ring: oneOf<Ring>(RINGS, read("ring")),
    isolate: oneOf(["cold", "warm"] as const, read("isolate")),
    cache: oneOf<CacheStatus>(CACHE_STATUSES, read("cache")),
    timings: {
      clientTtfbMs,
      serverSegments: parseServerTiming(headers.get("Server-Timing")),
    },
    rawHeaders: Object.fromEntries(
      RAW_HEADERS.flatMap((name) => {
        const value = headers.get(name);
        return value === null ? [] : [[name, value]];
      }),
    ),
  };
}

export type Route = `${"GET" | "POST"} ${string}`;
export const routeOf = ({ method, path }: Pick<XRaySpan, "method" | "path">): Route =>
  `${method} ${path}`;

export interface Telemetry {
  spans: readonly XRaySpan[];
  /** Kept apart from the ten spans, so a busy slider cannot push out a section's tag. */
  lastByRoute: Readonly<Record<Route, XRaySpan>>;
}

export const telemetryStore = createStore<Telemetry>({ spans: [], lastByRoute: {} });

export const recordSpan = (span: XRaySpan) =>
  telemetryStore.set(({ spans, lastByRoute }) => ({
    spans: pushRecent(spans, span),
    lastByRoute: { ...lastByRoute, [routeOf(span)]: span },
  }));
