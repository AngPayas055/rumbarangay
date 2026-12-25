#!/usr/bin/env bash
# Recovery workstation only. No connection to a running application database.
set -euo pipefail
umask 077
export PATH="/usr/local/bin:$PATH"
test "$(age --version)" = v1.4.0
bucket=$1
prefix=$2
identity=$3
target=$4
[[ $prefix =~ ^rumbarangay/[0-9]{8}T[0-9]{6}Z-[a-f0-9]{16}$ ]]
test -r "$identity"
mkdir -m 700 "$target"
container="rum-restore-$(openssl rand -hex 6)"
export AWS_DEFAULT_REGION=ap-southeast-1 AWS_PAGER=""
for name in complete database.age queue.age; do
  aws s3api get-object --bucket "$bucket" --key "$prefix/$name" "$target/$name" >/dev/null
done
(cd "$target" && sha256sum database.age queue.age | cmp - complete)
# No ports, no network, random password and a new isolated volume.
POSTGRES_PASSWORD=$(openssl rand -hex 32) docker run -d --name "$container" \
  --network none -e POSTGRES_PASSWORD -e POSTGRES_DB=rum postgres:17-alpine >/dev/null
trap 'docker rm -fv "$container" >/dev/null' EXIT
pg() { docker exec -i "$container" "$@"; }
for i in {1..60}; do
  if pg pg_isready -h 127.0.0.1 -U postgres -d rum >/dev/null; then break; fi
  sleep 1
done
pg pg_isready -h 127.0.0.1 -U postgres -d rum
age -d -i "$identity" "$target/database.age" | pg pg_restore -U postgres -d rum \
  --no-owner --no-privileges --single-transaction --exit-on-error
pg psql -X -v ON_ERROR_STOP=1 -U postgres -d rum <<'SQL'
DO $recovery$
BEGIN
  IF to_regclass('public.sessions') IS NOT NULL THEN
    TRUNCATE sessions, account_tokens;
  END IF;
END
$recovery$;
SELECT count(*) AS restored_tables FROM pg_tables WHERE schemaname='public';
SQL
mkdir "$target/outbox"
age -d -i "$identity" "$target/queue.age" | tar --no-same-owner -xf - -C "$target/outbox"
# Re-export without old credentials or active sessions for a separate cutover.
pg pg_dump -U postgres -d rum --no-owner --no-acl -Fc > "$target/recovered.dump"
echo "Restore drill passed. Keep $target on encrypted storage."
