#!/usr/bin/env bash
# Hands the ids OpenTofu created to cloudflare.config.ts: export-ids.sh production|preview
# Fails if one is missing, so a build can never bind to nothing.
set -euo pipefail

case "$1" in
  production) d1=d1_database_id kv=kv_namespace_id prefix=DIALIN ;;
  preview) d1=preview_d1_database_id kv=preview_kv_namespace_id prefix=DIALIN_PREVIEW ;;
  *)
    echo "usage: export-ids.sh production|preview" >&2
    exit 2
    ;;
esac

ids=$(tofu -chdir=infra output -json | jq -er --arg d1 "$d1" --arg kv "$kv" --arg p "$prefix" '
  def id($name): .[$name].value // error("no OpenTofu output \($name): has infra been applied?");
  "\($p)_D1_ID=\(id($d1))\n\($p)_KV_ID=\(id($kv))"')
echo "$ids" >>"${GITHUB_ENV:?}"
