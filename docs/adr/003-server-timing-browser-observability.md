# 003. The browser shows telemetry from response headers

Status: accepted

## Context

The X-Ray panel has to show what happened to the request a visitor just made, without an account or a dashboard, and without invented numbers.

## Decision

Every API response carries `Server-Timing` and six `X-Dialin-*` headers. The browser adds its own time to first byte from `PerformanceResourceTiming`. A step appears only if its work ran. A missing value reads "unavailable", never zero.

## Rejected alternatives

- **A telemetry endpoint.** It would describe a different request from the one on screen, and need storage.
- **Only Cloudflare's logs and traces.** They are switched on for the operator, but a visitor cannot see them.
- **A browser tracing SDK.** More script on the page and a collector to run, to show ten requests.
- **Estimating CPU time.** Any figure would be made up.

## Consequences

- **In production, pure CPU segments read 0.** [Deployed Workers freeze their clocks between I/O](https://developers.cloudflare.com/workers/runtime-apis/performance/) as a defence against Spectre. The `engine` segment does no I/O, so it will report 0 however long it takes. The panel prints "0 ms, below the clock". Locally the clock runs, so the same segment can be above 0. Real CPU time needs Cloudflare's profiler.
- `edge` misses CPU work for the same reason. Read it as time spent waiting, not as total cost.
- `network` is a subtraction between two clocks. If the result would be negative, no figure is shown.
- Anyone can read the timings, the commit and the location. They contain no address and no session id.
- Two identical calls in the same instant cannot always be told apart. Their time then reads "no timing".

## Evidence

- [`telemetry.test.ts`](../../apps/worker/src/telemetry.test.ts): a 30 ms query measures at least 29 ms, and only work that ran is named.
- [`resource-timing.test.ts`](../../apps/web/src/lib/resource-timing.test.ts) and [`latency-bar.test.ts`](../../apps/web/src/lib/latency-bar.test.ts): matching, missing and frozen values.
- [`xray.spec.ts`](../../tests/e2e/xray.spec.ts): the panel repeats the headers and the browser's own measurement.
- Not proven yet: the frozen clock on the live site. The link above is Cloudflare's statement, not our measurement.
