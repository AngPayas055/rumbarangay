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
export BETA_TEST_PASSWORD=$(openssl rand -hex 24)
test -n "$BETA_TEST_PASSWORD"
hash=$(printf '%s\n' "$BETA_TEST_PASSWORD" | openssl passwd -6 -stdin)
printf 'qa:%s\n' "$hash" > "$work/rum-beta.htpasswd"
chmod 644 "$work/rum-beta.htpasswd"
net=rumbarangay-beta_ingress
docker run -d --name beta-proxy-test --network "$net" \
  -v "$work/live:/etc/letsencrypt/live:ro" \
  -v "$work/rum-beta.htpasswd:/etc/letsencrypt/rum-beta.htpasswd:ro" \
  -v "$work/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$work/common.inc:/etc/nginx/rum/common.inc:ro" nginx:1.30-alpine
trap 'docker rm -f beta-proxy-test >/dev/null' EXIT
docker exec beta-proxy-test nginx -t
ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' beta-proxy-test)
[[ -n $ip ]]
pin=$(openssl x509 -in "$chain/fullchain.pem" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A)
NODE_EXTRA_CA_CERTS="$chain/fullchain.pem" node validate.mjs "$ip" "$pin"
