#!/usr/bin/env bash
set -euo pipefail
# This test deliberately interrupts its own isolated database.
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/feature/player-accounts ]]
export COMPOSE_PROJECT_NAME="accounttest-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
export BUILD_SHA="$GITHUB_SHA"
node scripts/accounts-env.mjs
dc() { docker compose -f compose.accounts.yaml --env-file .env.accounts "$@"; }
sql() { dc exec -T postgres psql -X -v ON_ERROR_STOP=1 -U rum -d rum -Atc "$1"; }
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000 &
web=$!
cleanup() {
  kill "$web" || true
  dc down --volumes
}
trap cleanup EXIT
dc up --build --wait --wait-timeout 150 -d
test -z "$(docker port "$(dc ps -q postgres)")"
dc exec -T backend node dist/backend/migrate.js
dc exec -T -e ACCOUNT_TESTS=1 backend node --test --test-concurrency=1 dist/backend/accounts.test.js dist/backend/economy.test.js
node accounts-test.mjs
test "$(sql 'select count(*) from race_results')" = 2
test "$(sql 'select count(*) from players')" = 1
test "$(sql 'select count(*) from schema_versions')" = 10
player=$(sql 'select id from players')
dc stop postgres
# Queue two independent, completed runs in the same room while offline.
dc exec -T -e TEST_PLAYER="$player" backend node <<'NODE'
const {startRecording}=require("./dist/backend/history");
const lobby={circuit:"highland",players:[{},{}]};
const ids=new Map([["driver",{playerId:process.env.TEST_PLAYER}]]);
for(const timeMs of [322001,311000])startRecording(lobby,ids)([
  {id:"driver",nickname:"Player",position:1,timeMs},
  {id:"guest",nickname:"Guest",position:2,timeMs:341004}
]);
NODE
dc exec -T backend node -e 'if(require("fs").readdirSync("outbox").length!==2)process.exit(1)'
dc stop backend
dc up -d --wait --force-recreate
for i in {1..20}; do
  if [[ $(sql 'select count(*) from race_results') == 4 ]]; then break; fi
  sleep 1
done
test "$(sql 'select count(*) from race_results')" = 4
test "$(sql 'select count(distinct race_id) from race_results')" = 4
test "$(sql 'select count(distinct player_id) from race_results')" = 1
test "$(sql 'select min(time_ms) from race_results')" = 311000
dc exec -T backend node -e 'if(require("fs").readdirSync("outbox").length)process.exit(1)'
echo "PostgreSQL restart, durable recovery, guest exclusion and distinct rematches passed"
dc exec -T postgres pg_dump -U rum -d rum -Fc -f /tmp/players.dump
dc exec -T postgres createdb -U rum rum_restore
dc exec -T postgres pg_restore -U rum -d rum_restore --exit-on-error --no-owner /tmp/players.dump
test "$(dc exec -T postgres psql -X -U rum -d rum_restore -Atc 'select count(*) from race_results')" = 4
echo "Backup restored into a separate database"
dc stop backend
GAME_URL=http://127.0.0.1:3000 node race-completion-test.mjs
