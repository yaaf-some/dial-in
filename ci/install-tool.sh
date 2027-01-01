#!/usr/bin/env bash
# Puts a pinned tool on the PATH: install-tool.sh tofu|trivy|gitleaks
# The binary is copied out of the project's own image, and Docker checks the digest. No
# third-party action is involved: in March 2026 the tags of trivy-action and setup-trivy,
# and Trivy v0.69.4 to v0.69.6, were replaced with malware (GHSA-69fq-xp46-6x23).
# Dependabot does not read this file, so these pins are raised by hand.
set -euo pipefail

case "$1" in
  tofu)
    image=ghcr.io/opentofu/opentofu:1.13.14@sha256:ed9dfb73fcce0b08e68c94c1584287b7b8a089c8a29be2d6330c4f6e2bee4ce8
    path=/usr/local/bin/tofu
    ;;
  trivy)
    image=ghcr.io/aquasecurity/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36
    path=/usr/local/bin/trivy
    ;;
  gitleaks)
    image=ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f
    path=/usr/bin/gitleaks
    ;;
  *)
    echo "usage: install-tool.sh tofu|trivy|gitleaks" >&2
    exit 2
    ;;
esac

bin=${RUNNER_TEMP:?}/bin
mkdir -p "$bin"
docker pull --quiet "$image"
# Created, never started: only the file is wanted.
container=$(docker create "$image" none)
docker cp --quiet "$container:$path" "$bin/$1"
docker rm "$container" >/dev/null
echo "$bin" >>"${GITHUB_PATH:?}"
