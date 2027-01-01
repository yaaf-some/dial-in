import type { XRaySpan } from "@dial-in/shared";
import { createStore } from "../lib/store.ts";
import { routeOf } from "../lib/telemetry.ts";

/** Each part of the page and the request that feeds it. */
export const SECTION_ROUTES = {
  bench: "POST /api/evaluate",
  taste: "POST /api/shots",
  recipes: "GET /api/recipes",
  ledger: "GET /api/shots",
} as const;
export type SectionId = keyof typeof SECTION_ROUTES;

/** Settings are read once, and what they decide is whether a shot can be logged. */
const EXTRA_ROUTES: Record<string, SectionId> = { "GET /api/config": "taste" };

export function sectionFor(span: XRaySpan): SectionId | null {
  const route = routeOf(span);
  const ids = Object.keys(SECTION_ROUTES) as SectionId[];
  return ids.find((id) => SECTION_ROUTES[id] === route) ?? EXTRA_ROUTES[route] ?? null;
}

export const pulseStore = createStore<{ section: SectionId; count: number } | null>(null);

/** Shows which part of the page made a request, and brings it into view. */
export function pulse(section: SectionId) {
  pulseStore.set((now) => ({ section, count: (now?.count ?? 0) + 1 }));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .getElementById(section)
    ?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
}
