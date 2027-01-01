import { type Ring, ringSchema, SESSION_COOKIE } from "@dial-in/shared";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { canaryDefaultPct } from "./flags.ts";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function readSession(c: Context): { id: string; isNew: boolean } {
  const cookie = getCookie(c, SESSION_COOKIE);
  return cookie && UUID_V4.test(cookie)
    ? { id: cookie, isNew: false }
    : { id: crypto.randomUUID(), isNew: true };
}

export function writeSession(c: Context, id: string) {
  setCookie(c, SESSION_COOKIE, id, {
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
  });
}

/** FNV-1a. Spreads sessions evenly over 0 to 99; nothing here needs to be secret. */
function bucket(sessionId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < sessionId.length; i++) {
    hash = Math.imul(hash ^ sessionId.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0) % 100;
}

/** Raising the percentage only ever adds sessions to canary, it never moves one back. */
export const assignRing = (sessionId: string, canaryPct: number): Ring =>
  bucket(sessionId) < canaryPct ? "canary" : "stable";

/** The ring the visitor picked, or else the one their session falls into. */
export async function resolveRing(
  kv: KVNamespace,
  cookie: string | undefined,
  sessionId: string,
): Promise<Ring> {
  const chosen = ringSchema.safeParse(cookie);
  return chosen.success ? chosen.data : assignRing(sessionId, await canaryDefaultPct(kv));
}
