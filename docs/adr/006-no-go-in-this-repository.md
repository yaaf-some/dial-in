# 006. No Go in this repository

Status: accepted

## Context

Go was considered for the brew engine, the Worker and the delivery scripts. It had to be a real improvement, not a badge.

## Decision

Everything stays in TypeScript. The browser and the Worker run the same engine file, so the needle and the verdict cannot disagree.

## Rejected alternatives

- **The engine in Go, as WebAssembly.** Workers have [no first-class Go support](https://developers.cloudflare.com/workers/languages/). In a one-off benchmark of brew scoring in Node 22, with a Go version that even skipped the written advice:

  |                     | TypeScript   | Go 1.27 | TinyGo 0.45 |
  | ------------------- | ------------ | ------- | ----------- |
  | Time per evaluation | 5.9 µs       | 29.4 µs | 29.8 µs     |
  | CPU to start        | not needed   | 14.6 ms | 0.6 ms      |
  | Compressed size     | not measured | 1.2 MB  | 476 KB      |

  The Free plan allows [10 ms of CPU per request](https://developers.cloudflare.com/workers/platform/limits/), so starting Go can already exceed it.

- **Go in a container.** Containers need the [paid plan](https://developers.cloudflare.com/containers/platform/pricing/).
- **Go for the smoke test and rollback.** They make a few HTTP calls and run `cf`, which needs Node anyway.

## Consequences

- One language and one toolchain for the page, the API and the scripts.
- The benchmark ran in Node on a 4-CPU Linux machine, not on Cloudflare, and its code is not in this repository.
- Go still does work here, inside OpenTofu and the TypeScript 7 compiler.
