#!/usr/bin/env bash
# Disposable Linux runner only. No host ports, live DNS, or production certificate.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
cd "$(dirname "$0")"
work=$(mktemp -d)
chain="$work/live/rumbarangay-beta"
mkdir -p "$chain"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=beta.rumbarangay.com \
  -addext 'subjectAltName=DNS:beta.rumbarangay.com' \
  -keyout "$chain/privkey.pem" -out "$chain/fullchain.pem"
ln -s rumbarangay-beta "$work/live/rumbarangay"
sed -e 's/${FRONTEND_HOST}/play.invalid/g' -e 's/${MULTIPLAYER_HOST}/rooms.invalid/g' ../nginx/tls.template > "$work/default.conf"
cat ../nginx/common.inc acme.inc https.inc > "$work/common.inc"
net=rumbarangay-beta_ingress
cat > "$work/public.yaml" <<'PUBLIC'
services:
  beta-gate:
    command: [node, public.cjs]
    environment:
      BETA_TEST_MAIL: "1"
    volumes: !override
      - ./public.cjs:/app/backend/public.cjs:ro
    healthcheck:
      interval: 3s
      test: ["CMD","node","-e","fetch('http://127.0.0.1:8080/check').then(r=>process.exit(r.status===204?0:1))"]
PUBLIC
docker compose --env-file /dev/null -p rumbarangay-beta -f compose.yaml -f "$work/public.yaml" up -d --no-deps --pull never --no-build --wait --wait-timeout 60 beta-gate
docker run -d --name beta-proxy-test --network "$net" \
  -v "$work/live:/etc/letsencrypt/live:ro" \
  -v "$work/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$work/common.inc:/etc/nginx/rum/common.inc:ro" nginx:1.30-alpine
trap 'docker rm -f beta-proxy-test >/dev/null' EXIT
docker exec beta-proxy-test nginx -t
ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' beta-proxy-test)
[[ -n $ip ]]
pin=$(openssl x509 -in "$chain/fullchain.pem" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A)
NODE_EXTRA_CA_CERTS="$chain/fullchain.pem" node validate.mjs "$ip" "$pin"
