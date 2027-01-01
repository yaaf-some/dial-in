import type { XRaySpan } from "@dial-in/shared";
import { type BarPart, formatMs, latencyBar } from "../lib/latency-bar.ts";

const place = ({ left, width }: Pick<BarPart, "left" | "width">) => ({
  left: `${left}%`,
  width: `${width}%`,
});

function Row(props: {
  name: string;
  note?: string | undefined;
  ms: number | null;
  missing?: string;
  depth?: 0 | 1 | 2;
}) {
  const { name, note, ms, missing, depth = 0 } = props;
  return (
    <tr>
      <th scope="row" data-depth={depth}>
        <i className="swatch" data-part={name} />
        {name}
      </th>
      <td>{note}</td>
      <td>{formatMs(ms, missing)}</td>
    </tr>
  );
}

/** One request drawn to scale: the Worker as a container, its steps inside, then network. */
export function LatencyView({ span }: { span: XRaySpan }) {
  const { clientTtfbMs, serverSegments } = span.timings;
  const { edge, inside, sql, networkMs, networkWidth } = latencyBar(
    clientTtfbMs,
    serverSegments,
  );
  return (
    <>
      <div className="bar" aria-hidden="true">
        {edge && <i className="bar-edge" style={place(edge)} />}
        {inside.map((part) => (
          <i
            key={part.name}
            className="bar-step"
            data-part={part.name}
            style={place(part)}
          />
        ))}
        {sql && <i className="bar-sql" style={place(sql)} />}
        {networkMs !== null && (
          <i
            className="bar-network"
            style={place({ left: 100 - networkWidth, width: networkWidth })}
          />
        )}
      </div>
      <table className="legend">
        <caption className="sr-only">Where the time went</caption>
        <tbody>
          {edge && (
            <Row name="edge" note={edge.desc} ms={edge.durMs} missing="no figure" />
          )}
          {inside.map(({ name, desc, durMs }) => (
            <Row
              key={name}
              name={name}
              note={desc}
              ms={durMs}
              depth={1}
              missing="no figure"
            />
          ))}
          {sql && (
            <Row
              name="sql"
              note={`${sql.desc ?? ""}, part of d1`}
              ms={sql.durMs}
              depth={2}
            />
          )}
          <Row name="network" note="TTFB minus edge" ms={networkMs} />
          <Row name="ttfb" note="measured by this browser" ms={clientTtfbMs} />
        </tbody>
      </table>
    </>
  );
}
