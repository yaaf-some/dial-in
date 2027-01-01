import {
  type CacheStatus,
  type IsolateState,
  type Ring,
  TELEMETRY_HEADERS,
} from "@dial-in/shared";

const SEGMENT_ORDER = ["edge", "cache", "d1", "engine", "sql"] as const;
type SegmentName = (typeof SEGMENT_ORDER)[number];

let coldStart = true;

const TRACEPARENT = /^00-(?!0{32})([0-9a-f]{32})-(?!0{16})[0-9a-f]{16}-[0-9a-f]{2}$/;

/**
 * What really happened during one request. A segment exists only if its work ran.
 *
 * Deployed Workers freeze their clocks between I/O as a Spectre defence, so a segment
 * that is pure CPU (engine) honestly reads 0 in production. It is reported as measured
 * and never estimated. https://developers.cloudflare.com/workers/runtime-apis/performance/
 */
export class Telemetry {
  readonly traceId: string;
  readonly isolate: IsolateState;
  readonly pop: string;
  cache: CacheStatus = "BYPASS";
  readonly #start = performance.now();
  readonly #segments = new Map<SegmentName, { durMs: number; desc: string }>();

  constructor(
    request: Request,
    readonly commit: string,
  ) {
    this.traceId =
      TRACEPARENT.exec(request.headers.get("traceparent") ?? "")?.[1] ??
      crypto.randomUUID().replaceAll("-", "");
    this.isolate = coldStart ? "cold" : "warm";
    coldStart = false;
    const colo = (request.cf as { colo?: unknown } | undefined)?.colo;
    this.pop = typeof colo === "string" ? colo : "LOCAL";
  }

  /** Times `work`, adding to the segment if it already ran. Failed work is still work. */
  async time<T>(name: SegmentName, desc: string, work: () => T | Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await work();
    } finally {
      this.record(name, performance.now() - start, desc);
    }
  }

  record(name: SegmentName, durMs: number, desc: string) {
    const before = this.#segments.get(name)?.durMs ?? 0;
    this.#segments.set(name, { durMs: before + durMs, desc });
  }

  /** Writes the headers and the log line. Call once, last. */
  finish(request: Request, headers: Headers, status: number, ring: Ring) {
    const ms = performance.now() - this.#start;
    this.record("edge", ms, "Worker total");
    const cacheSegment = this.#segments.get("cache");
    if (cacheSegment) cacheSegment.desc = `EDGE ${this.cache}`;

    headers.set(
      "Server-Timing",
      SEGMENT_ORDER.flatMap((name) => {
        const segment = this.#segments.get(name);
        if (!segment) return [];
        return `${name};dur=${Number(segment.durMs.toFixed(2))};desc="${segment.desc}"`;
      }).join(", "),
    );
    headers.set(TELEMETRY_HEADERS.commit, this.commit);
    headers.set(TELEMETRY_HEADERS.ring, ring);
    headers.set(TELEMETRY_HEADERS.pop, this.pop);
    headers.set(TELEMETRY_HEADERS.isolate, this.isolate);
    headers.set(TELEMETRY_HEADERS.cache, this.cache);
    headers.set(TELEMETRY_HEADERS.traceId, this.traceId);

    // No address and no session id: the log must not identify a visitor.
    console.log(
      JSON.stringify({
        traceId: this.traceId,
        path: new URL(request.url).pathname,
        status,
        cache: this.cache,
        ring,
        ms: Number(ms.toFixed(2)),
      }),
    );
  }
}
