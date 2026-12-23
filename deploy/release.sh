#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

image=fnifi-public
compose=(docker compose -f deploy/compose.yaml)
max_wait_seconds=7200
is_free="fetch('http://127.0.0.1:8787/rooms').then(async (response) => process.exit(response.ok && (await response.text()) !== '0' ? 1 : 0), () => process.exit(0))"
probe="import('/app/server/main.ts').then(() => fetch('http://127.0.0.1:8787/')).then(({ ok }) => process.exit(ok ? 0 : 1), () => process.exit(1))"

start() {
  "${compose[@]}" up -d --no-deps --wait --wait-timeout 60 game && "${compose[@]}" up -d --no-recreate tunnel
}

wait_until_free() {
  [ -n "$("${compose[@]}" ps -q --status running game)" ] || return 0
  until "${compose[@]}" exec -T game node -e "$is_free"; do
    if [ "$SECONDS" -gt "$max_wait_seconds" ]; then return 1; fi
    sleep 10
  done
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
  version=${1:-}
  [[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Usage: deploy/release.sh v1.2.3 [commit], or deploy/release.sh rollback" >&2; exit 1; }
  git fetch -q --tags origin main
  if git rev-parse -q --verify "refs/tags/$version" >/dev/null; then echo "$version is already released" >&2; exit 1; fi
  filter=(--status success)
  if [ -n "${2:-}" ]; then filter+=(--commit "$(git rev-parse --verify "$2^{commit}")"); fi
  read -r run commit < <(gh run list --workflow ci --branch main --event push "${filter[@]}" --limit 1 --json databaseId,headSha -q '.[] | "\(.databaseId) \(.headSha)"') || { echo "No green build on main" >&2; exit 1; }
  package=$(mktemp -d)
  trap 'rm -rf "$package"' EXIT
  gh run download "$run" --name game --dir "$package"
  docker build -q -f deploy/Dockerfile --label "fnifi-public=$commit" -t "$image:next" - < "$package/game.tar"
  docker run --rm --init --network none --read-only --cap-drop ALL --memory 512m --cpus 2 "$image:next" timeout 30 node -e "$probe" || { echo "$commit does not start, nothing was changed" >&2; exit 1; }
  wait_until_free || { echo "Someone is still playing, nothing was changed" >&2; exit 1; }
  if docker image inspect "$image:current" >/dev/null 2>&1; then docker tag "$image:current" "$image:previous"; fi
  docker tag "$image:next" "$image:current"
  docker rmi "$image:next" >/dev/null
  start || { echo "$commit did not start, going back to the previous version" >&2; swap; start; exit 1; }
  gh release create "$version" --target "$commit" --title "$version" --generate-notes
fi

docker image prune -f --filter label=fnifi-public >/dev/null
docker image inspect -f 'Running {{ index .Config.Labels "fnifi-public" }}' "$image:current"
"${compose[@]}" logs --no-log-prefix tunnel | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
