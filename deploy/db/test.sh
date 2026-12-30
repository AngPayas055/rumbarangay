#!/usr/bin/env bash
# Disposable runner only. Never use the production environment or an AWS role.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $RUNNER_ENVIRONMENT == github-hosted ]]
[[ -z ${ACTIONS_ID_TOKEN_REQUEST_URL:-} ]]
root=$PWD
sandbox=$(mktemp -d "$RUNNER_TEMP/dbtest.XXXXXXXX")
git archive HEAD | tar -x -C "$sandbox"
cd "$sandbox"
ln -s "$root/node_modules" node_modules
export COMPOSE_PROJECT_NAME="dbtest-$$"
export AWS_ACCESS_KEY_ID=mock AWS_SECRET_ACCESS_KEY=mock AWS_EC2_METADATA_DISABLED=true
export AWS_DEFAULT_REGION=ap-southeast-1 AWS_PAGER=""
aws() { command aws --endpoint-url http://127.0.0.1:15000 "$@"; }
export -f aws
cat > .env.production <<EOF
FRONTEND_HOST=localhost
MULTIPLAYER_HOST=127.0.0.1
PUBLIC_BIND=127.0.0.1
PROXY_MODE=tls
CERT_DIR=$sandbox/certs
ACME_DIR=$sandbox/acme
RELEASE=baseline
RUM_DATABASE=1
ACCOUNTS_ENABLED=0
EOF
bash deploy/db/init.sh
source deploy/db/stack.sh
cleanup(){
  dc down --volumes --remove-orphans
  if [[ -n ${mock:-} ]]; then docker rm -f "$mock" >/dev/null; fi
}
trap cleanup EXIT
trap 'echo "Database rehearsal failed at line $LINENO" >&2' ERR
pair=certs/live/rumbarangay
mkdir -p "$pair" acme
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout "$pair/privkey.pem" -out "$pair/fullchain.pem" 2>/dev/null
export NODE_EXTRA_CA_CERTS="$PWD/$pair/fullchain.pem" PROBE_ENV=validation BUILD_ENV=validation
export PATH="/usr/local/bin:$PATH"
test "$(age-keygen --version)" = v1.4.0
age-keygen -pq -o "$sandbox/recovery.agekey" 2>/dev/null
age-keygen -y "$sandbox/recovery.agekey" > "$dbdir/recipient"
grep -q "^age1pq1" "$dbdir/recipient"
echo rum-test-archive > "$dbdir/bucket"
mock=$(docker run -d -p 127.0.0.1:15000:5000 motoserver/moto:5.1.11)
curl -fsS --retry 12 --retry-all-errors --retry-delay 2 http://127.0.0.1:15000/ >/dev/null
aws s3api create-bucket --bucket rum-test-archive --create-bucket-configuration LocationConstraint=ap-southeast-1
sql(){ dc exec -T postgres psql -X -U postgres -d rum -v ON_ERROR_STOP=1 -Atc "$1"; }
dc up -d --wait postgres
dc exec -T postgres psql -X -U postgres -d rum -v ON_ERROR_STOP=1 -1 < "$dbdir/roles.sql"
pgid=$(dc ps -q postgres)
test -z "$(docker port "$pgid")"
test "$(docker inspect -f '{{.HostConfig.Memory}}' "$pgid")" = 805306368
test "$(docker inspect -f '{{.HostConfig.NanoCpus}}' "$pgid")" = 750000000
test "$(docker network inspect -f '{{.Internal}}' "${COMPOSE_PROJECT_NAME}_data")" = true
test "$(sql 'SHOW shared_buffers')" = 128MB
echo "Private PostgreSQL 17 and resource limits verified"
export BUILD_SHA="$GITHUB_SHA" BUILD_TIMESTAMP=$(date -u +%FT%TZ)
build_pair(){ (cd "$root" && docker compose --env-file "$sandbox/.env.production" -f compose.yaml build frontend backend); }
BUILD_NUMBER=11 build_pair
dc up -d --no-build --wait frontend backend nginx
RELEASE="$GITHUB_SHA" BUILD_NUMBER=12 build_pair
release(){ bash deploy/release.sh "$1" "$2" localhost 127.0.0.1; }
original=$(dc ps -q backend)
# A failed backup must abort before the first schema write.
echo missing-test-bucket > "$dbdir/bucket"
if release "$GITHUB_SHA" 12; then exit 1; fi
test "$(sql "SELECT to_regclass('players') IS NULL")" = t
test "$(dc ps -q backend)" = "$original"
echo rum-test-archive > "$dbdir/bucket"
# Append a failing migration in a test-only image. Transaction must undo all DDL.
bad=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
mkdir fault
echo 'CREATE TABLE migration_fault(id int); SELECT 1/0;' > fault/007_fault.sql
printf 'FROM rumbarangay-backend:%s\nCOPY 007_fault.sql /app/backend/migrations/\n' "$GITHUB_SHA" > fault/Dockerfile
docker build -t "rumbarangay-backend:$bad" fault
if release "$bad" 12; then exit 1; fi
test "$(sql "SELECT to_regclass('migration_fault') IS NULL AND to_regclass('players') IS NULL")" = t
test "$(dc ps -q backend)" = "$original"
echo "Failed backup and failed migration left running apps and schema untouched"
release "$GITHUB_SHA" 12
test "$(sql 'SELECT count(*) FROM schema_versions')" = 6
test "$(sql 'SELECT count(*) FROM players')" = 0
dc exec -T backend node -e 'if(process.env.ACCOUNTS_ENABLED!=="0"||process.env.DATABASE_URL||process.env.SMTP_URL)process.exit(1)'
dc exec -T backend sh -c 'echo sentinel > outbox/marker'
test "$(curl -fsS --cacert "$NODE_EXTRA_CA_CERTS" https://127.0.0.1/account/me)" = '{"enabled":false}'
sql "INSERT INTO players(username,email,password_hash) VALUES ('backup_probe','probe@example.invalid','disabled')"
age-keygen -pq=false -o legacy.key 2>/dev/null
age-keygen -y legacy.key > "$dbdir/recipient"
if bash deploy/db/backup.sh; then exit 1; fi
age-keygen -y recovery.agekey | sed 's/$/\r/' > "$dbdir/recipient"
backup=$(bash deploy/db/backup.sh)
prefix=${backup##* }
bash deploy/db/restore.sh rum-test-archive "$prefix" recovery.agekey restored
test "$(cat restored/outbox/marker)" = sentinel
dc exec -T postgres pg_restore --data-only -t players -f - < restored/recovered.dump | grep 'backup_probe' >/dev/null
echo "Post-quantum encrypted database and outbox restore passed against isolated S3 emulator"
# Switch back to baseline with an intentionally wrong expected version.
before=$(docker inspect -f '{{.Image}}' "$(dc ps -q backend)")
wrong=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
for svc in frontend backend; do docker tag "rumbarangay-$svc:baseline" "rumbarangay-$svc:$wrong"; done
if release "$wrong" 9999; then exit 1; fi
dc exec -T backend node -e 'if(process.env.ACCOUNTS_ENABLED!=="0"||process.env.DATABASE_URL||process.env.SMTP_URL)process.exit(1)'
test "$(curl -fsS --cacert "$NODE_EXTRA_CA_CERTS" https://127.0.0.1/account/me)" = '{"enabled":false}'
test "$(cat .active-release)" = "$(cat .previous-release)"
test "$(docker inspect -f '{{.Image}}' "$(dc ps -q backend)")" = "$before"
test "$(dc ps -q postgres)" = "$pgid"
test "$(sql 'SELECT count(*) FROM players')" = 1
dc exec -T backend grep -q sentinel outbox/marker
dc stop postgres
node deploy/probe.cjs https://localhost https://127.0.0.1 "$GITHUB_SHA" 12
echo "Rollback preserved data and queue. Guest HTTPS and WSS passed with PostgreSQL stopped."
