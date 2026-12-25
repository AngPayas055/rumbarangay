#!/usr/bin/env bash
# Only called inside the loopback-only stack created by check-local.sh.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/staging/rollback-rehearsal ]]
[[ $COMPOSE_PROJECT_NAME =~ ^rumcheck-[0-9]+$ && $PUBLIC_BIND == 127.0.0.1 ]]
[[ $FRONTEND_HOST == localhost && $MULTIPLAYER_HOST == 127.0.0.1 && $BUILD_ENV == staging ]]
root=$PWD
stage=$(mktemp -d "$RUNNER_TEMP/rehearsal.XXXXXXXX")
base=f37dc310b47708f6a44510a9654e985f35641142
git merge-base --is-ancestor "$base" HEAD
trap 'echo "Rehearsal failed near line $LINENO" >&2' ERR
candidate=$BUILD_SHA
base_build="1$BUILD_NUMBER"
[[ $candidate == "$(git rev-parse HEAD)" && $base != "$candidate" ]]
git archive "$base" | tar -xf - -C "$stage"
(
  cd "$stage"
  export BUILD_SHA="$base" RELEASE="$base" BUILD_NUMBER="$base_build"
  export BUILD_TIMESTAMP=$(date -u +%FT%TZ)
  docker compose build frontend backend
)

# Use the checkout's Compose project and TLS mounts with isolated release records.
export COMPOSE_FILE="$root/compose.yaml" PROBE_ENV=staging PROBE_FILE="$root/deploy/probe.cjs"
cd "$stage"
printf 'RELEASE=%s\n' "$candidate" > .env.production
dc() { docker compose --env-file .env.production "$@"; }
release() { bash "$root/deploy/release.sh" "$1" "$2" localhost 127.0.0.1; }
verify() {
  local sha=$1 build=$2 service id expected
  for service in frontend backend; do
    id=$(dc ps -q "$service")
    expected=$(docker image inspect -f '{{.Id}}' "rumbarangay-$service:$sha")
    test "$(docker inspect -f '{{.Image}}' "$id")" = "$expected"
    test "$(docker inspect -f '{{.State.Health.Status}}' "$id")" = healthy
    echo "$service $sha $expected healthy"
  done
  node "$PROBE_FILE" https://localhost https://127.0.0.1 "$sha" "$build"
  curl -4fsS --cacert "$NODE_EXTRA_CA_CERTS" https://localhost/version
  echo
}

proxy=$(dc ps -q nginx)
test -n "$proxy"
sha256sum .env.production "$CERT_DIR/live/rumbarangay/"*.pem > preserved
verify "$candidate" "$BUILD_NUMBER"
# Hold the actual host lock and confirm a second release cannot enter.
(
  flock -n 8
  if release "$base" "$base_build"; then exit 1; fi
) 8>.release.lock
test ! -e .previous-release
echo "Overlapping release blocked"

release "$base" "$base_build"
test "$(cat .active-release)" = "$base"
verify "$base" "$base_build"
for service in frontend backend; do
  docker inspect -f '{{.Image}}' "$(dc ps -q "$service")" > "$service.id"
done
echo "Working release activated and recorded"

# The real probe checks both endpoints and commit before comparing the build.
if release "$candidate" 999999999999999 2>&1 | tee rejected.log; then
  echo "Unexpected success for the wrong build" >&2
  exit 1
fi
grep -q '999999999999999' rejected.log
grep -q "Restoring previous-$candidate-" rejected.log
if grep -q 'ROLLBACK FAILED' rejected.log; then exit 1; fi
test "$(cat .active-release)" = "$(cat .previous-release)"
for service in frontend backend; do
  test "$(cat "$service.id")" = "$(docker inspect -f '{{.Image}}' "$(dc ps -q "$service")")"
done
test "$(dc ps -q nginx)" = "$proxy"
sha256sum -c preserved
verify "$base" "$base_build"
echo "PASS: wrong build rejected, exact images restored, proxy, environment and TLS preserved"
