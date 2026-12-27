#!/usr/bin/env bash
# Invoked only in the isolated Actions rehearsal or by host.sh under both locks.
set -euo pipefail
cd "$(dirname "$0")"
export BETA_TAG=${2:?tag}
[[ $BETA_TAG =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]]
dc() { docker compose --env-file /dev/null -p rumbarangay-beta -f compose.yaml "$@"; }
dc config --quiet
case "$1" in
  stop) dc stop beta-gate beta-rooms beta-web; dc stop beta-mail beta-db; exit ;;
  deploy|rollback) ;;
  *) exit 2 ;;
esac
for image in web rooms; do docker image inspect "rum-beta-$image:$BETA_TAG" >/dev/null; done
dc up -d --no-build --wait --wait-timeout 100 beta-db beta-mail
# Initialize roles transactionally on an empty staging cluster only.
sql() { dc exec -T beta-db psql -X -qAt -U postgres -d rum_beta -v ON_ERROR_STOP=1 "$@"; }
count=$(sql -c "SELECT count(*) FROM pg_roles WHERE rolname IN ('rum_migrate','rum_runtime')")
if [[ $count == 0 && $1 == deploy ]]; then
  sql -1 < private/roles.sql
else
  [[ $count == 2 ]]
fi
# The migration task consumes the rooms budget only while rooms are stopped.
dc stop beta-gate beta-rooms beta-web
if [[ $1 == deploy ]]; then dc run --rm --no-deps beta-migrate; fi
dc run --rm --no-deps beta-rooms node dist/backend/db-check.js
dc up -d --no-build --wait --wait-timeout 120 beta-gate beta-web beta-rooms
dc exec -T beta-rooms node -e '
const check = require("node:assert/strict")
;(async () => {
  const v = await (await fetch("http://127.0.0.1:2567/version")).json()
  check.equal(v.environment,"beta")
  check.equal(v.commit,process.argv[1])
  check.equal(process.env.SMTP_URL,"smtp://beta-mail:1025")
  await require("nodemailer").createTransport(process.env.SMTP_URL).verify()
})().catch(()=>process.exit(1))' "${BETA_TAG%%-*}"
