import { TASTES } from "@dial-in/shared";
import { benchStore, toggleTaste } from "../bench/brew.ts";
import { config } from "../lib/resources.ts";
import { explain, TASTE_NAMES } from "../lib/words.ts";
import { useStore } from "../ui/use-store.ts";
import { Section } from "../xray/wire.tsx";
import { logShot, logStore } from "./log-shot.ts";

export function TastePicker() {
  const bench = useStore(benchStore);
  const log = useStore(logStore);
  const paused = useStore(config).data?.writesEnabled === false;
  // A result belongs to the shot it was for. Touch anything and the form is fresh again.
  const status = log.bench === bench ? log.status : "idle";
  const note = paused
    ? "Logging is switched off right now. The bench still works."
    : status === "failed" && log.error
      ? explain(log.error)
      : status === "logged"
        ? "Logged. It is the first line of the tasting log."
        : bench.taste
          ? "Saved for everyone to see, without a name."
          : "Pick one and the advice takes it into account.";
  return (
    <Section id="taste" label="Log this shot" className="taste">
      <fieldset>
        <legend>How did it taste?</legend>
        {TASTES.map((taste) => (
          <button
            key={taste}
            type="button"
            aria-pressed={bench.taste === taste}
            onClick={() => toggleTaste(taste)}
          >
            {TASTE_NAMES[taste]}
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        className="primary"
        disabled={paused || !bench.taste || status === "sending" || status === "logged"}
        onClick={logShot}
      >
        {status === "sending"
          ? "Logging"
          : status === "logged"
            ? "Logged"
            : "Log this shot"}
      </button>
      <p role="status" data-bad={status === "failed" || undefined}>
        {note}
      </p>
    </Section>
  );
}
