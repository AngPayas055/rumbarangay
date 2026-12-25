#!/usr/bin/env bash
# Run on a local Linux Docker host from the repository root.
set -euo pipefail
test -f compose.yaml
export FRONTEND_HOST=localhost MULTIPLAYER_HOST=127.0.0.1 PUBLIC_BIND=127.0.0.1
export PROXY_MODE=tls RELEASE="check-$$"
work=$(mktemp -d)
export CERT_DIR="$work/certs" ACME_DIR="$work/acme"
pair="$CERT_DIR/live/rumbarangay"
export COMPOSE_PROJECT_NAME="rumcheck-$$"
dc() { docker compose --project-name "$COMPOSE_PROJECT_NAME" --env-file "$work/empty.env" "$@"; }
cleanup() {
  local result=$?
  set +e
  if (( result != 0 )); then
    # Capture before removal. Never upload environment files or TLS material.
    dc ps -a
    dc logs --no-color --tail 300 2>&1 |
      sed -E 's/\?[^ "]+/?[redacted]/g' |
      tee "${DEPLOY_LOG:-/dev/null}"
  fi
  dc down --remove-orphans --volumes || result=1
  rm -f "$pair/privkey.pem" "$pair/fullchain.pem" "$work/empty.env"
  rmdir "$pair" "$CERT_DIR/live" "$CERT_DIR" "$ACME_DIR" "$work" || result=1
  exit "$result"
}
touch "$work/empty.env"
mkdir -p "$pair" "$ACME_DIR"
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout "$pair/privkey.pem" -out "$pair/fullchain.pem"
PROXY_MODE=bootstrap dc config --quiet
dc config --quiet
export BUILD_SHA=$(git rev-parse HEAD)
export BUILD_NUMBER=${GITHUB_RUN_NUMBER:-1}
export BUILD_ENV=validation BUILD_TIMESTAMP=$(date -u +%FT%TZ)
if [[ ${REHEARSE_ROLLBACK:-0} == 1 ]]; then
  [[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/staging/rollback-rehearsal ]]
  export BUILD_ENV=staging RELEASE="$BUILD_SHA"
fi
dc build frontend backend
dc up -d --no-build --wait --wait-timeout 120
dc exec -T nginx nginx -t
dc ps
for service in frontend backend nginx; do
  id=$(dc ps -q "$service")
  health=$(docker inspect --format '{{.State.Health.Status}}' "$id")
  echo "$service health: $health"
  test "$health" = healthy
  if [[ "$service" != nginx ]]; then
    bindings=$(docker port "$id")
    network=$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$id")
    if [[ -n "$bindings" || "$network" = host ]]; then
      echo "$service must not expose host ports" >&2
      exit 1
    fi
  else
    docker inspect --format '{{json .NetworkSettings.Ports}}' "$id" | node -e '
      const assert = require("node:assert/strict");
      const ports = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
      const published = Object.keys(ports).filter(key => ports[key]?.length);
      assert.deepEqual(published.sort(), ["443/tcp", "80/tcp"]);
      for (const key of published)
        assert.deepEqual(ports[key], [{HostIp:"127.0.0.1", HostPort:key.split("/")[0]}]);
    '
  fi
done
export NODE_EXTRA_CA_CERTS="$pair/fullchain.pem" LOCAL_TEST_TLS=1
export GAME_URL=https://localhost LOBBY_URL=wss://127.0.0.1
test "$(curl -4sS -o /dev/null -w '%{redirect_url}' http://localhost/)" = "$GAME_URL/"
curl -4fsS --cacert "$NODE_EXTRA_CA_CERTS" "$GAME_URL/" -o /dev/null
curl -fsS --cacert "$NODE_EXTRA_CA_CERTS" https://127.0.0.1/health | grep -F '"ok":true'
PROBE_ENV="$BUILD_ENV" node deploy/probe.cjs "$GAME_URL" https://127.0.0.1 "$BUILD_SHA" "$BUILD_NUMBER"
if [[ ${REHEARSE_ROLLBACK:-0} == 1 ]]; then
  bash deploy/rehearse.sh
fi
node multiplayer-test.mjs
dc stop backend
curl -4fsS --cacert "$NODE_EXTRA_CA_CERTS" "$GAME_URL/" -o /dev/null
node circuits-test.mjs
