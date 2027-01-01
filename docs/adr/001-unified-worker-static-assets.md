# 001. One Worker serves the page and the API

Status: accepted

## Context

Dial-In is a static React page and a small JSON API. The page reads its own response headers to fill the X-Ray panel, and it must always match the API version it was built with.

## Decision

One Worker, described in [`cloudflare.config.ts`](../../cloudflare.config.ts). Cloudflare serves the built files as static assets. Only `/api/*` runs Worker code (`runWorkerFirst`). Page and API share one origin, one version and one rollback.

## Rejected alternatives

- **Cloudflare Pages with Functions.** It costs the same, but [Cloudflare's own comparison](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/) lists Cron Triggers and fuller observability only for Workers. Dial-In needs the cron.
- **Two deployments, page and API.** This adds CORS, a second hostname and a period in each release when the two disagree.
- **Running the Worker for every path.** It would allow custom headers on the HTML, but every file would count against the daily request quota. [Requests for static assets are free](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

## Consequences

- A page load spends 4 Worker requests, all for the API. HTML, script, styles and fonts spend none.
- A change to one line of CSS redeploys the API as well.
- The X-Ray panel shows API requests only. Static files carry no `X-Dialin-*` headers.
- A tab left open during a deploy runs the old page against the new API, so API changes have to stay compatible.
- [The Cache API needs a custom domain](https://developers.cloudflare.com/workers/runtime-apis/cache/). Previews use `workers.dev`, so they cannot show a cache hit. Their smoke test skips that check and says so.

## Evidence

- [`tests/e2e/bench.spec.ts`](../../tests/e2e/bench.spec.ts) runs the built page and the API from one local Worker.
- [`ci/smoke.mjs`](../../ci/smoke.mjs) checks `/` and `/api/*` on one hostname after every deploy. The pipeline uses the `workers.dev` address ([ADR 002](002-opentofu-vs-cf-cli-ownership.md)).
- On 2027-01-01 the same script, run from another machine, passed every check on https://dialin.yaafsome.fyi, including a cache hit.
