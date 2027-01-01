import type { Ring } from "./schemas.ts";

export const TELEMETRY_HEADERS = {
  commit: "X-Dialin-Commit",
  ring: "X-Dialin-Ring",
  pop: "X-Dialin-Pop",
  isolate: "X-Dialin-Isolate",
  cache: "X-Dialin-Cache",
  traceId: "X-Dialin-Trace-Id",
} as const;

export const CACHE_BYPASS_HEADER = "X-Dialin-Cache-Bypass";
export const RING_COOKIE = "dialin_ring";
export const SESSION_COOKIE = "dialin_session";

export const CACHE_STATUSES = ["HIT", "MISS", "PURGED", "BYPASS"] as const;
export type CacheStatus = (typeof CACHE_STATUSES)[number];
export type IsolateState = "cold" | "warm";

export interface ServerSegment {
  name: string;
  durMs: number;
  desc?: string;
}

/** One API request as the browser saw it. Built only from real headers and timings. */
export interface XRaySpan {
  id: string;
  timestamp: number;
  method: "GET" | "POST";
  path: string;
  status: number;
  pop: string;
  commitSha: string;
  ring: Ring;
  isolate: IsolateState;
  cache: CacheStatus;
  timings: {
    clientTtfbMs: number;
    serverSegments: ServerSegment[];
  };
  /** Every telemetry header exactly as received, for the raw view. */
  rawHeaders: Record<string, string>;
}
