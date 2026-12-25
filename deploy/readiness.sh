#!/usr/bin/env bash
# Read-only checks. Never run the game probe here (it creates a room).
set -eu
test "$(id -un)" = ubuntu
echo "SSM SSH and host verification passed"
cd /home/ubuntu/rumbarangay
test -r compose.yaml && test -r .env.production || exit 1
git rev-parse --short HEAD
ready=0
check() {
  local label=$1
  shift
  if "$@" >/dev/null 2>&1; then
    echo "$label OK"
  else
    echo "$label unavailable"
    ready=1
  fi
}
check "Node 22" node -e 'process.exit(Number(process.versions.node.split(".")[0] !== "22"))'
check npm command -v npm
check "Colyseus client" node -e 'require.resolve("colyseus.js")'
check flock command -v flock
check "Docker without sudo" docker info
compose_images() {
  local images
  images=$(RELEASE=readiness docker compose --env-file .env.production config --images) || return 1
  grep -Fxq rumbarangay-frontend:readiness <<< "$images" &&
    grep -Fxq rumbarangay-backend:readiness <<< "$images"
}
check "Compose release image mapping" compose_images
check "Writable deployment directory" test -w .
exit "$ready"
