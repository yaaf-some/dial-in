export const TRACE_LIMIT = 10;

/** Newest first. Returns a new array and drops the oldest item past the limit. */
export const pushRecent = <T>(items: readonly T[], item: T, limit = TRACE_LIMIT): T[] =>
  [item, ...items].slice(0, limit);
