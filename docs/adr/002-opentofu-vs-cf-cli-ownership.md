# 002. OpenTofu owns the data stores, cf owns the Worker

Status: accepted

## Context

Two tools can create the same Cloudflare resources. If both own one, each undoes the other's changes.

## Decision

The line is drawn at what must outlive a deploy.

| Owner                                                    | Resources                                                       |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| OpenTofu, [`infra/`](../../infra/main.tf)                | D1 databases and KV namespaces, for production and for previews |
| cf, [`cloudflare.config.ts`](../../cloudflare.config.ts) | Worker, static assets, hostname, cron, limiters, migrations     |

[`ci/export-ids.sh`](../../ci/export-ids.sh) passes the ids from OpenTofu to cf. `cf deploy` runs with `--no-provision`, so a missing id fails the deploy instead of creating a second, empty database.

## Rejected alternatives

- **OpenTofu for everything.** Every code change would become an infrastructure change, with the state lock held during each release.
- **cf for everything.** cf can create the stores on first deploy. Nothing would then show a plan before a database changes, or refuse to delete it. In `infra/`, `prevent_destroy` does.
- **The hostname in OpenTofu.** `cf deploy` already claims it. Two owners would compete for one DNS record.

## Consequences

- A pull request can show infrastructure changes as a plan before anything happens.
- OpenTofu state lives in an R2 bucket that [`ci/cloudflare-env.mjs`](../../ci/cloudflare-env.mjs) creates. That bucket is the one resource no tool tracks.
- Order matters: OpenTofu, then migrations, then code. The first preview fails until a deploy from `main` has created the preview database.
- **The pipeline tests the live Worker on its `workers.dev` address.** Bot Fight Mode protects the whole zone, which Dial-In shares, and it challenged GitHub's runners on the first release. The Free plan [has no exceptions to it](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/#limitations). The address serves the same deployment but has no Cache API, so a cache hit on the live site is checked by hand or by a browser. If the public hostname does answer, it gets the full test too.
- A rollback restores code only. [Cloudflare does not change connected resources](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/), and migrations are not reversed, so each migration must be additive. Review enforces that rule. No test does.

## Evidence

- [`ci/cloudflare-env.test.mjs`](../../ci/cloudflare-env.test.mjs) and [`ci/release.test.mjs`](../../ci/release.test.mjs) cover setup and rollback against fake servers.
- [`checks.yml`](../../.github/workflows/checks.yml) runs `tofu fmt`, `tofu validate` and a dry-run deploy.
- [A release](https://github.com/yaaf-some/dial-in/actions/runs/53168944272) applied the infrastructure, migrated, deployed and passed its smoke test on the real account.
- [A rollback drill](https://github.com/yaaf-some/dial-in/actions/runs/53169203804) released a build that fails on purpose. The pipeline restored the earlier version and confirmed its commit. The public hostname served that commit again too.
