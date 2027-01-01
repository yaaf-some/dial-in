import { evaluateBrew, type Shot } from "@dial-in/shared";
import { toDisc } from "../lib/compass-geometry.ts";
import { shots } from "../lib/resources.ts";
import { formatRatio, METHOD_NAMES, ROAST_NAMES, TASTE_NAMES } from "../lib/words.ts";
import { Notice, Skeleton } from "../ui/states.tsx";
import { useStore } from "../ui/use-store.ts";
import { Section } from "../xray/wire.tsx";
import { logStore } from "./log-shot.ts";

const when = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** The shot's place on the compass, small. */
function Mark({ shot }: { shot: Shot }) {
  const { x, y } = toDisc(evaluateBrew(shot, shot.engineVersion).compass);
  return (
    <svg viewBox="-12 -12 24 24" className="mark" aria-hidden="true">
      <circle r={11} />
      <path d="M-11 0H11M0 -11V11" />
      <circle className="mark-dot" cx={x * 11} cy={y * 11} r={2.4} />
    </svg>
  );
}

function Entry({ shot, isNew }: { shot: Shot; isNew: boolean }) {
  const { method, roast, doseG, yieldG, timeS, tempC } = shot;
  return (
    <li className="entry" data-new={isNew || undefined}>
      <Mark shot={shot} />
      <span className="entry-when">
        <time dateTime={shot.createdAt}>{when.format(new Date(shot.createdAt))}</time>
        {shot.isSeeded && <small>sample</small>}
      </span>
      <span className="entry-kind">
        {METHOD_NAMES[method]}
        <small>{ROAST_NAMES[roast].toLowerCase()}</small>
      </span>
      <span className="entry-numbers">
        {doseG} g to {yieldG} g, {formatRatio(yieldG / doseG, method)}
        <small>
          {timeS} s at {tempC} °C
        </small>
      </span>
      <span className="entry-taste">
        {TASTE_NAMES[shot.perceivedTaste]}
        <small>{shot.engineVersion}</small>
      </span>
      <span className="entry-score">
        <span className="sr-only">Score </span>
        {shot.score}
      </span>
      <span className="entry-advice">{shot.adviceSummary}</span>
    </li>
  );
}

export function Ledger() {
  const { data, error, loading } = useStore(shots);
  const { shotId } = useStore(logStore);
  return (
    <Section id="ledger" label="Tasting log" className="spread">
      <div className="spread-head">
        <h2>Tasting log</h2>
        <p>The latest 25 shots from everyone who used this bench.</p>
      </div>
      <div>
        {error && <Notice error={error} what="the log" retry={shots.load} />}
        {!data && loading && <Skeleton rows={8} className="entry-gap" />}
        {data?.shots.length === 0 && (
          <p className="empty">Nothing logged yet. Pull a shot and be the first.</p>
        )}
        <ol className="ledger">
          {data?.shots.map((shot) => (
            <Entry key={shot.id} shot={shot} isNew={shot.id === shotId} />
          ))}
        </ol>
      </div>
    </Section>
  );
}
