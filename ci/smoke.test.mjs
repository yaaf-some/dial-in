import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { isChallenged, parseServerTiming, smoke } from "./smoke.mjs";

const SHA = "abc1234";

/** A healthy Dial-In, except for whatever `broken` overrides. */
async function run(t, broken = {}, options = {}) {
  const requests = [];
  let reads = 0;
  const server = createServer((request, response) => {
    request.resume();
    const key = `${request.method} ${request.url}`;
    requests.push(key);
    if (key === "GET /api/shots") reads++;
    const canary = request.headers.cookie === "dialin_ring=canary";
    const replies = {
      "GET /": {
        type: "text/html; charset=utf-8",
        body: "<!doctype html><title>x</title>",
      },
      "GET /api/health": { body: { ok: true } },
      "GET /api/recipes": { body: { recipes: [] } },
      "GET /api/shots": { body: { shots: [] }, cache: reads > 1 ? "HIT" : "MISS" },
      "POST /api/shots": {
        status: 400,
        body: { error: { code: "unknown_recipe" } },
      },
      "POST /api/evaluate": {
        body: { evaluation: { engineVersion: canary ? "v2-canary" : "v1-stable" } },
      },
    };
    const reply = { ...replies[key], ...broken[key] };
    const headers = {
      "Content-Type": reply.type ?? "application/json",
      "X-Frame-Options": reply.frame ?? "DENY",
      "X-Dialin-Commit": reply.commit ?? SHA,
      "X-Dialin-Cache": reply.cache ?? "BYPASS",
    };
    if (reply.timing !== null) {
      headers["Server-Timing"] =
        reply.timing ?? 'edge;dur=1.2;desc="Worker, total", d1;dur=3';
    }
    response.writeHead(reply.status ?? 200, headers);
    response.end(
      typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const lines = [];
  const passed = await smoke(`http://127.0.0.1:${server.address().port}`, SHA, {
    deadlineMs: 0,
    intervalMs: 5,
    log: (line) => lines.push(line),
    ...options,
  });
  return { passed, lines, requests, failed: lines.filter((l) => l.startsWith("FAIL")) };
}

test("a healthy site passes every check and nothing is written", async (t) => {
  const { passed, lines, requests } = await run(t);
  assert.equal(passed, true, lines.join("\n"));
  assert.equal(lines.length, 8);
  assert.match(lines.join("\n"), /MISS > HIT/);
  assert.match(lines.join("\n"), /stable=v1-stable, canary=v2-canary/);
  const posts = new Set(requests.filter((r) => !r.startsWith("GET")));
  assert.deepEqual([...posts].sort(), ["POST /api/evaluate", "POST /api/shots"]);
});

test("paused writes do not fail a deploy, and the log says what was not reached", async (t) => {
  const paused = { status: 503, body: { error: { code: "writes_disabled" } } };
  const { passed, lines } = await run(t, { "POST /api/shots": paused });
  assert.equal(passed, true, lines.join("\n"));
  assert.match(lines.join("\n"), /database was not reached/);
});

const failures = {
  "another commit": [{ "GET /api/health": { commit: "0000000" } }, /Commit=0000000/],
  "an unhealthy database": [
    { "GET /api/health": { status: 503, body: { ok: false } } },
    /HTTP 503, ok=false/,
  ],
  "a page that is not 200": [{ "GET /": { status: 500 } }, /GET \/ .*HTTP 500/],
  "a page that is not HTML": [{ "GET /": { type: "text/plain" } }, /text\/plain/],
  "a page that can be framed": [
    { "GET /": { frame: "ALLOWALL" } },
    /X-Frame-Options: ALLOWALL/,
  ],
  "a write path that breaks": [
    { "POST /api/shots": { status: 500, body: { error: { code: "internal" } } } },
    /HTTP 500/,
  ],
  "a write that is accepted": [
    { "POST /api/shots": { status: 201, body: { shot: {} } } },
    /HTTP 201/,
  ],
  "no Server-Timing": [{ "GET /api/health": { timing: null } }, /no Server-Timing/],
  "a broken Server-Timing": [
    { "GET /api/health": { timing: "edge;dur=fast" } },
    /cannot parse "edge;dur=fast"/,
  ],
  "a cache that never hits": [{ "GET /api/shots": { cache: "MISS" } }, /MISS > MISS/],
  "a failing read": [
    { "GET /api/recipes": { status: 500 } },
    /\/api\/recipes read 1: HTTP 500/,
  ],
  "rings that run one engine": [
    { "POST /api/evaluate": { body: { evaluation: { engineVersion: "v1-stable" } } } },
    /canary=v1-stable/,
  ],
  "a failing evaluate": [
    { "POST /api/evaluate": { status: 429, body: "slow down" } },
    /stable: HTTP 429 slow down/,
  ],
};
for (const [name, [broken, observed]] of Object.entries(failures)) {
  test(`${name} fails exactly one check, with the observed value`, async (t) => {
    const { passed, failed, lines } = await run(t, broken);
    assert.equal(passed, false);
    assert.equal(failed.length, 1, lines.join("\n"));
    assert.match(failed[0], observed);
  });
}

test("a failing leaderboard fails the cache check and the read check", async (t) => {
  const broken = { "GET /api/shots": { status: 500, cache: "HIT" } };
  const { passed, failed, lines } = await run(t, broken);
  assert.equal(passed, false);
  assert.equal(failed.length, 2, lines.join("\n"));
  assert.match(failed[0], /HTTP 500 > HTTP 500/);
  assert.match(failed[1], /\/api\/shots read 1: HTTP 500/);
});

test("reads that fail every other time do not pass", async (t) => {
  let asked = 0;
  const flaky = {
    get status() {
      return ++asked % 2 ? 200 : 500;
    },
  };
  const options = { cache: false, deadlineMs: 200 };
  const { passed, failed } = await run(t, { "GET /api/recipes": flaky }, options);
  assert.equal(passed, false);
  assert.match(failed[0], /read \d: HTTP 500/);
});

test("a slow rollout is retried until the deadline", async (t) => {
  let asked = 0;
  const health = {
    get commit() {
      return ++asked < 3 ? "0000000" : SHA;
    },
  };
  const broken = { "GET /api/health": health };
  const { passed, lines } = await run(t, broken, { deadlineMs: 5_000 });
  assert.equal(passed, true, lines.join("\n"));
  assert.match(lines[0], /attempt 3/);
});

test("--no-cache leaves only the cache check out", async (t) => {
  const broken = { "GET /api/shots": { cache: "MISS" } };
  const { passed, lines } = await run(t, broken, { cache: false });
  assert.equal(passed, true);
  assert.equal(lines.length, 7);
});

test("Server-Timing: commas inside quotes do not split an entry", () => {
  const header = 'edge;dur=1.1;desc="a, b", cache;desc="EDGE MISS";dur=2';
  assert.deepEqual(parseServerTiming(header), ["edge=1.1ms", "cache=2ms"]);
  for (const bad of ["", "edge", "edge;dur=1,,", "edge;dur=1 x"]) {
    assert.throws(() => parseServerTiming(bad), undefined, bad);
  }
});

test("only a Cloudflare challenge counts as one, not any 403 and not silence", async () => {
  const replies = [{ "cf-mitigated": "challenge" }, {}];
  const server = createServer((_, response) =>
    response.writeHead(403, replies.shift()).end(),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const once = { deadlineMs: 0 };
  assert.equal(await isChallenged(url, once), true);
  assert.equal(await isChallenged(url, once), false);
  await new Promise((resolve) => server.close(resolve));
  assert.equal(await isChallenged(url, once), false);
});
