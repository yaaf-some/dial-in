import { RING_COOKIE, type Ring } from "@dial-in/shared";
import { evaluateNow } from "../bench/evaluator.ts";
import { bypassStore } from "../lib/api.ts";
import { recipes, shots } from "../lib/resources.ts";
import { createStore } from "../lib/store.ts";

/** Null until the visitor picks one. Until then the server decides the ring. */
export const chosenRingStore = createStore<Ring | null>(null);

const YEAR_S = 31_536_000;

export function switchRing(ring: Ring) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  // Plain document.cookie: the Cookie Store API is still missing in some browsers.
  // biome-ignore lint/suspicious/noDocumentCookie: see above
  document.cookie = `${RING_COOKIE}=${ring}; Path=/; Max-Age=${YEAR_S}; SameSite=Lax${secure}`;
  chosenRingStore.set(ring);
  void evaluateNow();
}

export function setBypass(on: boolean) {
  bypassStore.set(on);
  void recipes.load();
  void shots.load();
}
