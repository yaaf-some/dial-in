import type { XRaySpan } from "@dial-in/shared";

export type Tone = "good" | "warn" | "bad" | "quiet";

/** Colour always repeats a word that is on screen, it never stands alone. */
export function toneOf({ status, cache }: Pick<XRaySpan, "status" | "cache">): Tone {
  if (status >= 400) return "bad";
  if (cache === "HIT") return "good";
  if (cache === "MISS" || cache === "PURGED") return "warn";
  return "quiet";
}
