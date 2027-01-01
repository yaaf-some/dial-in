// Checks a live deployment from outside: node ci/smoke.mjs <url> <7-char sha> [--no-cache|--public]
//   --no-cache  for a *.workers.dev address, where Cloudflare has no Cache API
//   --public    for the public hostname, which may answer a CI machine with a bot challenge
// Each check is retried until one shared deadline (SMOKE_DEADLINE_S, default 120), since a
// new version takes time to reach every location. Nothing is written: POST /api/evaluate
// only computes, and POST /api/shots names a recipe that does not exist, so its INSERT runs
// and adds no row.
import { pathToFileURL } from "node:url";

const BREW = {
  method: "espresso_58",
  roast: "light",
  doseG: 18,
  yieldG: 36,
  timeS: 27,
  tempC: 93,
};

/** Reads a Server-Timing header. Throws if any entry is malformed. */
export function parseServerTiming(header) {
  const entry =
    /\s*([\w!#$%&'*+.^`|~-]+)((?:\s*;\s*\w+=(?:"[^"]*"|[^",;\s]+))*)\s*(?:,|$)/y;
  const metrics = [];
  while (entry.lastIndex < header.length) {
    const at = entry.lastIndex;
    const match = entry.exec(header);
    const duration = Number(match?.[2].match(/;\s*dur=([^;\s]+)/)?.[1]);
    if (!match || !Number.isFinite(duration)) {
      throw new Error(`cannot parse "${header.slice(at)}"`);
    }
    metrics.push(`${match[1]}=${duration}ms`);
  }
  if (metrics.length === 0) throw new Error("empty header");
  return metrics;
}

const must = (ok, observed) => {
  if (!ok) throw new Error(observed);
  return observed;
};

const errorCode = (text) => {
  try {
    return JSON.parse(text).error?.code;
  } catch {
    return undefined;
  }
};

export function checks(url, sha, { cache = true } = {}) {
  const get = (path, init) =>
    fetch(new URL(path, url), { signal: AbortSignal.timeout(10_000), ...init });

  const evaluate = async (ring) => {
    const response = await get("/api/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `dialin_ring=${ring}` },
      body: JSON.stringify(BREW),
    });
    const text = await response.text();
    must(response.ok, `${ring}: HTTP ${response.status} ${text.slice(0, 200)}`);
    return JSON.parse(text).evaluation?.engineVersion;
  };

  return {
    "GET /api/health is ok and serves the expected commit": async () => {
      const response = await get("/api/health");
      const commit = response.headers.get("X-Dialin-Commit");
      const { ok } = await response.json().catch(() => ({}));
      return must(
        response.status === 200 && ok === true && commit === sha,
        `HTTP ${response.status}, ok=${ok}, X-Dialin-Commit=${commit}, expected ${sha}`,
      );
    },
    "GET / is 200 with HTML": async () => {
      const response = await get("/");
      const type = response.headers.get("Content-Type");
      const isHtml = /^\s*<!doctype html/i.test(await response.text());
      return must(
        response.status === 200 && /^text\/html/.test(type) && isHtml,
        `HTTP ${response.status}, ${type}, starts with a doctype: ${isHtml}`,
      );
    },
    "GET / refuses to be framed": async () => {
      const value = (await get("/")).headers.get("X-Frame-Options");
      return must(value === "DENY", `X-Frame-Options: ${value}`);
    },
    "Server-Timing is present and parses": async () => {
      const header = (await get("/api/health")).headers.get("Server-Timing");
      must(header !== null, "no Server-Timing header");
      return parseServerTiming(header).join(", ");
    },
    // The cache is per location and a *.workers.dev address has none, hence --no-cache.
    ...(cache && {
      "GET /api/shots reaches an edge cache HIT": async () => {
        const seen = [];
        while (seen.length < 6 && seen.at(-1) !== "HIT") {
          const response = await get("/api/shots");
          await response.arrayBuffer();
          const status = response.headers.get("X-Dialin-Cache");
          seen.push(response.ok ? status : `HTTP ${response.status}`);
        }
        return must(seen.at(-1) === "HIT", seen.join(" > "));
      },
    }),
    // The write path as far as it can go on a live leaderboard without leaving a row.
    "POST /api/shots reaches the database and adds nothing": async () => {
      const response = await get("/api/shots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...BREW,
          perceivedTaste: "balanced",
          recipeId: "smoke-no-such-recipe",
        }),
      });
      const text = await response.text();
      const code = errorCode(text);
      // The kill switch is a choice, not a broken deploy, so it must not cause a rollback.
      if (response.status === 503 && code === "writes_disabled") {
        return "writes are paused by the kill switch, so the database was not reached";
      }
      return must(
        response.status === 400 && code === "unknown_recipe",
        `HTTP ${response.status} ${text.slice(0, 200)}`,
      );
    },
    // Every one of them has to answer, so that a fault on half the requests cannot slip
    // through on a lucky retry. These also run where there is no cache to check.
    "GET /api/recipes and /api/shots answer 200 five times in a row": async () => {
      for (const path of ["/api/recipes", "/api/shots"]) {
        for (let n = 1; n <= 5; n++) {
          const response = await get(path);
          await response.arrayBuffer();
          must(response.ok, `${path} read ${n}: HTTP ${response.status}`);
        }
      }
      return "10 of 10";
    },
    "the stable and canary rings run different engines": async () => {
      const stable = await evaluate("stable");
      const canary = await evaluate("canary");
      return must(
        stable && canary && stable !== canary,
        `stable=${stable}, canary=${canary}`,
      );
    },
  };
}

