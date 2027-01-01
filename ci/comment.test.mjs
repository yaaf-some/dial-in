import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const MARKER = "<!-- dial-in:plan -->";

async function run(t, comments, input) {
  const writes = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method !== "GET") {
      writes.push([request.method, request.url, JSON.parse(body).body]);
      return response.end("{}");
    }
    const page = Number(new URL(request.url, "http://x").searchParams.get("page"));
    response.end(JSON.stringify(comments.slice((page - 1) * 100, page * 100)));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const script = fileURLToPath(new URL("comment.mjs", import.meta.url));
  const env = {
    ...process.env,
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
    GITHUB_REPOSITORY: "o/r",
    GITHUB_TOKEN: "not-a-real-token",
    PR: "7",
  };
  await new Promise((resolve, reject) => {
    const child = execFile("node", [script, "plan"], { env }, (error) =>
      error ? reject(error) : resolve(),
    );
    child.stdin.end(input);
  });
  return writes;
}

const by = (login, id, body) => ({ id, body, user: { login } });
const other = by("someone", 1, `${MARKER}\nfake`);

test("the first run creates a comment, even if someone typed the marker", async (t) => {
  const writes = await run(t, [other], "hello");
  assert.deepEqual(writes, [
    ["POST", "/repos/o/r/issues/7/comments", `${MARKER}\nhello`],
  ]);
});

test("later runs update that comment, also when it is on the second page", async (t) => {
  const mine = by("github-actions[bot]", 42, `${MARKER}\nold`);
  const writes = await run(t, [...new Array(100).fill(other), mine], "new");
  assert.deepEqual(writes, [
    ["PATCH", "/repos/o/r/issues/comments/42", `${MARKER}\nnew`],
  ]);
});

test("ids are hidden and a long body is cut to what GitHub accepts", async (t) => {
  const id = "0123456789abcdef".repeat(2);
  const [[, , body]] = await run(t, [], `zone ${id}\n${"x".repeat(70_000)}`);
  assert.ok(!body.includes(id));
  assert.ok(body.length < 65_536);
  assert.match(body, /Cut short/);
});
