import { ApiError } from "./api.ts";
import { createStore } from "./store.ts";

export interface Resource<T> {
  /** The last good answer. Kept while a newer one loads or fails. */
  data: T | null;
  error: ApiError | null;
  loading: boolean;
}

export const toApiError = (error: unknown) =>
  error instanceof ApiError
    ? error
    : new ApiError("unexpected", "Something broke on this page.", null);

/** One readable endpoint. Only the newest call may write its answer. */
export function createResource<T>(read: () => Promise<T>) {
  const store = createStore<Resource<T>>({ data: null, error: null, loading: true });
  let newest = 0;
  return {
    ...store,
    async load() {
      const call = ++newest;
      store.set((now) => ({ ...now, loading: true }));
      try {
        const data = await read();
        if (call === newest) store.set({ data, error: null, loading: false });
      } catch (error) {
        if (call === newest) {
          store.set((now) => ({ ...now, error: toApiError(error), loading: false }));
        }
      }
    },
  };
}
