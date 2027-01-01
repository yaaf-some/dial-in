// Remembers what is live before a deploy, and puts it back if the deploy fails.
//   node ci/release.mjs record     writes versions= and commit= to GITHUB_OUTPUT
//   node ci/release.mjs rollback   restores PREVIOUS_VERSIONS, then proves it
// Only code is rolled back. Migrations are not, so each one must be additive: the version
// before it has to keep working on the new schema.
import { execFile } from "node:child_process";
import { appendFileSync } from "node:fs";
import { promisify } from "node:util";

const WORKER = "dial-in";
const { SMOKE_URL, GITHUB_OUTPUT, PREVIOUS_VERSIONS, PREVIOUS_COMMIT } = process.env;
const deadlineMs = Number(process.env.ROLLBACK_DEADLINE_S || 120) * 1000;

const cf = async (...args) => {
  const command = ["--no-install", "cf", "workers", "deployments", ...args];
  const { stdout } = await promisify(execFile)("npx", [...command, "--worker", WORKER]);
  return JSON.parse(stdout);
};

/** The versions taking traffic, as JSON for `--versions`. Empty before the first deploy. */
async function liveVersions() {
  try {
    const { deployments = [] } = await cf("list");
    const versions = deployments[0]?.versions ?? [];
    return versions.length === 0
      ? ""
      : JSON.stringify(
          versions.map(({ version_id, percentage }) => ({ version_id, percentage })),
        );
  } catch (error) {
    // 10007: this Worker does not exist. Anything else must stop the release.
    if (/"code":10007\b/.test(`${error.stderr}${error.stdout}`)) return "";
    throw error;
  }
}

async function liveCommit() {
  const signal = AbortSignal.timeout(10_000);
  const response = await fetch(new URL("/api/health", SMOKE_URL), { signal }).catch(
    () => null,
  );
  return (response?.ok && response.headers.get("X-Dialin-Commit")) || "";
}

if (process.argv[2] === "record") {
  const versions = await liveVersions();
  const commit = versions && (await liveCommit());
  appendFileSync(GITHUB_OUTPUT, `versions=${versions}\ncommit=${commit}\n`);
  console.log(
    versions
      ? `Live now: commit ${commit || "unknown"}, ${versions}`
      : "Nothing is live yet. This is the first deploy.",
  );
} else if (process.argv[2] === "rollback") {
  if (!PREVIOUS_VERSIONS) {
    console.log(
      "::error::The first deploy failed. There is no earlier version to restore.",
    );
    process.exit(1);
  }
  await cf("create", "--strategy", "percentage", "--versions", PREVIOUS_VERSIONS);

  const deadline = Date.now() + deadlineMs;
  let versions;
  let commit;
  for (;;) {
    versions = await liveVersions().catch(() => "unreadable");
    commit = await liveCommit();
    if (versions === PREVIOUS_VERSIONS && commit && commit === PREVIOUS_COMMIT) break;
    if (Date.now() > deadline) {
      console.log(
        `::error::Rollback not proven. Expected commit ${PREVIOUS_COMMIT || "unknown"}, ${PREVIOUS_VERSIONS}. Observed commit ${commit || "none"}, ${versions}`,
      );
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  console.log(`::notice::Rolled back. The site answers as commit ${commit}, ${versions}`);
} else {
  console.error("usage: node ci/release.mjs record|rollback");
  process.exit(2);
}
