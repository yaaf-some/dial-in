import type { PointerEvent } from "react";

export interface Series {
  name: "measured" | "model" | "pressure";
  /** Pairs of seconds and value. */
  values: readonly { timeS: number; value: number }[];
}

interface Props {
  title: string;
  max: number;
  endS: number;
  timeS: number;
  series: readonly Series[];
  onScrub: (timeS: number) => void;
}

const WIDTH = 600;
const HEIGHT = 100;

function path(values: Series["values"], endS: number, max: number) {
  return values
    .map(({ timeS, value }, n) => {
      const x = (timeS / endS) * WIDTH;
      const y = HEIGHT - Math.min(1, Math.max(0, value / max)) * HEIGHT;
      return `${n ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("");
}

/** One quantity against time. The slider below does the same job from a keyboard. */
export function TraceChart({ title, max, endS, timeS, series, onScrub }: Props) {
  const scrub = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    onScrub(Math.round(share * endS));
  };
  const at = (timeS / endS) * WIDTH;
  return (
    <div className="trace-chart">
      <p className="trace-title">
        <span>{title}</span>
        <span>top of chart {max}</span>
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        onPointerDown={scrub}
        onPointerMove={scrub}
      >
        <path className="trace-grid" d={`M0 0H${WIDTH}M0 50H${WIDTH}M0 100H${WIDTH}`} />
        {series.map(({ name, values }) => (
          <path key={name} className={`trace-${name}`} d={path(values, endS, max)} />
        ))}
        <line className="trace-cursor" x1={at} x2={at} y1={0} y2={HEIGHT} />
      </svg>
    </div>
  );
}
