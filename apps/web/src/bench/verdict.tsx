import type { Evaluation } from "@dial-in/shared";
import { explain } from "../lib/words.ts";
import { useStore } from "../ui/use-store.ts";
import { benchStore } from "./brew.ts";
import { verdictStore } from "./evaluator.ts";

const LEVER_TITLES: Record<Evaluation["advice"]["lever"], string> = {
  none: "Leave it alone",
  grind: "Change the grind",
  yield: "Change the yield",
  dose: "Change the dose",
  time: "Change the time",
  temperature: "Change the temperature",
  prep: "Work on the puck",
};

/** The server's answer. While the bench is ahead of it, it dims instead of guessing. */
export function VerdictPanel() {
  const { evaluation, answeredFor, error } = useStore(verdictStore);
  const bench = useStore(benchStore);
  const current = answeredFor === bench;
  const lever = evaluation?.advice.lever;
  const title =
    lever === "yield" && bench.brew.method === "aeropress"
      ? "Change the water"
      : lever && LEVER_TITLES[lever];
  return (
    <div className="verdict" data-stale={(evaluation && !current) || undefined}>
      <p className="score" data-testid="score">
        <span className="sr-only">Score </span>
        <b>{evaluation?.score ?? "–"}</b>
        <span>out of 100{evaluation && <>, by {evaluation.engineVersion}</>}</span>
      </p>
      <div aria-live="polite" className="advice">
        {evaluation && (
          <>
            <h2>{title}</h2>
            <p data-testid="advice">{evaluation.advice.summary}</p>
            {evaluation.diagnostics.map(({ code, summary }) => (
              <p key={code} className="diagnostic">
                {summary}
              </p>
            ))}
          </>
        )}
        {!evaluation && !error && <p>Asking the server about this brew.</p>}
        {error && (
          <p className="problem">
            {explain(error)}
            {evaluation && " The score shown is for your earlier numbers."} The compass
            still works.
          </p>
        )}
      </div>
    </div>
  );
}

/** What v2 did differently from v1 for this exact brew, in the server's own words. */
export function CanaryDelta() {
  const delta = useStore(verdictStore).evaluation?.delta;
  if (!delta) return null;
  const { scoreChange, changes } = delta;
  return (
    <div className="delta" data-testid="canary-delta">
      <b>v2 CANARY DELTA</b>
      {changes.length === 0 && scoreChange === 0 ? (
        <span>Same answer as v1 for this brew.</span>
      ) : (
        <>
          <span>
            {scoreChange === 0
              ? "same score"
              : `score ${scoreChange > 0 ? "+" : "−"}${Math.abs(scoreChange)}`}
          </span>
          {changes.map(({ field, v1, v2 }) => (
            <span key={field}>
              {field === "advice" ? (
                <>
                  <i>v1 advice was</i> {v1}
                </>
              ) : (
                <>
                  <i>
                    {field} {v1} to
                  </i>{" "}
                  {v2}
                </>
              )}
            </span>
          ))}
        </>
      )}
    </div>
  );
}
