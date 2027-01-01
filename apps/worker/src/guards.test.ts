import { env, exports } from "cloudflare:workers";
import { logShotResponseSchema, MAX_BODY_BYTES } from "@dial-in/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { networkKey } from "./guards.ts";
import {
  countShots,
  expectError,
  freshStorage,
  GOOD_BREW,
  get,
  ORIGIN,
  post,
  setFlag,
} from "./helpers.ts";

beforeEach(freshStorage);

const ENDPOINTS = ["/api/evaluate", "/api/shots"];

/** The limiter's windows follow the wall clock, so do not start a count near the end. */
async function insideOneWindow() {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 15_000) await new Promise((resolve) => setTimeout(resolve, left + 50));
}

describe("body", () => {
  /** A body with no Content-Length. Counts the chunks that the Worker asked for. */
  const chunked = (path: string, chunks: string[]) => {
    const sent = { chunks: 0 };
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          const chunk = chunks[sent.chunks];
          if (chunk === undefined) return controller.close();
          sent.chunks++;
          controller.enqueue(new TextEncoder().encode(chunk));
        },
      },
      { highWaterMark: 0 },
    );
    const request = new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    expect(request.headers.has("Content-Length")).toBe(false);
    return { request, sent };
  };
  const padded = (bytes: number) => {
    const json = JSON.stringify(GOOD_BREW);
    return json + " ".repeat(bytes - json.length);
  };

  it.each(ENDPOINTS)(
    "%s stops a chunked body without a length at the cap",
    async (path) => {
      const chunks = [padded(1024), ...new Array<string>(500).fill(" ".repeat(1024))];
      const { request, sent } = chunked(path, chunks);
      await expectError(await exports.default.fetch(request), 413, "body_too_large");
      expect(sent.chunks).toBeLessThan(50);
      expect(await countShots()).toBe(8);
    },
  );

  it("takes exactly 2048 bytes and refuses 2049", async () => {
    const atCap = chunked("/api/evaluate", [
      padded(1000),
      " ".repeat(MAX_BODY_BYTES - 1000),
    ]);
    expect((await exports.default.fetch(atCap.request)).status).toBe(200);
    expect((await post("/api/evaluate", padded(MAX_BODY_BYTES))).status).toBe(200);
    await expectError(
      await post("/api/evaluate", padded(MAX_BODY_BYTES + 1)),
      413,
      "body_too_large",
    );
  });

  it.each(ENDPOINTS)("%s wants JSON from its own origin", async (path) => {
    const send = (headers: Record<string, string>) => post(path, GOOD_BREW, { headers });
    await expectError(
      await send({ "Content-Type": "text/plain" }),
      415,
      "unsupported_media_type",
    );
    await expectError(await send({ Origin: "https://evil.test" }), 403, "cross_origin");
    await expectError(await send({ Origin: "null" }), 403, "cross_origin");
    const ok = await send({
      Origin: ORIGIN,
      "Content-Type": "application/json; charset=utf-8",
    });
    expect(ok.ok).toBe(true);
  });

  it.each([
    ["broken JSON", "{", "invalid_json"],
    ["an empty body", "", "invalid_json"],
    ["a number out of range", { ...GOOD_BREW, tempC: 500 }, "invalid_input"],
    ["an unknown key", { ...GOOD_BREW, score: 100 }, "invalid_input"],
    ["a missing taste", { ...GOOD_BREW, perceivedTaste: undefined }, "invalid_input"],
    ["an unknown recipe", { ...GOOD_BREW, recipeId: "no-such-recipe" }, "unknown_recipe"],
    [
      "SQL in recipeId",
      { ...GOOD_BREW, recipeId: "x'); DROP TABLE shots;--" },
      "invalid_input",
    ],
  ])("refuses %s with 400 and stores nothing", async (_name, body, code) => {
    await expectError(await post("/api/shots", body), 400, code);
    expect(await countShots()).toBe(8);
  });
});

