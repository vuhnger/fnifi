#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

image=fnifi-public
compose=(docker compose -f deploy/compose.yaml)

start() {
  "${compose[@]}" up -d --no-deps --wait --wait-timeout 60 game && "${compose[@]}" up -d --no-recreate tunnel
}

swap() {
  docker tag "$image:previous" "$image:swap"
  docker tag "$image:current" "$image:previous"
  docker tag "$image:swap" "$image:current"
  docker rmi "$image:swap" >/dev/null
}

if [ "${1:-}" = rollback ]; then
  swap
  start
else
  git fetch -q origin main
  green=$(gh run list --workflow ci --branch main --event push --status success --limit 1 --json headSha -q '.[0].headSha')
  commit=$(git rev-parse --verify "${1:-$green}^{commit}")
  git merge-base --is-ancestor "$commit" origin/main || { echo "$commit is not on main" >&2; exit 1; }
  git archive "$commit" | docker build -q -f deploy/Dockerfile --label "commit=$commit" -t "$image:next" -
  if docker image inspect "$image:current" >/dev/null 2>&1; then docker tag "$image:current" "$image:previous"; fi
  docker tag "$image:next" "$image:current"
  docker rmi "$image:next" >/dev/null
  start || { swap; start; echo "$commit did not start, the previous version is back" >&2; exit 1; }
fi

docker image inspect -f 'Running {{ index .Config.Labels "commit" }}' "$image:current"
"${compose[@]}" logs --no-log-prefix tunnel | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
