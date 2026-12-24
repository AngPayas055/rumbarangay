#!/usr/bin/env bash
# Run on a local Linux Docker host from the repository root.
set -euo pipefail
test -f compose.yaml
export FRONTEND_HOST=localhost MULTIPLAYER_HOST=127.0.0.1 PUBLIC_BIND=127.0.0.1
export PROXY_MODE=tls RELEASE=check
work=$(mktemp -d)
export CERT_DIR="$work/certs" ACME_DIR="$work/acme"
pair="$CERT_DIR/live/rumbarangay"
mkdir -p "$pair" "$ACME_DIR"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout "$pair/privkey.pem" -out "$pair/fullchain.pem"
dc() { docker compose --project-name "rumcheck-$$" --env-file /dev/null "$@"; }
cleanup() {
  dc down
  rm -f "$pair/privkey.pem" "$pair/fullchain.pem"
  rmdir "$pair" "$CERT_DIR/live" "$CERT_DIR" "$ACME_DIR" "$work"
}
trap cleanup EXIT
dc config --quiet
dc up -d --build --wait --wait-timeout 120
dc exec -T nginx nginx -t
dc ps
export NODE_EXTRA_CA_CERTS="$pair/fullchain.pem" LOCAL_TEST_TLS=1
export GAME_URL=https://localhost LOBBY_URL=wss://127.0.0.1
curl -4fsS --cacert "$NODE_EXTRA_CA_CERTS" "$GAME_URL/" -o /dev/null
curl -fsS --cacert "$NODE_EXTRA_CA_CERTS" https://127.0.0.1/health
node multiplayer-test.mjs
dc stop backend
curl -4fsS --cacert "$NODE_EXTRA_CA_CERTS" "$GAME_URL/" -o /dev/null
node circuits-test.mjs