describe("writes", () => {
  it("stores the server's own score and links the recipe", async () => {
    const res = await post(
      "/api/shots",
      { ...GOOD_BREW, recipeId: "night-shift-51" },
      { ring: "canary" },
    );
    const { shot, evaluation } = logShotResponseSchema.parse(await res.json());
    expect(shot).toMatchObject({
      recipeId: "night-shift-51",
      score: evaluation.score,
      engineVersion: "v2-canary",
      adviceSummary: evaluation.advice.summary,
      isSeeded: false,
    });
    expect(shot.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("an unreadable writes_enabled stops shots too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = vi.spyOn(env.DIALIN_CONFIG, "get").mockRejectedValue(new Error("down"));
    await expectError(await post("/api/shots", GOOD_BREW), 503, "writes_disabled");
    down.mockRestore();
    expect((await post("/api/shots", GOOD_BREW)).status).toBe(201);
  });

  it("writes_enabled=false stops shots but not evaluations", async () => {
    await setFlag("writes_enabled", "false");
    await expectError(await post("/api/shots", GOOD_BREW), 503, "writes_disabled");
    expect(await countShots()).toBe(8);
    expect((await post("/api/evaluate", GOOD_BREW)).status).toBe(200);
  });
});

describe("rate limits", () => {
  const post429 = async (path: string, options: Parameters<typeof post>[2]) => {
    const res = await post(path, GOOD_BREW, options);
    expect(res.headers.get("Retry-After")).toBe("60");
    await expectError(res, 429, "rate_limited");
  };

  it("a shot costs 5 of a session's 60 and an evaluation costs 1", {
    timeout: 40_000,
  }, async () => {
    await insideOneWindow();
    const session = crypto.randomUUID();
    for (let i = 0; i < 11; i++) {
      expect((await post("/api/shots", GOOD_BREW, { session })).status).toBe(201);
    }
    for (let i = 0; i < 5; i++) {
      expect((await post("/api/evaluate", GOOD_BREW, { session })).status).toBe(200);
    }
    await post429("/api/evaluate", { session });
    await post429("/api/shots", { session });
    // Someone else on the same network is not affected.
    const other = { session: crypto.randomUUID() };
    expect((await post("/api/evaluate", GOOD_BREW, other)).status).toBe(200);
  });

  it("a cache bypass counts against the limit and a normal read does not", {
    timeout: 40_000,
  }, async () => {
    await insideOneWindow();
    const session = crypto.randomUUID();
    const bypass = { session, headers: { "X-Dialin-Cache-Bypass": "1" } };
    for (let i = 0; i < 60; i++) {
      expect((await get("/api/shots", bypass)).status).toBe(200);
    }
    await expectError(await get("/api/shots", bypass), 429, "rate_limited");
    expect((await get("/api/shots", { session })).status).toBe(200);
  });

  it("every read counts on workers.dev, which has no cache", {
    timeout: 40_000,
  }, async () => {
    await insideOneWindow();
    const headers = { Cookie: `dialin_session=${crypto.randomUUID()}` };
    const read = () =>
      exports.default.fetch("https://dial-in.someone.workers.dev/api/shots", { headers });
    for (let i = 0; i < 60; i++) expect((await read()).status).toBe(200);
    await expectError(await read(), 429, "rate_limited");
  });

  it("dropping the cookie runs into the network limit of 300", {
    timeout: 40_000,
  }, async () => {
    await insideOneWindow();
    const from = (ip: string) => ({ headers: { "CF-Connecting-IP": ip } });
    for (let i = 0; i < 60; i++) {
      const res = await post("/api/shots", GOOD_BREW, from("203.0.113.7"));
      expect(res.status).toBe(201);
    }
    await post429("/api/shots", from("203.0.113.7"));
    expect((await post("/api/shots", GOOD_BREW, from("203.0.113.8"))).status).toBe(201);
  });

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"],
    ["2001:db8:1:2:bbbb:cccc:dddd:eeee", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
  ])("counts %s as %s", (ip, key) => {
    expect(networkKey(ip)).toBe(key);
  });
});
