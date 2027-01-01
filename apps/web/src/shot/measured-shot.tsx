import {
  flowMiss,
  modelRun,
  type Point,
  type Run,
  SOURCE,
  valueAt,
} from "@dial-in/model";
import { useEffect, useState } from "react";
import licenceUrl from "../../../../packages/model/measured/LICENSE?url";
import { Notice } from "../ui/states.tsx";
import { useStore } from "../ui/use-store.ts";
import { measuredRuns } from "./measured-runs.ts";
import { type Series, TraceChart } from "./trace-chart.tsx";

/** The machine settings the laboratory used. Known up front, so nothing moves on load. */
const SETTINGS = [1, 2, 3.5, 4, 5, 6, 7, 8, 9, 11, 13];
/** Every run was recorded for this long. */
const END_S = 99;
/** Seconds of shot that pass in one second of replay. */
const REPLAY_SPEED = 8;
const DATA =
  "https://github.com/yaaf-some/dial-in/tree/main/packages/model/measured#readme";

const top = (values: number[], step: number) =>
  Math.max(step, Math.ceil(Math.max(0, ...values) / step) * step);

const series = (
  name: Series["name"],
  points: readonly { timeS: number }[],
  value: (n: number) => number,
): Series => ({
  name,
  values: points.map(({ timeS }, n) => ({ timeS, value: value(n) })),
});

/** The same scales for every run, so that one setting can be compared with another. */
function scales(runs: readonly Run[]) {
  const all = runs.flatMap((run) => run.points);
  return {
    pressure: top(
      all.map((p) => p.pressureBar),
      2,
    ),
    flow: top(
      all.map((p) => p.flowGs),
      0.5,
    ),
    mass: top(
      all.map((p) => p.massG),
      20,
    ),
  };
}

function useReplay(timeS: number, setTimeS: (timeS: number) => void) {
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (from === null) return;
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const passed = (Math.max(0, now - startedAt) / 1000) * REPLAY_SPEED;
      const next = Math.min(END_S, Math.round(from + passed));
      setTimeS(next);
      if (next < END_S) frame = requestAnimationFrame(tick);
      else setFrom(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [from, setTimeS]);
  return {
    playing: from !== null,
    toggle: () => setFrom(from === null ? (timeS < END_S ? timeS : 0) : null),
    stop: () => setFrom(null),
  };
}

interface Shown {
  run: Run | undefined;
  model: readonly Point[];
  timeS: number;
}

function Readouts({ run, model, timeS }: Shown) {
  const read = (value: number | undefined, digits: number) =>
    value === undefined ? "–" : Math.max(0, value).toFixed(digits);
  return (
    <>
      <table className="shot-table">
        <caption>At {timeS} seconds</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">Measured</th>
            <th scope="col">Model</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Flow, g/s</th>
            <td data-testid="flow-measured">
              {read(run && valueAt(run.points, timeS, "flowGs"), 2)}
            </td>
            <td data-testid="flow-model">
              {read(run && valueAt(model, timeS, "flowGs"), 2)}
            </td>
          </tr>
          <tr>
            <th scope="row">In the cup, g</th>
            <td>{read(run && valueAt(run.points, timeS, "massG"), 1)}</td>
            <td>{read(run && valueAt(model, timeS, "massG"), 1)}</td>
          </tr>
          <tr>
            <th scope="row">Pressure at the puck, bar</th>
            <td>{read(run && valueAt(run.points, timeS, "pressureBar"), 1)}</td>
            <td>given</td>
          </tr>
        </tbody>
      </table>
      <p className="shot-miss">
        {run
          ? `Over this whole shot the model's flow is off by ${flowMiss(run, model).toFixed(2)} g/s (root mean square).`
          : "Fetching the measurements."}
      </p>
    </>
  );
}

/** Shots measured in a laboratory, replayed beside what the model says about them. */
export function MeasuredShot() {
  const { data, error } = useStore(measuredRuns);
  const [bar, setBar] = useState(9);
  const [timeS, setTimeS] = useState(30);
  const replay = useReplay(timeS, setTimeS);
  useEffect(() => {
    void measuredRuns.load();
  }, []);

  const run = data?.find((r) => r.referenceBar === bar);
  const points = run?.points ?? [];
  const model = run ? modelRun(run) : [];
  const max = data ? scales(data) : { pressure: 14, flow: 2.5, mass: 180 };
  const scrub = (next: number) => {
    replay.stop();
    setTimeS(next);
  };
  const chart = { endS: END_S, timeS, onScrub: scrub };

  return (
    <section className="spread shot" aria-labelledby="shot-title">
      <header className="spread-head">
        <h2 id="shot-title">Measured shots</h2>
        <p>
          Eleven pucks brewed in a laboratory, and what a model of the puck says about
          each. Not your machine.
        </p>
      </header>
      <div>
        {error && (
          <Notice
            error={error}
            what="the measured shots"
            retry={() => void measuredRuns.load()}
          />
        )}
        <fieldset className="shot-settings">
          <legend>Machine set to, in bar</legend>
          {SETTINGS.map((setting) => (
            <label key={setting}>
              <input
                type="radio"
                name="setting"
                aria-label={`${setting} bar`}
                checked={bar === setting}
                onChange={() => setBar(setting)}
              />
              <span>{setting}</span>
            </label>
          ))}
        </fieldset>
        <p className="shot-key">
          <span className="key-measured">Measured</span>
          <span className="key-model">Model</span>
        </p>
        <TraceChart
          {...chart}
          title="Flow, g/s"
          max={max.flow}
          series={[
            series("measured", points, (n) => points[n]?.flowGs ?? 0),
            series("model", points, (n) => model[n]?.flowGs ?? 0),
          ]}
        />
        <TraceChart
          {...chart}
          title="In the cup, g"
          max={max.mass}
          series={[
            series("measured", points, (n) => points[n]?.massG ?? 0),
            series("model", points, (n) => model[n]?.massG ?? 0),
          ]}
        />
        <TraceChart
          {...chart}
          title="Pressure at the puck, bar"
          max={max.pressure}
          series={[series("pressure", points, (n) => points[n]?.pressureBar ?? 0)]}
        />
        <p className="shot-axis" aria-hidden="true">
          {[0, 1, 2, 3].map((third) => (
            <span key={third}>{(END_S / 3) * third} s</span>
          ))}
        </p>
        <div className="shot-scrub">
          <input
            type="range"
            min={0}
            max={END_S}
            step={1}
            value={timeS}
            aria-label="Time in the shot"
            aria-valuetext={`${timeS} seconds`}
            onChange={(event) => scrub(Number(event.target.value))}
          />
          <button type="button" onClick={replay.toggle} disabled={!run}>
            {replay.playing ? "Pause" : "Play"}
          </button>
        </div>
        <Readouts run={run} model={model} timeS={timeS} />
        <p className="shot-note">
          Compare 6 bar with 13: more pressure put less in the cup. The model misses most
          early in the shots from 3.5 to 6 bar, where the real puck let far more water
          through. Each run lasted 99 seconds, and all used 18.5 g of one coffee at one
          grind.
        </p>
        <p className="shot-note">
          <a href={SOURCE.paper}>Waszkiewicz et al., 2025</a> (CC BY 4.0).{" "}
          <a href={DATA}>Measurements and what was changed</a>, shared under the{" "}
          <a href={licenceUrl}>GPL 3.0</a>.
        </p>
      </div>
    </section>
  );
}
