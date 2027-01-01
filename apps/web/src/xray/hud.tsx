import { bypassStore } from "../lib/api.ts";
import { telemetryStore } from "../lib/telemetry.ts";
import { useStore } from "../ui/use-store.ts";
import { chosenRingStore, setBypass, switchRing } from "./ops.ts";
import { TraceList } from "./trace-list.tsx";

function Strip() {
  const [latest] = useStore(telemetryStore).spans;
  const cells = [
    ["Commit", latest?.commitSha],
    ["PoP", latest?.pop],
    ["Ring", latest?.ring],
    ["Isolate", latest?.isolate],
  ] as const;
  return (
    <dl className="hud-strip" aria-label="Latest response">
      {cells.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd data-tone={value ? (value === "canary" ? "warn" : "good") : "quiet"}>
            {value ?? "unavailable"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Switch<T extends string>(props: {
  legend: string;
  value: T | null;
  options: readonly { value: T; label: string; tone: "good" | "warn" }[];
  onChange: (value: T) => void;
}) {
  const { legend, value, options, onChange } = props;
  return (
    <fieldset className="hud-switch">
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} data-tone={option.tone}>
          <input
            type="radio"
            name={legend}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Controls() {
  const [latest] = useStore(telemetryStore).spans;
  const ring = useStore(chosenRingStore) ?? latest?.ring ?? null;
  const bypass = useStore(bypassStore);
  return (
    <div className="hud-controls">
      <Switch
        legend="Deployment ring"
        value={ring}
        options={[
          { value: "stable", label: "STABLE v1", tone: "good" },
          { value: "canary", label: "CANARY v2", tone: "warn" },
        ]}
        onChange={switchRing}
      />
      <Switch
        legend="Reads"
        value={bypass ? "bypass" : "cache"}
        options={[
          { value: "cache", label: "EDGE CACHE ON", tone: "good" },
          { value: "bypass", label: "BYPASS TO D1", tone: "warn" },
        ]}
        onChange={(value) => setBypass(value === "bypass")}
      />
    </div>
  );
}

export function Hud({ onClose }: { onClose: () => void }) {
  return (
    <aside className="hud" aria-label="X-Ray">
      <header>
        <h2>X-Ray</h2>
        <p>Real headers, real timings</p>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </header>
      <Strip />
      <Controls />
      <TraceList />
    </aside>
  );
}
