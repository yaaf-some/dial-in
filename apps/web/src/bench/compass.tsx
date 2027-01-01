import type { EngineVersion, Evaluation, Shot } from "@dial-in/shared";
import { evaluateBrew } from "@dial-in/shared";
import { useEffect, useRef } from "react";
import {
  describeCompass,
  type Point,
  targetZone,
  toDisc,
} from "../lib/compass-geometry.ts";
import { createNeedle } from "../lib/needle.ts";
import { shots } from "../lib/resources.ts";
import { useStore } from "../ui/use-store.ts";
import type { Brew } from "./brew.ts";

const R = 100;
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);
const GRID = [-80, -60, -40, -20, 0, 20, 40, 60, 80];

const toPath = (points: readonly Point[]) =>
  `M${points.map(({ x, y }) => `${(x * R).toFixed(2)} ${(y * R).toFixed(2)}`).join("L")}Z`;

function Face() {
  return (
    <g className="face">
      <circle r={R + 12} className="bezel" />
      <circle r={R} />
      {TICKS.map((angle) => (
        <line
          key={angle}
          transform={`rotate(${angle})`}
          x1={R}
          x2={R + (angle % 45 === 0 ? 12 : angle % 15 === 0 ? 7 : 4)}
        />
      ))}
      {GRID.flatMap((x) =>
        GRID.filter((y) => Math.hypot(x, y) < R - 4).map((y) => (
          <circle key={`${x} ${y}`} className="dot" cx={x} cy={y} r={0.55} />
        )),
      )}
      <line x1={-R} x2={R} className="axis" />
      <line y1={-R} y2={R} className="axis" />
      <text y={-84}>Intense</text>
      <text y={91}>Thin</text>
      <text x={-94} y={-4} textAnchor="start">
        Sour
      </text>
      <text x={-94} y={10} textAnchor="start" className="minor">
        under
      </text>
      <text x={94} y={-4} textAnchor="end">
        Bitter
      </text>
      <text x={94} y={10} textAnchor="end" className="minor">
        over
      </text>
    </g>
  );
}

/** Logged shots made the same way, drawn where their own engine version puts them. */
function PastShots({ list }: { list: readonly Shot[] }) {
  return list.map((shot) => {
    const { x, y } = toDisc(evaluateBrew(shot, shot.engineVersion).compass);
    return (
      <path
        key={shot.id}
        className="past"
        d="M-2 -2L2 2M-2 2L2 -2"
        transform={`translate(${(x * R).toFixed(1)} ${(y * R).toFixed(1)})`}
      />
    );
  });
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Needle({ x, y }: Point) {
  const line = useRef<SVGLineElement>(null);
  const marker = useRef<SVGGElement>(null);
  const needle = useRef<ReturnType<typeof createNeedle>>(null);
  // The needle moves outside React, so a spring frame costs two attribute writes and no
  // render. The effect only hands it the next target.
  useEffect(() => {
    if (needle.current) {
      needle.current.aim({ x, y });
      return;
    }
    needle.current = createNeedle(
      { x, y },
      (point) => {
        const [px, py] = [(point.x * R).toFixed(2), (point.y * R).toFixed(2)];
        line.current?.setAttribute("x2", px);
        line.current?.setAttribute("y2", py);
        marker.current?.setAttribute("transform", `translate(${px} ${py})`);
      },
      reduced,
    );
  }, [x, y]);
  useEffect(() => () => needle.current?.stop(), []);
  return (
    <g className="needle">
      <line ref={line} />
      <circle r={2.6} className="hub" />
      <g ref={marker} data-testid="compass-marker">
        <circle r={6.5} />
      </g>
    </g>
  );
}

export function Compass(props: {
  brew: Brew;
  version: EngineVersion;
  compass: Evaluation["compass"];
}) {
  const { brew, version, compass } = props;
  const { method, roast } = brew;
  const past = useStore(shots).data?.shots.filter((shot) => shot.method === method) ?? [];
  const zone = targetZone({ method, roast }, version);
  const { x, y } = toDisc(compass);
  const reading = describeCompass(compass, zone);
  return (
    <figure className="compass">
      <svg
        viewBox="-113 -113 226 226"
        role="img"
        aria-label={`Extraction compass. ${reading}.`}
      >
        <Face />
        <path className="zone" d={toPath(zone)} />
        <PastShots list={past} />
        <Needle x={x} y={y} />
      </svg>
      <figcaption>
        <b>{reading}</b>
        <span>
          <i className="key-zone" /> target for this brew
        </span>
        <span>
          <i className="key-past">×</i> logged shots
        </span>
      </figcaption>
    </figure>
  );
}
