// Creates or updates one pull request comment: node ci/comment.mjs <key> < body.md
// The repository is public, so 32-digit account and zone ids are blanked out first.
import { text } from "node:stream/consumers";

const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN, PR } = process.env;
const LIMIT = 65_000; // GitHub refuses more than 65,536 characters.
const marker = `<!-- dial-in:${process.argv[2]} -->`;

const call = async (method, path, body) => {
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `${method} ${path}: HTTP ${response.status} ${await response.text()}`,
    );
  }
  return response.json();
};

let body = (await text(process.stdin)).replace(/\b[0-9a-f]{32}\b/g, "(id hidden)");
if (body.length > LIMIT) {
  body = `${body.slice(0, LIMIT)}\n\`\`\`\n\nCut short. The job log has the rest.`;
}
body = `${marker}\n${body}`;

let existing;
for (let page = 1; !existing; page++) {
  const comments = await call("GET", `/issues/${PR}/comments?per_page=100&page=${page}`);
  // Anyone can type the marker, so only the workflow's own comment counts.
  existing = comments.find(
    (c) => c.user?.login === "github-actions[bot]" && c.body?.startsWith(marker),
  );
  if (comments.length < 100) break;
}
const comment = existing
  ? await call("PATCH", `/issues/comments/${existing.id}`, { body })
  : await call("POST", `/issues/${PR}/comments`, { body });
console.log(`${existing ? "Updated" : "Created"} ${comment.html_url}`);
