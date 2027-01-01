# The id of the local D1 simulation. Must match LOCAL_D1_ID in cloudflare.config.ts.
local_d1 := "00000000-0000-4000-8000-0000000d1a11"

default:
    @just --list

install:
    npm ci --ignore-scripts

# Apply migrations and seed data to the local database.
migrate:
    npx cf d1 migrations apply {{local_d1}} --local

# Boot the whole stack: Worker, D1, KV, cache and the page.
dev: migrate
    npx cf dev

test:
    npm test

# Lint, types and tests. The pipeline runs the same command.
check:
    npm run check
