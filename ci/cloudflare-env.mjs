// Turns the one secret, CLOUDFLARE_API_TOKEN, into everything OpenTofu and cf need, and
// creates the state bucket if it is missing. Later steps read the values from GITHUB_ENV.
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ZONE = "yaafsome.fyi";
const BUCKET = "dial-in-tofu-state";

export async function cloudflareEnv({
  token,
  accountId,
  api = "https://api.cloudflare.com/client/v4",
}) {
  const call = async (method, path, body) => {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const json = await response.json().catch(() => ({}));
    const ok = response.ok && json.success === true;
    const errors = (json.errors ?? []).map((e) => `${e.code} ${e.message}`).join("; ");
    return {
      ok,
      status: response.status,
      result: json.result,
      problem: `${method} ${path.replace(accountId, "<account>")}: HTTP ${response.status} ${errors}`,
    };
  };

  // The zone names its account, so the account id needs no setting of its own.
  if (!accountId) {
    const zones = await call("GET", `/zones?name=${ZONE}`);
    accountId = zones.result?.[0]?.account?.id;
    if (!zones.ok || !accountId) {
      throw new Error(`The token cannot read zone ${ZONE} (Zone Read). ${zones.problem}`);
    }
  }

  // A token belongs to a user or to an account, and each kind has its own endpoint.
  const user = await call("GET", "/user/tokens/verify");
  const verified = user.ok
    ? user
    : await call("GET", `/accounts/${accountId}/tokens/verify`);
  if (!verified.ok) {
    throw new Error(`The token is not valid. ${user.problem}. ${verified.problem}`);
  }
  if (verified.result.status !== "active") {
    throw new Error(`The token is ${verified.result.status}.`);
  }

  // Asked again after a failed create, because another run may have made it meanwhile.
  const bucketPath = `/accounts/${accountId}/r2/buckets/${BUCKET}`;
  const bucket = await call("GET", bucketPath);
  let created = false;
  if (!bucket.ok && bucket.status !== 404) throw new Error(bucket.problem);
  if (!bucket.ok) {
    const create = await call("POST", `/accounts/${accountId}/r2/buckets`, {
      name: BUCKET,
    });
    created = create.ok;
    if (!create.ok && !(await call("GET", bucketPath)).ok)
      throw new Error(create.problem);
  }

  const workersDev = await call("GET", `/accounts/${accountId}/workers/subdomain`);
  if (!workersDev.result?.subdomain) {
    throw new Error(`The account has no workers.dev subdomain. ${workersDev.problem}`);
  }

  return {
    created,
    // Where CI tests the live Worker. The zone's bot protection turns CI machines away from
    // the public hostname, and the Free plan has no exceptions to it. See docs/adr/002.
    smokeUrl: `https://dial-in.${workersDev.result.subdomain}.workers.dev`,
    env: {
      CLOUDFLARE_ACCOUNT_ID: accountId,
      TF_VAR_cloudflare_account_id: accountId,
      // https://developers.cloudflare.com/r2/api/tokens/#get-s3-api-credentials-from-an-api-token
      AWS_ACCESS_KEY_ID: verified.result.id,
      AWS_SECRET_ACCESS_KEY: createHash("sha256").update(token).digest("hex"),
      AWS_ENDPOINT_URL_S3: `https://${accountId}.r2.cloudflarestorage.com`,
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { created, smokeUrl, env } = await cloudflareEnv({
    token: process.env.CLOUDFLARE_API_TOKEN,
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
  });
  // Masked before anything else is printed, so no later step can log them.
  for (const value of new Set(Object.values(env))) console.log(`::add-mask::${value}`);
  const lines = Object.entries(env).map(([name, value]) => `${name}=${value}\n`);
  appendFileSync(process.env.GITHUB_ENV, `${lines.join("")}SMOKE_URL=${smokeUrl}\n`);
  console.log(`State bucket ${BUCKET}: ${created ? "created" : "already there"}`);
}
