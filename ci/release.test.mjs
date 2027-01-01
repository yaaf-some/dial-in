// Runs the real cf CLI against a local stand-in for the Cloudflare API.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const OLD = [{ version_id: "11111111-1111-4111-8111-111111111111", percentage: 100 }];
const NEW = [{ version_id: "22222222-2222-4222-8222-222222222222", percentage: 100 }];
const PATH = "/accounts/acc/workers/scripts/dial-in/deployments";

/** One server plays both the API and the site. `live` is null before the first deploy. */
async function run(t, command, { live, commits = {}, stuck = false, env = {} }) {
  const posts = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const send = (status, json, headers = {}) =>
      response
        .writeHead(status, { "Content-Type": "application/json", ...headers })
        .end(JSON.stringify(json));
    if (request.url === "/api/health") {
      const commit = commits[live?.[0].version_id];
      return send(commit ? 200 : 503, {}, commit && { "X-Dialin-Commit": commit });
    }
    if (!request.url.startsWith(PATH) || live === null) {
      const errors = [{ code: 10007, message: "This Worker does not exist." }];
      return send(404, { success: false, errors, messages: [], result: null });
    }
    if (request.method === "POST") {
      posts.push(JSON.parse(body));
      if (!stuck) live = posts.at(-1).versions;
    }
    const result = { deployments: [{ id: "d", versions: live }] };
    send(200, { success: true, errors: [], messages: [], result });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const output = join(mkdtempSync(join(tmpdir(), "release-")), "output");
  const script = fileURLToPath(new URL("release.mjs", import.meta.url));
  const result = await new Promise((resolve) => {
    const options = {
      env: {
        ...process.env,
        CI: "true",
        CF_SEND_TELEMETRY: "false",
        CLOUDFLARE_API_BASE_URL: url,
        CLOUDFLARE_API_TOKEN: "not-a-real-token",
        CLOUDFLARE_ACCOUNT_ID: "acc",
        SMOKE_URL: url,
        GITHUB_OUTPUT: output,
        ROLLBACK_DEADLINE_S: "0",
        ...env,
      },
    };
    execFile("node", [script, command], options, (error, stdout, stderr) =>
      resolve({ code: error?.code ?? 0, log: stdout + stderr }),
    );
  });
  const written = () => readFileSync(output, "utf8");
  return { ...result, posts, written };
}

const commits = { [OLD[0].version_id]: "aaaaaaa", [NEW[0].version_id]: "bbbbbbb" };
const previous = { PREVIOUS_VERSIONS: JSON.stringify(OLD), PREVIOUS_COMMIT: "aaaaaaa" };

test("record writes the live version and commit", async (t) => {
  const { code, written, log } = await run(t, "record", { live: OLD, commits });
  assert.equal(code, 0, log);
  assert.equal(written(), `versions=${JSON.stringify(OLD)}\ncommit=aaaaaaa\n`);
});

test("record says plainly that nothing is live before the first deploy", async (t) => {
  const { code, written, log } = await run(t, "record", { live: null });
  assert.equal(code, 0, log);
  assert.match(log, /first deploy/);
  assert.equal(written(), "versions=\ncommit=\n");
});

test("rollback restores the old version and sees the old commit answer", async (t) => {
  const { code, posts, log } = await run(t, "rollback", {
    live: NEW,
    commits,
    env: previous,
  });
  assert.equal(code, 0, log);
  assert.deepEqual(posts, [{ strategy: "percentage", versions: OLD }]);
  assert.match(log, /Rolled back\. The site answers as commit aaaaaaa/);
});

test("rollback fails if the new version keeps answering", async (t) => {
  const site = { live: NEW, commits, stuck: true, env: previous };
  const { code, log } = await run(t, "rollback", site);
  assert.equal(code, 1);
  assert.match(log, /Rollback not proven.*Observed commit bbbbbbb/);
});

test("rollback after a failed first deploy says there is nothing to restore", async (t) => {
  const env = { PREVIOUS_VERSIONS: "", PREVIOUS_COMMIT: "" };
  const { code, posts, log } = await run(t, "rollback", { live: NEW, commits, env });
  assert.equal(code, 1);
  assert.match(log, /no earlier version/);
  assert.deepEqual(posts, []);
});
