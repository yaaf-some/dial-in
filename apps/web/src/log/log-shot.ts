import { logShotResponseSchema } from "@dial-in/shared";
import { type Bench, benchStore } from "../bench/brew.ts";
import { type ApiError, apiFetch } from "../lib/api.ts";
import { toApiError } from "../lib/resource.ts";
import { shots } from "../lib/resources.ts";
import { createStore } from "../lib/store.ts";

export interface LogState {
  status: "idle" | "sending" | "logged" | "failed";
  /** The bench this state belongs to. A changed bench makes it out of date. */
  bench: Bench | null;
  shotId: string | null;
  error: ApiError | null;
}

const IDLE: LogState = { status: "idle", bench: null, shotId: null, error: null };
export const logStore = createStore<LogState>(IDLE);

export async function logShot() {
  const bench = benchStore.get();
  if (!bench.taste || logStore.get().status === "sending") return;
  logStore.set({ ...IDLE, status: "sending", bench });
  try {
    const { shot } = await apiFetch("/api/shots", {
      method: "POST",
      body: { ...bench.brew, recipeId: bench.recipeId, perceivedTaste: bench.taste },
      schema: logShotResponseSchema,
    });
    logStore.set({ ...IDLE, status: "logged", bench, shotId: shot.id });
  } catch (error) {
    logStore.set({ ...IDLE, status: "failed", bench, error: toApiError(error) });
    return;
  }
  // The insert purged the cached list. The first read misses and fills the cache again,
  // the second shows that it did.
  await shots.load();
  await shots.load();
}