/** Runs every check, even after one fails. Resolves to true if all of them passed. */
export async function smoke(
  url,
  sha,
  { deadlineMs = 120_000, intervalMs = 3_000, log = console.log, ...options } = {},
) {
  const deadline = Date.now() + deadlineMs;
  let allPassed = true;
  for (const [name, check] of Object.entries(checks(url, sha, options))) {
    for (let attempt = 1; ; attempt++) {
      try {
        log(`PASS  ${name}: ${await check()} (attempt ${attempt})`);
        break;
      } catch (error) {
        if (Date.now() + intervalMs > deadline) {
          const cause = error.cause ? ` (${error.cause.message})` : "";
          log(`FAIL  ${name}: ${error.message}${cause} (attempt ${attempt})`);
          allPassed = false;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }
  }
  return allPassed;
}

/**
 * True if Cloudflare answers with a bot challenge. That proves the DNS record, the
 * certificate and that Cloudflare serves the name, but nothing about the Worker.
 */
export async function isChallenged(
  url,
  { deadlineMs = 120_000, intervalMs = 3_000 } = {},
) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      return response.headers.get("cf-mitigated") === "challenge";
    } catch {
      // No answer yet. A name that stays silent is left for the checks to report.
      if (Date.now() + intervalMs > deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [url, sha, flag] = process.argv.slice(2);
  if (!url || !sha) {
    console.error("usage: node ci/smoke.mjs <url> <sha> [--no-cache|--public]");
    process.exit(2);
  }
  const deadlineMs = Number(process.env.SMOKE_DEADLINE_S || 120) * 1000;
  const cache = flag !== "--no-cache";
  if (!cache) console.log("SKIP  edge cache: this address has no Cache API");
  if (flag === "--public" && (await isChallenged(url, { deadlineMs }))) {
    // A skipped check must not look like a passed one on a green run.
    if (process.env.GITHUB_ACTIONS) {
      console.error(
        `::warning::Not checked from CI: ${url} (bot challenge), including its edge cache.`,
      );
    }
    console.log(
      `SKIP  ${url} is up, but its bot protection challenged this machine. Nothing behind it was checked from here.`,
    );
    process.exit(0);
  }
  process.exitCode = (await smoke(url, sha, { deadlineMs, cache })) ? 0 : 1;
}
