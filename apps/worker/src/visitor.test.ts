import { env } from "cloudflare:workers";
import {
  configResponseSchema,
  type EngineVersion,
  evaluateBrew,
  evaluateResponseSchema,
  TELEMETRY_HEADERS,
} from "@dial-in/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { freshStorage, GOOD_BREW, get, post, setFlag } from "./helpers.ts";
import { assignRing } from "./visitor.ts";

beforeEach(freshStorage);

const ringOf = (res: Response) => res.headers.get(TELEMETRY_HEADERS.ring);

async function expectEngine(res: Response, version: EngineVersion) {
  const { evaluation } = evaluateResponseSchema.parse(await res.json());
  expect(evaluation).toEqual(evaluateBrew(GOOD_BREW, version));
}

it("the ring cookie picks the engine, whatever the percentage says", async () => {
  await setFlag("canary_default_pct", "100");
  const stable = await post("/api/evaluate", GOOD_BREW, { ring: "stable" });
  expect(ringOf(stable)).toBe("stable");
  await expectEngine(stable, "v1-stable");

  await setFlag("canary_default_pct", "0");
  const canary = await post("/api/evaluate", GOOD_BREW, { ring: "canary" });
  expect(ringOf(canary)).toBe("canary");
  await expectEngine(canary, "v2-canary");

  // The two rings have to be visibly different or the switch demonstrates nothing.
  expect(evaluateBrew(GOOD_BREW, "v2-canary").score).not.toBe(
    evaluateBrew(GOOD_BREW, "v1-stable").score,
  );
});

it.each([
  ["0", "v1-stable"],
  ["100", "v2-canary"],
  ["lots", "v1-stable"],
  ["101", "v1-stable"],
] as const)("without a cookie, canary_default_pct=%s means %s", async (pct, version) => {
  await setFlag("canary_default_pct", pct);
  await expectEngine(await post("/api/evaluate", GOOD_BREW), version);
  const nonsense = { headers: { Cookie: "dialin_ring=purple" } };
  await expectEngine(await post("/api/evaluate", GOOD_BREW, nonsense), version);
});

it("keeps a session in its ring and only ever moves it towards canary", () => {
  // Fixed ids, so the share below is the same number on every run.
  const ids = Array.from(
    { length: 2000 },
    (_, i) => `${(i * 2654435761).toString(16).padStart(12, "0")}-4000-8000-${i}`,
  );
  const at = (pct: number) =>
    new Set(ids.filter((id) => assignRing(id, pct) === "canary"));
  expect(at(0).size).toBe(0);
  expect(at(100).size).toBe(ids.length);
  expect(at(25)).toEqual(at(25));
  const half = at(50);
  expect([...at(25)].filter((id) => !half.has(id))).toEqual([]);
  expect(at(25).size / ids.length).toBeGreaterThan(0.2);
  expect(at(25).size / ids.length).toBeLessThan(0.3);
});

it("sets a locked down session cookie once and replaces a malformed one", async () => {
  const session = crypto.randomUUID();
  expect((await get("/api/health", { session })).headers.get("Set-Cookie")).toBeNull();
  for (const options of [{}, { session: "not-a-uuid" }]) {
    expect((await get("/api/health", options)).headers.get("Set-Cookie")).toMatch(
      /^dialin_session=[0-9a-f-]{36}; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
  }
});

it("reports the flags, and the defaults when they are missing or malformed", async () => {
  const read = async () =>
    configResponseSchema.parse(await (await get("/api/config")).json());
  const defaults = { writesEnabled: true, bannerNotice: null, canaryDefaultPct: 0 };
  expect(await read()).toEqual(defaults);

  const set = (writes: string, banner: string, pct: string) =>
    Promise.all([
      setFlag("writes_enabled", writes),
      setFlag("banner_notice", banner),
      setFlag("canary_default_pct", pct),
    ]);
  await set("maybe", "  ", "-5");
  expect(await read()).toEqual(defaults);
  await set("false", "Back at noon", "25");
  expect(await read()).toEqual({
    writesEnabled: false,
    bannerNotice: "Back at noon",
    canaryDefaultPct: 25,
  });
});

it("asks KV for a flag once, not once per request", async () => {
  const kv = vi.spyOn(env.DIALIN_CONFIG, "get");
  for (let i = 0; i < 5; i++) await get("/api/shots");
  expect(kv).toHaveBeenCalledTimes(1);
  kv.mockRestore();
});
