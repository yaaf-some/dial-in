# 004. Abuse and cost limits without accounts

Status: accepted

## Context

Anyone can write to the database without logging in. One script must not fill the log, and no amount of traffic may cause a bill.

## Decision

- **Two limits in the Worker.** 60 units a minute per session, 300 per network. An evaluation or a cache bypass costs 1, a logged shot 5. An IPv6 network is its /64.
- **Small input.** At most 2,048 bytes, only enums and bounded numbers, no free text.
- **Daily prune** to the newest 100 visitor rows. Seeded rows stay.
- **The Free plan as the hard ceiling.** Past a quota, calls fail and nothing is charged.

| Free quota, per account and day                                               | Amount    |
| ----------------------------------------------------------------------------- | --------- |
| [Worker requests](https://developers.cloudflare.com/workers/platform/limits/) | 100,000   |
| [KV reads](https://developers.cloudflare.com/kv/platform/pricing/)            | 100,000   |
| [D1 rows read](https://developers.cloudflare.com/d1/platform/pricing/)        | 5,000,000 |
| [D1 rows written](https://developers.cloudflare.com/d1/platform/pricing/)     | 100,000   |

## Rejected alternatives

- **The planned WAF rate-limit rule.** The Free plan allows [one such rule per zone](https://developers.cloudflare.com/waf/rate-limiting-rules/), and another app on this zone holds it.
- **A counter in KV.** It allows [one write a second per key](https://developers.cloudflare.com/kv/platform/limits/) and 1,000 a day.
- **Accounts or a CAPTCHA.** Both stand between a visitor and the bench.

## Consequences

- The limits are [approximate and per location](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). A client can exceed them, or start fresh in another location.
- People behind one address share the 300 units.
- A rejected request still spends a Worker request. A flood can use up the day's quota and take the API down until 00:00 UTC. Cost stays capped, availability does not.
- Normal reads are not limited, except on the `workers.dev` address. It has no cache, so every read there reaches D1 and counts.
- Between prunes the table can exceed 100 visitor rows.

## Evidence

- [`guards.test.ts`](../../apps/worker/src/guards.test.ts): both limits, all costs, the /64 key, the 2,048-byte edge.
- [`cron.test.ts`](../../apps/worker/src/cron.test.ts): exactly the newest 100 stay.
- Not proven yet: how far real traffic can overshoot.
