#!/usr/bin/env bash
# Applies infra/ only if the plan has changes, and applies exactly the plan that was shown.
set -euo pipefail

plan=$(mktemp)
code=0
tofu -chdir=infra plan -input=false -no-color -detailed-exitcode -out="$plan" || code=$?
case "$code" in
  0) result="No infrastructure changes" ;;
  2)
    tofu -chdir=infra apply -input=false -no-color "$plan"
    result="Infrastructure changes applied"
    ;;
  *) exit "$code" ;;
esac
echo "$result" | tee -a "${GITHUB_STEP_SUMMARY:?}"
