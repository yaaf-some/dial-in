import type { ServerSegment } from "@dial-in/shared";

/** Splits on a separator, but not inside a quoted string. */
function splitOutsideQuotes(text: string, separator: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === "\\") {
      current += char + (text[++i] ?? "");
      continue;
    }
    if (char === '"') quoted = !quoted;
    if (char === separator && !quoted) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

const unquote = (value: string) =>
  value.startsWith('"') ? value.replace(/^"|"$/g, "").replace(/\\(.)/g, "$1") : value;

export function parseServerTiming(header: string | null): ServerSegment[] {
  if (!header) return [];
  return splitOutsideQuotes(header, ",").flatMap((metric) => {
    const [name, ...params] = splitOutsideQuotes(metric, ";");
    if (!name) return [];
    const segment: ServerSegment = { name, durMs: null };
    for (const param of params) {
      const at = param.indexOf("=");
      if (at < 0) continue;
      const key = param.slice(0, at).trim().toLowerCase();
      const value = unquote(param.slice(at + 1).trim());
      if (key === "dur" && value !== "" && Number.isFinite(Number(value))) {
        segment.durMs = Number(value);
      }
      if (key === "desc") segment.desc = value;
    }
    return [segment];
  });
}
