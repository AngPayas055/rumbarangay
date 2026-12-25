#!/usr/bin/env bash
# Run from the existing EC2 Compose directory, after loading the images.
set -euo pipefail
sha=$1
build=$2
play=$3
rooms=$4
[[ $sha =~ ^[0-9a-f]{40}$ && $build =~ ^[0-9]+$ ]]
exec 9>.release.lock
flock -n 9
dc() { docker compose --env-file .env.production "$@"; }
probe() {
  local attempt
  for attempt in 1 2 3; do
    if node "$probe_file" "https://$play" "https://$rooms" "$@"; then return 0; fi
    sleep 6
  done
  return 1
}
probe_file=${PROBE_FILE:-deploy/probe.cjs}
activate() {
  RELEASE=$1 dc up -d --no-build --pull never --no-deps --wait --wait-timeout 120 frontend backend
}
record() {
  printf '%s\n' "$1" > .active-release.tmp
  mv .active-release.tmp .active-release
}

test -s .env.production
dc config --quiet
probe
previous="previous-$sha-$build-$$"
for service in frontend backend; do
  image="rumbarangay-$service"
  docker image inspect "$image:$sha" >/dev/null
  id=$(dc ps -q "$service")
  test "$(docker inspect -f '{{.State.Health.Status}}' "$id")" = healthy
  docker tag "$(docker inspect -f '{{.Image}}' "$id")" "$image:$previous"
done
printf '%s\n' "$previous" > .previous-release
rollback() {
  trap - EXIT HUP INT TERM
  echo "Restoring $previous" >&2
  activate "$previous" && record "$previous" && probe || echo "ROLLBACK FAILED - inspect EC2 immediately" >&2
  exit 1
}
trap rollback EXIT
trap 'exit 1' HUP INT TERM
activate "$sha"
probe "$sha" "$build"
record "$sha"
trap - EXIT HUP INT TERM
echo "Activated $sha"
