import type { Range } from "@dial-in/shared";
import type { CSSProperties } from "react";
import { type Field, setField, sliderRange } from "./brew.ts";

const TICKS = Array.from({ length: 41 }, (_, i) => i * 2.5);

function Ruler({ from, to, aim }: { from: number; to: number; aim: number | null }) {
  return (
    <svg className="ruler" aria-hidden="true">
      {TICKS.map((at, i) => (
        <line
          key={at}
          x1={`${at}%`}
          x2={`${at}%`}
          y1={i % 10 === 0 ? 12 : i % 5 === 0 ? 17 : 20}
          y2={26}
        />
      ))}
      <rect
        className="window"
        x={`${from}%`}
        width={`${Math.max(0, to - from)}%`}
        y={26}
        height={5}
      />
      {aim !== null && (
        <svg x={`${aim}%`} overflow="visible" aria-hidden="true">
          <path className="aim" d="M0 33L-5 42H5Z" />
        </svg>
      )}
    </svg>
  );
}

export interface DialRowProps {
  label: string;
  unit: string;
  field: Field;
  value: number;
  brewMethod: Parameters<typeof sliderRange>[0];
  target: Range;
  /** Where the server's advice says to go, when that is a number on this dial. */
  aim: number | null;
}

/** One number of the brew: a readout with single steps, and a ruler to slide along. */
export function DialRow(props: DialRowProps) {
  const { label, unit, field, value, brewMethod, target, aim } = props;
  const { min, max, step } = sliderRange(brewMethod, field, value);
  const percent = (n: number) =>
    Math.min(100, Math.max(0, ((n - min) / (max - min)) * 100));
  const decimals = field === "doseG" ? 1 : 0;
  const id = `dial-${field}`;
  const text = `${value.toFixed(decimals)} ${unit}`;
  return (
    <div className="dial" style={{ "--at": percent(value) / 100 } as CSSProperties}>
      <label htmlFor={id}>{label}</label>
      <div className="dial-value">
        <button
          type="button"
          aria-label={`Less ${label.toLowerCase()}`}
          onClick={() => setField(field, value - step)}
        >
          −
        </button>
        <output htmlFor={id} aria-live="off">
          {value.toFixed(decimals)}
          <small>{unit}</small>
        </output>
        <button
          type="button"
          aria-label={`More ${label.toLowerCase()}`}
          onClick={() => setField(field, value + step)}
        >
          +
        </button>
      </div>
      <div className="dial-track">
        <Ruler
          from={percent(target[0])}
          to={percent(target[1])}
          aim={aim === null ? null : percent(aim)}
        />
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={text}
          onChange={(event) => setField(field, event.target.valueAsNumber)}
        />
      </div>
    </div>
  );
}
