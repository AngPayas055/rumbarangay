#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $PWD == /opt/rum-beta && $1 =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+-[a-f0-9]{64}$ ]]
target=/var/lib/rum-beta/snapshots/$1
mkdir "$target"
# Empty queue is mandatory. Refuse to upgrade if any late result arrived.
docker run --rm --network none --read-only --pull never --cap-drop ALL --memory 64m --cpus .1 --pids-limit 16 -v rumbarangay-beta_outbox:/q:ro --entrypoint sh rum-beta-rooms:fc2ae7a9579098a6840f7926929bdcb15c297471-52048273516-1 -ec 'test -z "$(ls -A /q)"'
db=rumbarangay-beta-beta-db-1
image=$(docker inspect -f '{{.Image}}' "$db")
[[ $image =~ ^sha256:[a-f0-9]{64}$ ]]
key=$(mktemp -d)/verify
# age 1.4 defaults to hybrid keys. Match the existing classic beta recipient.
key_flags=()
if grep -Eq '^age1[0-9a-z]{58}$' /opt/rum-beta/beta-recipient.txt && [[ $(age-keygen --help 2>&1) == *-pq* ]]; then
  key_flags=(-pq=false)
fi
age-keygen "${key_flags[@]}" -o "$key" 2>/dev/null
ephemeral=$(age-keygen -y "$key")
counts='select (select count(*) from players),(select count(*) from races),(select count(*) from race_results),(select count(*) from sessions),(select count(*) from account_tokens),(select count(*) from schema_versions)'
sourceCounts=$(docker exec "$db" psql -XAt -U postgres -d rum_beta -v ON_ERROR_STOP=1 -c "$counts")
docker exec "$db" pg_dump -U postgres -d rum_beta -Fc --no-owner --no-acl | age -R /opt/rum-beta/beta-recipient.txt -r "$ephemeral" -o "$target/database.age"
# No host port, persistent volume, production identity or external connectivity.
cid=$(docker run -d --rm --network none --pull never --cpus .3 --memory 320m --memory-swap 320m --pids-limit 80 --tmpfs /var/lib/postgresql/data:rw,size=160m --tmpfs /var/run/postgresql:rw,size=4m -e POSTGRES_HOST_AUTH_METHOD=trust "$image" postgres -c listen_addresses= -c shared_buffers=16MB)
[[ $cid =~ ^[a-f0-9]{64}$ ]]
trap 'docker stop -t 15 "$cid" >/dev/null' EXIT
for i in {1..45}; do
  if docker exec "$cid" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -U postgres' >/dev/null 2>&1; then break; fi
  sleep 1
done
age -d -i "$key" "$target/database.age" | docker exec -i "$cid" pg_restore --single-transaction --no-owner --no-acl --exit-on-error -U postgres -d postgres
[[ $(docker exec "$cid" psql -XAt -U postgres -d postgres -v ON_ERROR_STOP=1 -c "$counts") == "$sourceCounts" ]]
docker exec "$db" psql -XAt -U postgres -d rum_beta -v ON_ERROR_STOP=1 -c 'select name,checksum from schema_versions order by name' > "$target/schema"
docker exec "$cid" psql -XAt -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'select name,checksum from schema_versions order by name' | cmp - "$target/schema"
unlink "$key"
(cd "$target" && sha256sum database.age > complete)
