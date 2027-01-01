import {
  ENGINE_FOR_RING,
  type Evaluation,
  evaluateBrew,
  type Range,
} from "@dial-in/shared";
import { formatRatio } from "../lib/words.ts";
import { TastePicker } from "../log/taste-picker.tsx";
import { useStore } from "../ui/use-store.ts";
import { chosenRingStore } from "../xray/ops.ts";
import { Section } from "../xray/wire.tsx";
import { type Brew, benchStore, type Field } from "./brew.ts";
import { Compass } from "./compass.tsx";
import { DialRow } from "./dial-row.tsx";
import { verdictStore } from "./evaluator.ts";
import { MethodPicker, RoastPicker } from "./pickers.tsx";
import { CanaryDelta, VerdictPanel } from "./verdict.tsx";

function Dials({ brew, targets }: { brew: Brew; targets: Evaluation["targets"] }) {
  const { evaluation, answeredFor } = useStore(verdictStore);
  const aim = answeredFor?.brew === brew ? (evaluation?.advice.aim ?? null) : null;
  const { doseG, ratio, timeS, tempC } = targets;
  const yieldG: Range = [brew.doseG * ratio[0], brew.doseG * ratio[1]];
  const rows: { field: Field; label: string; unit: string; target: Range }[] = [
    { field: "doseG", label: "Dose", unit: "g", target: doseG },
    {
      field: "yieldG",
      label: brew.method === "aeropress" ? "Water" : "Yield",
      unit: "g",
      target: yieldG,
    },
    { field: "timeS", label: "Time", unit: "s", target: timeS },
    { field: "tempC", label: "Temperature", unit: "°C", target: tempC },
  ];
  return (
    <div className="dials">
      {rows.map((row) => (
        <DialRow
          key={row.field}
          {...row}
          value={brew[row.field]}
          brewMethod={brew.method}
          aim={aim?.field === row.field ? aim.value : null}
        />
      ))}
    </div>
  );
}

function Readouts({ brew }: { brew: Brew }) {
  const { method, doseG, yieldG, timeS } = brew;
  return (
    <dl className="readouts">
      <div>
        <dt>Ratio</dt>
        <dd data-testid="ratio">{formatRatio(yieldG / doseG, method)}</dd>
      </div>
      {method === "aeropress" ? (
        <div>
          <dt>Strength</dt>
          <dd>
            {((doseG / yieldG) * 1000).toFixed(0)}
            <small>g per litre</small>
          </dd>
        </div>
      ) : (
        <div>
          <dt>Flow</dt>
          <dd>
            {(yieldG / timeS).toFixed(2)}
            <small>g/s</small>
          </dd>
        </div>
      )}
    </dl>
  );
}

export function Bench() {
  const { brew } = useStore(benchStore);
  const chosenRing = useStore(chosenRingStore);
  const answered = useStore(verdictStore).evaluation?.engineVersion;
  const version = chosenRing ? ENGINE_FOR_RING[chosenRing] : (answered ?? "v1-stable");
  // The same engine the server runs, so the needle can follow a hand without a network.
  const local = evaluateBrew(brew, version);
  return (
    <div className="bench">
      <MethodPicker value={brew.method} />
      <RoastPicker value={brew.roast} />
      <Section id="bench" label="Brew bench" className="bench-core">
        <Compass brew={brew} version={version} compass={local.compass} />
        <Readouts brew={brew} />
        <Dials brew={brew} targets={local.targets} />
        <VerdictPanel />
        <CanaryDelta />
      </Section>
      <TastePicker />
    </div>
  );
}
