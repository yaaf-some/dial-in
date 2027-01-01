import { type Evaluation, evaluateResponseSchema } from "@dial-in/shared";
import { type ApiError, apiFetch } from "../lib/api.ts";
import { toApiError } from "../lib/resource.ts";
import { createStore } from "../lib/store.ts";
import { type Bench, benchStore } from "./brew.ts";

export interface Verdict {
  /** The server's last answer, and the bench it was given for. */
  evaluation: Evaluation | null;
  answeredFor: Bench | null;
  error: ApiError | null;
}

export const verdictStore = createStore<Verdict>({
  evaluation: null,
  answeredFor: null,
  error: null,
});

// Long enough that one slider drag is one request: the API allows 60 a minute.
const DEBOUNCE_MS = 220;

let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight: AbortController | undefined;

/** Asks the server about the bench as it is now. Cancels any older question. */
export async function evaluateNow() {
  clearTimeout(timer);
  inFlight?.abort();
  const controller = new AbortController();
  inFlight = controller;
  const bench = benchStore.get();
  try {
    const { evaluation } = await apiFetch("/api/evaluate", {
      method: "POST",
      body: { ...bench.brew, ...(bench.taste && { perceivedTaste: bench.taste }) },
      schema: evaluateResponseSchema,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    verdictStore.set({ evaluation, answeredFor: bench, error: null });
  } catch (cause) {
    if (controller.signal.aborted) return;
    const error = toApiError(cause);
    verdictStore.set((now) => ({ ...now, error }));
    if (error.retryAfterS !== null) {
      timer = setTimeout(evaluateNow, error.retryAfterS * 1000);
    }
  }
}

export function startEvaluating() {
  void evaluateNow();
  return benchStore.subscribe(() => {
    clearTimeout(timer);
    inFlight?.abort();
    timer = setTimeout(evaluateNow, DEBOUNCE_MS);
  });
}
