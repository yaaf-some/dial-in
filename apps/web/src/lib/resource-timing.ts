/** The parts of PerformanceResourceTiming the collector reads. */
export interface TimingEntry {
  name: string;
  startTime: number;
  requestStart: number;
  responseStart: number;
  responseEnd: number;
  serverTiming?: readonly { name: string; duration: number; description: string }[];
}

export interface Call {
  url: string;
  startedAt: number;
}

// Browsers round both clocks, so two marks this close cannot be put in order.
const CLOCK_GRAIN_MS = 0.15;

/**
 * Finds the entry of one exact call. The browser gives no id to join on, but an entry
 * belongs to the last call for its URL that started at or before it. When two calls
 * started too close together to order, the server's own timings decide, and if those
 * are equal too the answer is null and not a guess.
 */
export function matchEntry(
  entries: readonly TimingEntry[],
  call: Call,
  calls: readonly Call[],
  sameServerTiming: (entry: TimingEntry) => boolean,
): TimingEntry | null {
  const sameUrl = calls.filter(({ url }) => url === call.url);
  const mine = entries.filter((entry) => {
    if (entry.name !== call.url || entry.responseStart === 0) return false;
    const before = sameUrl.filter(
      ({ startedAt }) => startedAt <= entry.startTime + CLOCK_GRAIN_MS,
    );
    const latest = Math.max(...before.map(({ startedAt }) => startedAt));
    return before.includes(call) && latest - call.startedAt <= CLOCK_GRAIN_MS;
  });
  if (mine.length <= 1) {
    const rivals = sameUrl.filter(
      (other) =>
        other !== call && Math.abs(other.startedAt - call.startedAt) <= CLOCK_GRAIN_MS,
    );
    // A single entry may still be the rival's while ours has not been reported yet.
    return mine[0] && (rivals.length === 0 || sameServerTiming(mine[0])) ? mine[0] : null;
  }
  const matching = mine.filter(sameServerTiming);
  return matching.length === 1 ? (matching[0] ?? null) : null;
}

export const ttfbOf = ({ requestStart, responseStart }: TimingEntry) =>
  requestStart > 0 && responseStart >= requestStart ? responseStart - requestStart : null;
