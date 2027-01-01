import { CACHE_BYPASS_HEADER, errorResponseSchema } from "@dial-in/shared";
import type { z } from "zod";
import { type Call, matchEntry, type TimingEntry, ttfbOf } from "./resource-timing.ts";
import { parseServerTiming } from "./server-timing.ts";
import { createStore } from "./store.ts";
import { recordSpan, spanFromResponse } from "./telemetry.ts";

/** When on, every read asks the Worker to skip its cache and query D1. */
export const bypassStore = createStore(false);

export class ApiError extends Error {
  override name = "ApiError";
  constructor(
    readonly code: string,
    message: string,
    readonly status: number | null,
    readonly retryAfterS: number | null = null,
  ) {
    super(message);
  }
}

// An observer and not performance.getEntries(): that buffer stops at 250 entries, which
// a few minutes of slider use can fill.
let recentEntries: TimingEntry[] = [];
let recentCalls: Call[] = [];
const arrivals = new Set<() => void>();
if (typeof PerformanceObserver !== "undefined") {
  new PerformanceObserver((list) => {
    const api = (list.getEntries() as PerformanceResourceTiming[]).filter(({ name }) =>
      new URL(name).pathname.startsWith("/api/"),
    );
    recentEntries = [...recentEntries, ...api].slice(-40);
    for (const arrive of arrivals) arrive();
  }).observe({ type: "resource", buffered: true });
}

/** The browser reports an entry a moment after the body ends. Waits briefly, then null. */
function measureTtfb(call: Call, headers: Headers): Promise<number | null> {
  const expected = parseServerTiming(headers.get("Server-Timing"));
  const sameServerTiming = (entry: TimingEntry) =>
    entry.serverTiming?.length === expected.length &&
    expected.every(({ name, durMs, desc }, i) => {
      const seen = entry.serverTiming?.[i];
      return (
        seen?.name === name &&
        seen.duration === (durMs ?? 0) &&
        seen.description === (desc ?? "")
      );
    });
  return new Promise((resolve) => {
    const finish = (entry: TimingEntry | null) => {
      arrivals.delete(look);
      clearTimeout(timer);
      resolve(entry && ttfbOf(entry));
    };
    const look = () => {
      const entry = matchEntry(recentEntries, call, recentCalls, sameServerTiming);
      if (entry) finish(entry);
    };
    const timer = setTimeout(() => finish(null), 500);
    arrivals.add(look);
    look();
  });
}

function failure(response: Response, body: unknown): ApiError {
  const parsed = errorResponseSchema.safeParse(body);
  const retryAfter = Number(response.headers.get("Retry-After") ?? Number.NaN);
  return new ApiError(
    parsed.data?.error.code ?? "unexpected",
    parsed.data?.error.message ?? `The server answered with status ${response.status}.`,
    response.status,
    Number.isFinite(retryAfter) ? retryAfter : null,
  );
}

interface Options<T> {
  schema: z.ZodType<T>;
  method?: "GET" | "POST";
  body?: unknown;
  signal?: AbortSignal;
}

/** The only way this page talks to the API. Every response becomes one X-Ray span. */
export async function apiFetch<T>(path: string, options: Options<T>): Promise<T> {
  const { schema, method = "GET", body, signal } = options;
  const headers = new Headers({ Accept: "application/json" });
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (method === "GET" && bypassStore.get()) headers.set(CACHE_BYPASS_HEADER, "1");

  const timestamp = Date.now();
  const call = { url: new URL(path, location.origin).href, startedAt: performance.now() };
  recentCalls = [...recentCalls, call].slice(-40);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      signal: signal ?? null,
      body: body === undefined ? null : JSON.stringify(body),
      // The browser's own cache would hide the edge cache this page exists to show.
      cache: "no-store",
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("network", "The server could not be reached.", null);
  }

  const text = await response.text();
  void measureTtfb(call, response.headers).then((ttfb) =>
    recordSpan(
      spanFromResponse(
        { id: crypto.randomUUID(), timestamp, method, path },
        response,
        ttfb,
      ),
    ),
  );

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  if (!response.ok) throw failure(response, json);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(
      "bad_response",
      "The server sent an answer this page cannot read.",
      response.status,
    );
  }
  return parsed.data;
}
