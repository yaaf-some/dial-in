import type { XRaySpan } from "@dial-in/shared";
import { useState } from "react";
import { formatMs } from "../lib/latency-bar.ts";
import { telemetryStore } from "../lib/telemetry.ts";
import { useStore } from "../ui/use-store.ts";
import { LatencyView } from "./latency-view.tsx";
import { pulse, sectionFor } from "./sections.ts";
import { toneOf } from "./tone.ts";

const clock = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium" });

function RawHeaders({ span }: { span: XRaySpan }) {
  return (
    <dl className="raw">
      {Object.entries(span.rawHeaders).map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Trace(props: { span: XRaySpan; open: boolean; onToggle: () => void }) {
  const { span, open, onToggle } = props;
  const section = sectionFor(span);
  return (
    <li
      data-open={open || undefined}
      data-testid="trace"
      data-route={`${span.method} ${span.path}`}
    >
      <button
        type="button"
        className="trace"
        aria-expanded={open}
        onClick={() => {
          onToggle();
          if (section && !open) pulse(section);
        }}
      >
        <span className="trace-path">
          <b>{span.method}</b> {span.path}
        </span>
        <span data-tone={span.status >= 400 ? "bad" : "quiet"}>{span.status}</span>
        <span data-tone={toneOf(span)} data-testid="trace-cache">
          {span.cache ?? "n/a"}
        </span>
        <span className="trace-ms">
          {formatMs(span.timings.clientTtfbMs, "no timing")}
        </span>
      </button>
      {open && (
        <div className="trace-detail">
          <LatencyView span={span} />
          <RawHeaders span={span} />
          <p className="hud-note">Sent at {clock.format(span.timestamp)}.</p>
        </div>
      )}
    </li>
  );
}

export function TraceList() {
  const { spans } = useStore(telemetryStore);
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <section aria-label="Last ten requests" className="hud-block">
      <h3>
        Last {spans.length === 1 ? "request" : `${spans.length} requests`}
        <small>status, cache, time to first byte</small>
      </h3>
      {spans.length === 0 && <p className="hud-note">Waiting for the first response.</p>}
      <ol className="traces">
        {spans.map((span) => (
          <Trace
            key={span.id}
            span={span}
            open={span.id === openId}
            onToggle={() => setOpenId(span.id === openId ? null : span.id)}
          />
        ))}
      </ol>
      <p className="hud-note">
        Edge is the whole Worker and contains its steps. Lengths are to scale, positions
        are not measured. Cloudflare stops a Worker's clock while code runs, so pure
        computing can read 0 ms.
      </p>
    </section>
  );
}
