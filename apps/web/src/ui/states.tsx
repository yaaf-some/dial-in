import type { ApiError } from "../lib/api.ts";
import { explain } from "../lib/words.ts";

export function Notice(props: { error: ApiError; what: string; retry: () => void }) {
  const { error, what, retry } = props;
  return (
    <div className="notice" role="alert">
      <p>
        Could not load {what}. {explain(error)}
      </p>
      <button type="button" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

/** Empty ruled lines of the final height, so nothing moves when the data lands. */
export function Skeleton({ rows, className }: { rows: number; className: string }) {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, i) => `line ${i}`).map((key) => (
        <div key={key} className={className} />
      ))}
    </div>
  );
}
