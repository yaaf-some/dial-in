import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { cloudflareEnv } from "./cloudflare-env.mjs";

const ACCOUNT = "a".repeat(32);

async function api(t, routes) {
  const calls = [];
  const server = createServer((request, response) => {
    const key = `${request.method} ${request.url.replace(ACCOUNT, ":id")}`;
    calls.push(key);
    const route = routes[key];
    const result = typeof route === "function" ? route() : route;
    response.writeHead(result ? 200 : 404).end(
      JSON.stringify({
        success: Boolean(result),
        result,
        errors: result ? [] : [{ code: 1000, message: "no" }],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return { calls, url: `http://127.0.0.1:${server.address().port}` };
}

const ZONES = "GET /zones?name=yaafsome.fyi";
const USER = "GET /user/tokens/verify";
const OWNED = "GET /accounts/:id/tokens/verify";
const BUCKET = "GET /accounts/:id/r2/buckets/dial-in-tofu-state";
const CREATE = "POST /accounts/:id/r2/buckets";
const WORKERS_DEV = "GET /accounts/:id/workers/subdomain";
const healthy = {
  [ZONES]: [{ account: { id: ACCOUNT } }],
  [USER]: { id: "user-token", status: "active" },
  [BUCKET]: { name: "dial-in-tofu-state" },
  [WORKERS_DEV]: { subdomain: "someone" },
};

test("a user token becomes R2 keys, and an existing bucket is left alone", async (t) => {
  const { url, calls } = await api(t, healthy);
  const { created, smokeUrl, env } = await cloudflareEnv({ token: "secret", api: url });
  assert.equal(created, false);
  assert.equal(smokeUrl, "https://dial-in.someone.workers.dev");
  assert.deepEqual(calls, [ZONES, USER, BUCKET, WORKERS_DEV]);
  assert.deepEqual(env, {
    CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
    TF_VAR_cloudflare_account_id: ACCOUNT,
    AWS_ACCESS_KEY_ID: "user-token",
    AWS_SECRET_ACCESS_KEY: createHash("sha256").update("secret").digest("hex"),
    AWS_ENDPOINT_URL_S3: `https://${ACCOUNT}.r2.cloudflarestorage.com`,
  });
});

test("an account-owned token is verified on the account endpoint", async (t) => {
  const routes = { ...healthy, [USER]: null, [OWNED]: { id: "owned", status: "active" } };
  const { url } = await api(t, routes);
  const { env } = await cloudflareEnv({ token: "secret", api: url });
  assert.equal(env.AWS_ACCESS_KEY_ID, "owned");
});

test("a missing bucket is created", async (t) => {
  const { url, calls } = await api(t, { ...healthy, [BUCKET]: null, [CREATE]: {} });
  assert.equal((await cloudflareEnv({ token: "s", api: url })).created, true);
  assert.equal(calls.at(-2), CREATE);
});

test("losing the race to create the bucket is not an error", async (t) => {
  let asked = 0;
  const { url } = await api(t, { ...healthy, [BUCKET]: () => asked++ > 0 && {} });
  assert.equal((await cloudflareEnv({ token: "s", api: url })).created, false);
});

test("every problem stops the run and says what is wrong", async (t) => {
  const broken = [
    [{ [ZONES]: [] }, /Zone Read/],
    [{ [USER]: null }, /not valid/],
    [{ [USER]: { id: "x", status: "disabled" } }, /disabled/],
    [{ [WORKERS_DEV]: null }, /no workers.dev subdomain/],
    [{ [BUCKET]: null }, /POST .*r2\/buckets: HTTP 404 1000 no/],
  ];
  for (const [change, message] of broken) {
    const { url } = await api(t, { ...healthy, ...change });
    await assert.rejects(cloudflareEnv({ token: "s", api: url }), message);
  }
});
