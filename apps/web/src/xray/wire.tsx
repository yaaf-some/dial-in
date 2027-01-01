import { createContext, type ReactNode, use } from "react";
import { formatMs } from "../lib/latency-bar.ts";
import { telemetryStore } from "../lib/telemetry.ts";
import { useStore } from "../ui/use-store.ts";
import { pulseStore, SECTION_ROUTES, type SectionId } from "./sections.ts";
import { toneOf } from "./tone.ts";

export const XRayContext = createContext(false);

function WireTag({ id }: { id: SectionId }) {
  const route = SECTION_ROUTES[id];
  const span = useStore(telemetryStore).lastByRoute[route];
  const ttfb = span?.timings.clientTtfbMs ?? null;
  return (
    <div className="wire-tag" data-testid={`wire-${id}`}>
      <span>{route}</span>
      {span ? (
        <>
          <span data-tone={toneOf(span)}>{span.cache ?? "cache unavailable"}</span>
          <span>{formatMs(ttfb, "timing unavailable")}</span>
        </>
      ) : (
        <span>not called yet</span>
      )}
    </div>
  );
}

function Pulse({ id }: { id: SectionId }) {
  const pulse = useStore(pulseStore);
  return pulse?.section === id ? <span key={pulse.count} className="wire-pulse" /> : null;
}

/** A part of the page. In X-Ray mode it is outlined and tagged with its last request. */
export function Section(props: {
  id: SectionId;
  className?: string;
  label: string;
  children: ReactNode;
}) {
  const { id, className = "", label, children } = props;
  const xray = use(XRayContext);
  return (
    <section
      id={id}
      aria-label={label}
      className={`wire ${className}`}
      data-wired={xray || undefined}
    >
      {children}
      {xray && (
        <>
          <WireTag id={id} />
          <Pulse id={id} />
        </>
      )}
    </section>
  );
}
