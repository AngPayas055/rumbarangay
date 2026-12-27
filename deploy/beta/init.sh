#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
# mkdir intentionally fails on a second invocation. Never rotate an existing volume.
mkdir private
admin=$(openssl rand -hex 32)
[[ ${#admin} == 64 ]]
printf 'POSTGRES_PASSWORD=%s\n' "$admin" > private/admin.env
for role in migrate runtime; do
  secret=$(openssl rand -hex 32)
  [[ ${#secret} == 64 ]]
  limit=2
  if [[ $role == runtime ]]; then limit=12; fi
  printf 'DATABASE_URL=postgres://rum_%s:%s@beta-db:5432/rum_beta\n' "$role" "$secret" > "private/$role.env"
  printf "CREATE ROLE rum_%s LOGIN PASSWORD '%s' CONNECTION LIMIT %s;\n" "$role" "$secret" "$limit" >> private/roles.sql
done
cat >> private/roles.sql <<'SQL'
REVOKE ALL ON DATABASE rum_beta FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE rum_beta TO rum_migrate, rum_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO rum_migrate;
GRANT USAGE ON SCHEMA public TO rum_runtime;
ALTER ROLE rum_runtime SET statement_timeout = '5s';
ALTER ROLE rum_migrate SET lock_timeout = '3s';
SQL
