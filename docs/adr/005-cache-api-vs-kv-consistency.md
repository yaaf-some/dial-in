# 005. Cache API for lists, KV for flags

Status: accepted

## Context

Recipes and the tasting log should not cost a query on every read. A visitor who logs a shot should see it at once.

## Decision

Lists go through the Cache API, in front of D1: 300 s for shots, 3,600 s for recipes. Logging a shot deletes the cached shots before the reply is sent. KV holds only flags. An isolate remembers each for 60 s on top of the 60 s KV caches it, so a change takes up to about two minutes, which is fine for a flag. If KV cannot be read, writes are treated as off.

## Rejected alternatives

- **KV for the lists.** A change can take [60 seconds or more](https://developers.cloudflare.com/kv/concepts/how-kv-works/) to appear elsewhere, and the Free plan has 1,000 writes a day.
- **Workers Cache**, the newer cache in front of a Worker, [purges by tag](https://developers.cloudflare.com/workers/cache/purge/). But a hit never runs the Worker, so no response could describe itself to the X-Ray panel. It also [bills static asset requests](https://developers.cloudflare.com/workers/cache/), which are otherwise free.
- **No cache.** Every read would queue at one database.

## Consequences

- **A purge reaches one location.** [`cache.delete` is local](https://developers.cloudflare.com/workers/runtime-apis/cache/), so others can show the old log for up to 300 s.
- **A miss costs two queries.** A read can query D1 before a shot is saved and store its list after the purge, which would bring the old list back for 300 s. So after storing, the reader asks D1 whether the list changed, and deletes its copy if it did. A moment between storing and deleting remains.
- The cron purges nothing, so a pruned shot can also linger for 300 s.
- Simultaneous misses each query D1.

This is acceptable because the log is a public notebook: a late line misleads nobody, and nothing is computed from it.

If it were not acceptable, reads would go to D1 directly. If that became too slow, the cache key would contain the version number that the check already reads, at the price of one small query per read.

## Evidence

- [`cache.test.ts`](../../apps/worker/src/cache.test.ts): MISS, HIT, PURGED, MISS with the new shot, HIT.
- [`xray.spec.ts`](../../tests/e2e/xray.spec.ts): the same sequence in a browser.
- [`race.test.ts`](../../apps/worker/src/race.test.ts): forces the slow read, then runs 40 rounds of readers and a writer at once, with D1 answers delayed by up to 7 ms. Without the check 13 rounds left an old list in the cache. With it, none did. How often production would hit this is unknown.
- Not tested: staleness between locations, which a single local Worker cannot show.
