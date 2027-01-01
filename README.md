# Dial-In

[![pr-check](https://github.com/yaaf-some/dial-in/actions/workflows/pr-check.yml/badge.svg)](https://github.com/yaaf-some/dial-in/actions/workflows/pr-check.yml)
[![deploy](https://github.com/yaaf-some/dial-in/actions/workflows/deploy.yml/badge.svg)](https://github.com/yaaf-some/dial-in/actions/workflows/deploy.yml)

![Dragging the time slider moves the compass needle. The X-Ray panel opens, the canary engine gives different advice, and logging a shot shows PURGED, MISS and HIT.](docs/demo.gif)

**Live: [dialin.yaafsome.fyi](https://dialin.yaafsome.fyi)**

Dial-In is a bench for dialling in espresso and AeroPress. Set dose, yield, time and temperature, and it says what to change next. There is no login. Behind the `[ X-RAY ]` button, the page shows the requests it makes, with the cache status, timings and commit taken from the real response headers.

The recording runs on a local Worker, so the commit reads `local`, the times are local, and the location is a placeholder from the local simulator.

## Try it in 30 seconds

1. Drag **Time** to the left. The needle moves towards sour and the advice changes.
2. Press **[ X-RAY ]**, or the `x` key.
3. Choose **CANARY v2**. A different engine scores the same shot.
4. Pick a taste and press **Log this shot**. Read the panel from the bottom up: `PURGED`, `MISS`, `HIT`.
5. Click a request to see its headers and where the time went.

## How it works

![Architecture: a HIT turns back at the cache, a MISS goes on to D1 and fills the cache, and a logged shot is stored in D1 and deletes the cached list.](docs/architecture.svg)

- **One Worker** serves the React page as static assets and runs the API, built with Hono.
- **Reads** go through the cache of the visitor's Cloudflare location, then D1.
- **Writes** pass two rate limiters, go to D1, and delete the cached list.
- **KV** holds three flags: canary share, writes on or off, and a banner.
- **Delivery** is GitHub Actions. A failed smoke test puts the previous version back.

## What is proven, and how

| Claim                                                                        | Evidence                                                                                                           | Rerun                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| A logged shot goes `PURGED`, `MISS`, `HIT`                                   | [cache.test.ts](apps/worker/src/cache.test.ts), and in a browser [xray.spec.ts](tests/e2e/xray.spec.ts)            | `npm test`, `npm run test:e2e` |
| A slow read cannot bring an old log back into the cache                      | [race.test.ts](apps/worker/src/race.test.ts)                                                                       | `npm test`                     |
| The panel repeats the headers and the browser's own timing                   | [xray.spec.ts](tests/e2e/xray.spec.ts)                                                                             | `npm run test:e2e`             |
| The two rings run different engines                                          | [visitor.test.ts](apps/worker/src/visitor.test.ts), [brew-engine.test.ts](packages/shared/src/brew-engine.test.ts) | `npm test`                     |
| Following the advice reaches a score of 100 from all 12,096 simulated starts | [advice-convergence.test.ts](packages/shared/src/advice-convergence.test.ts)                                       | `npm test`                     |
| Rate limits, the body limit and the daily prune hold                         | [guards.test.ts](apps/worker/src/guards.test.ts), [cron.test.ts](apps/worker/src/cron.test.ts)                     | `npm test`                     |
| A failed release is rolled back, against a fake Cloudflare                   | [release.test.mjs](ci/release.test.mjs)                                                                            | `npm run test:ci`              |
| The demo shows real responses                                                | [record.mjs](tests/demo/record.mjs) stops if the statuses differ                                                   | `node tests/demo/record.mjs`   |

### On the live site

Measured on 2027-01-01 at https://dialin.yaafsome.fyi, from one machine, answered by Cloudflare's IAD location.

- **Cache:** in a real browser, logging a shot showed `PURGED`, then `MISS`, then `HIT`. The headers and the panel agreed.
- **Time inside the Worker** (the `edge` segment), 40 requests each: a cache hit took 4 ms at the median and 6 ms at p95. Skipping the cache and reading D1 took 26 ms and 29 ms.
- **Rollback:** a [drill](https://github.com/yaaf-some/dial-in/actions/runs/53169203804) released a build that fails its smoke test on purpose. The smoke test kept trying for 2 minutes, then the pipeline restored the earlier version in 3 seconds. The public site was seen serving the drill build, then the earlier commit again. That run is red by design.
- **First release:** the [first run](https://github.com/yaaf-some/dial-in/actions/runs/53166392310) is red for a real reason. Cloudflare's bot protection turned GitHub's machine away, so its smoke test could not reach the site. [ADR 002](docs/adr/002-opentofu-vs-cf-cli-ownership.md) has the fix.

**Not proven yet:** speed from other places, the hit rate under real traffic, and how far real traffic can overshoot the rate limits.

## Why I built this

Most portfolio sites ask you to believe the architecture diagram. I wanted one where a visitor can check it: change something, then read what the cache, the database and the release did about it.

## What breaks first at 100x

Worker requests. This is arithmetic from the code and the Free plan limits, not a load test.

Assume a visit is one page load, ten slider stops and one logged shot. That makes 17 Worker requests (4 + 10 + 3) and 3 D1 rows written, as counted by local D1.

| Per day         | 100 visits | 10,000 visits | Free limit                                                            | Runs out at   |
| --------------- | ---------- | ------------- | --------------------------------------------------------------------- | ------------- |
| Worker requests | 1,700      | 170,000       | [100,000](https://developers.cloudflare.com/workers/platform/limits/) | 5,882 visits  |
| D1 rows written | 300        | 30,000        | [100,000](https://developers.cloudflare.com/d1/platform/pricing/)     | 33,333 visits |

Past the first limit the page still loads and the API does not. KV reads would have run out sooner, at 21 a visit, so each isolate now remembers a flag for a minute.

The fix is the [paid plan](https://developers.cloudflare.com/workers/platform/pricing/): over 30 days, 10,000 visits a day is 5.1 million requests, inside the 10 million that its $5 a month includes.

After that comes D1. One database [runs one query at a time](https://developers.cloudflare.com/d1/platform/limits/), at most 1,000 a second if each takes 1 ms.

## Known limits

- A purge reaches one location. Others can show the old log for up to 300 seconds.
- Rate limits are approximate and counted per location.
- In production, computing time reads 0, because [Workers freeze the clock](https://developers.cloudflare.com/workers/runtime-apis/performance/) while code runs.
- Rollback restores code, not database migrations.
- The engine knows ratio, time and temperature. It does not know your beans.

## Run it locally

You need Node 22.12 or newer and [just](https://github.com/casey/just). No Cloudflare account is needed.

```sh
just install
just dev      # migrates and seeds a local database, then starts everything
just check    # lint, types and tests
```

## Decisions

1. [One Worker serves the page and the API](docs/adr/001-unified-worker-static-assets.md)
2. [OpenTofu owns the data stores, cf owns the Worker](docs/adr/002-opentofu-vs-cf-cli-ownership.md)
3. [The browser shows telemetry from response headers](docs/adr/003-server-timing-browser-observability.md)
4. [Abuse and cost limits without accounts](docs/adr/004-zero-auth-abuse-and-cost-guardrails.md)
5. [Cache API for lists, KV for flags](docs/adr/005-cache-api-vs-kv-consistency.md)
6. [No Go in this repository](docs/adr/006-no-go-in-this-repository.md)
7. [Taste leads the advice](docs/adr/007-taste-leads-the-advice.md)
8. [A flow model from published measurements](docs/adr/008-a-measured-flow-model.md)

## Third-party data

[packages/model/measured](packages/model/measured/README.md) holds measured espresso shots from Waszkiewicz et al. under GPL-3.0. The licence covers that folder.
