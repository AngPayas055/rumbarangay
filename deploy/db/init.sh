#!/usr/bin/env bash
# Only run once per new PostgreSQL volume. Never rotate credentials implicitly.
set -euo pipefail
umask 077
test -f compose.postgres.yaml
dir=.env.production.db
mkdir "$dir"
mkdir "$dir/outbox"
# The image runs as node (UID 1000). Allow CI hosts with a different UID.
if [[ $(id -u) != 1000 ]]; then
  sudo chown 1000:1000 "$dir/outbox"
fi
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" > "$dir/admin.env"
for role in migrate runtime; do
  password=$(openssl rand -hex 32)
  printf 'DATABASE_URL=postgres://rum_%s:%s@postgres:5432/rum\n' "$role" "$password" > "$dir/$role.env"
  printf "CREATE ROLE rum_%s LOGIN PASSWORD '%s' CONNECTION LIMIT %s;\n" \
    "$role" "$password" "$([[ $role == runtime ]] && echo 12 || echo 2)" >> "$dir/roles.sql"
done
cat >> "$dir/roles.sql" <<'SQL'
REVOKE ALL ON DATABASE rum FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE rum TO rum_migrate, rum_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO rum_migrate;
GRANT USAGE ON SCHEMA public TO rum_runtime;
ALTER ROLE rum_runtime SET statement_timeout = '5s';
ALTER ROLE rum_migrate SET lock_timeout = '3s';
SQL
