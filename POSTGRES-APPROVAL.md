# PostgreSQL installation approval sheet

Phase A approved. After the operator changed the hop limit, a fresh token PUT returned HTTP 200 with IP TTL 1 on ens5. Tokenless metadata returned HTTP 401. STS confirmed the instance role. The SSM agent was active with established HTTPS connections. Reviewers confirmed approvals paused and no queued or running deployment. Live Compose accepted the overlay with env file resolution deferred. Only target postgres with --no-deps and --no-recreate.

Temporary Phase A exception only. The operator verified one encrypted offline USB copy and retains the protected original in VeraCrypt on the PC. Require a second verified independent offline copy before enabling player accounts or relying on production backups. Phase B remains unapproved.

No release, migration, account activation, IAM, firewall or AWS infrastructure changes. Use with POSTGRES.md at feature/production-postgres commit 97a50a30cc73db986a4d56898afcc100ed7ebc11. Keep production approvals paused through setup and until a separately reviewed managed release. The current release driver predates the database gates.

## Read-only inspection

The pinned SSH host matched the expected production instance. Windows has no configured SSM SSH alias. The commands below use that existing direct SSH route with host key checking. Stop if the route changes. Verify IMDSv2 required and hop limit 1 in EC2 before installation. EBS encryption and bucket controls rely on the operator's validation.

Ubuntu x86-64 UID 1000, sudo, non-root Compose 5.8.1 with --wait (different from documented v2), Node 22.24.0, colyseus.js, flock, curl, tar, openssl and AWS CLI 2.44.8 with IfNoneMatch present. STS returned the expected instance role. 2994 MiB available, no swap, 22 GiB free on the shared root disk. No volumes, data network, 5432 listener, backup timer or age on PATH. Three healthy services. Flags absent in mode 600 env, no account flag in running backend. Active source has no backend ACCOUNTS_ENABLED references.

Live checkout 58fad308 differs from running images. Its compose.yaml matches that older commit, missing only build metadata arguments. All nginx files match the candidate. Leave them intact. Stage the missing probe too. No application restart. PostgreSQL alone joins the internal data network at this stage.

## A. Completed on 2026-12-25. Do not rerun

PostgreSQL 17.12 healthy, both restricted TCP logins verified, zero application tables, no published port, internal network with one member. Game IDs, start times and health matched the before file. Accounts disabled. The persistent outbox is prepared for a later approved backend release. No backup service or timer installed. The public recipient came from the operator's separate Windows copy and matched the approved hash at both ends.

Phase B is pending separate approval and credential escrow. In a fresh Git Bash session use the remote function below and set stage from the private installation record for the existing private staging directory. Do not repeat bootstrap. Keep roles.sql and env.before protected until their respective cleanup steps.

Historical bootstrap for a fresh host only. For later operations use only the connection helper and privately supplied values. See [credential escrow](POSTGRES-ESCROW.md) before any cleanup.

```bash
set -euo pipefail
sha=97a50a30cc73db986a4d56898afcc100ed7ebc11
test "$(git branch --show-current)" = feature/production-postgres
test "$(git rev-parse HEAD)" = "$sha"
remote() {
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -i "${LOGIN_KEY:?}" "ubuntu@${EC2_HOST:?}" "$@"
}
recipient=${PUBLIC_RECIPIENT:?}
hash=${RECIPIENT_SHA256:?}
echo "$hash  $recipient" | sha256sum -c -
[[ ${INSTANCE_ID:?} =~ ^i-[a-f0-9]{17}$ && $hash =~ ^[a-f0-9]{64}$ && ${BACKUP_BUCKET:?} =~ ^[a-z0-9.-]+$ ]]
test "$(remote 'cat /var/lib/cloud/data/instance-id')" = "$INSTANCE_ID"
stage=$(remote 'mktemp -d /home/ubuntu/pg-stage.XXXXXXXX')
[[ $stage =~ ^/home/ubuntu/pg-stage\.[A-Za-z0-9]{8}$ ]]
echo "$stage"
git -c core.autocrlf=false archive "$sha" compose.postgres.yaml compose.account-mail.yaml deploy/db deploy/probe.cjs backend/migrations | remote "tar -xf - -C $stage"
remote "cat > $stage/recipient" < "$recipient"
remote "bash -se -- $stage $hash $BACKUP_BUCKET" <<'HOST'
set -euo pipefail
umask 077
cd /home/ubuntu/rumbarangay
test "$(id -u)" = 1000
exec 9<>.release.lock
flock -n 9
test "$(git hash-object compose.yaml)" = 7bd4c613b512bf6a8263ef0d0b7a446a2bcc1ace
active=68416d05d7c4c7e62b52d52e3c0173a2d67d519e
previous=previous-$active-9-228082
test "$(cat .active-release)" = "$active"
test "$(cat .previous-release)" = "$previous"
for app in frontend backend; do
  docker image inspect "rumbarangay-$app:$previous" >/dev/null
  test "$(docker inspect -f '{{.Config.Image}}' rumbarangay-$app-1)" = "rumbarangay-$app:$active"
done
games() {
  docker inspect -f '{{.Id}} {{.State.StartedAt}} {{.State.Health.Status}} {{index .Config.Labels "com.docker.compose.project"}}' rumbarangay-{frontend,backend,nginx}-1
}
games > "$1/before"
test "$(grep -c ' healthy rumbarangay$' "$1/before")" = 3
test "$(docker compose --env-file .env.production config --services | sort | xargs)" = 'backend frontend nginx'
test "$(docker volume ls -q)" = ''
networks=$(docker network ls --format '{{.Name}}')
! grep -qx rumbarangay_data <<< "$networks" || exit 1
test "$(stat -c %a .env.production)" = 600
if grep -Eq '^[[:space:]]*(export[[:space:]]+)?(RUM_DATABASE|ACCOUNTS_ENABLED)[[:space:]]*=' .env.production; then exit 1; fi
for p in .env.production.db compose.postgres.yaml compose.account-mail.yaml deploy/db deploy/probe.cjs backend/migrations /etc/systemd/system/rum-backup.{service,timer} /usr/local/bin/age{,-keygen}; do
  [[ ! -e $p && ! -L $p ]]
done
echo "$2  $1/recipient" | sha256sum -c -
sed 's/\r$//' "$1/recipient" | grep -qxE 'age1pq1[a-z0-9]+'
docker pull postgres:17-alpine
bash "$1/deploy/db/install-age.sh"
cp -p .env.production "$1/env.before"
for p in compose.postgres.yaml compose.account-mail.yaml deploy/db deploy/probe.cjs backend/migrations; do
  cp -a "$1/$p" "$p"
done
printf '\nRUM_DATABASE=1\nACCOUNTS_ENABLED=0\n' >> .env.production
bash deploy/db/init.sh
source deploy/db/stack.sh
install -m600 "$1/recipient" "$dbdir/recipient"
echo "$3" > "$dbdir/bucket"
dc config --quiet
dc config --format json | node -e '
const c=JSON.parse(require("fs").readFileSync(0,"utf8")), p=c.services.postgres
if(c.name!=="rumbarangay" || c.volumes.pg17.name!=="rumbarangay_pg17" ||
 !c.networks.data.internal || Object.keys(p.networks).join()!=="data" ||
 p.ports?.length || c.services.backend.environment.ACCOUNTS_ENABLED!=="0") process.exit(1)'
dc up -d --no-build --no-deps --no-recreate --pull never --wait --wait-timeout 150 postgres
id=$(dc ps -q postgres)
test -n "$id"
ports=$(docker port "$id")
test -z "$ports"
test "$(docker network inspect -f '{{.Internal}} {{len .Containers}}' rumbarangay_data)" = 'true 1'
dc exec -T postgres psql -X -U postgres -d rum -v ON_ERROR_STOP=1 -1 < "$dbdir/roles.sql"
dc exec -T postgres psql -X -U postgres -d rum -c 'SHOW data_checksums' -c 'SHOW password_encryption'
games | cmp - "$1/before"
HOST
```

Expect on and scram-sha-256. Escrow role credentials separately using the approved secure process. Keep the staging path private because env.before contains production configuration. On any failure stop, keep approvals paused, inspect state and never rerun init or delete volumes. If the new database causes pressure, stop only that service using the following in the host project directory after confirming its identity.

```bash
set -euo pipefail
source deploy/db/stack.sh
flock -n .release.lock docker compose --env-file .env.production "${files[@]}" stop postgres
```

## B. Proposed first backup and timer

Only after explicit Phase B approval and verified escrow cleanup, define remote as above and set stage to the original private staging path. The service acquires its own lock. Confirm the completed prefix in the journal and verify all three files with the Windows drill before enabling the timer.

```bash
remote 'bash -se' <<'HOST'
set -euo pipefail
cd /home/ubuntu/rumbarangay
source deploy/db/stack.sh
grep -qx ACCOUNTS_ENABLED=0 .env.production
test ! -e "$dbdir/approved"
test ! -e "$dbdir/roles.sql"
sudo install -m644 deploy/db/rum-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start rum-backup.service
sudo journalctl -u rum-backup.service -n 15 --no-pager
HOST
```

After verification in Windows, run separately.

```bash
[[ $stage =~ ^/home/ubuntu/pg-stage\.[A-Za-z0-9]{8}$ ]] || exit 1
remote "bash -se -- $stage" <<'HOST'
set -euo pipefail
cd /home/ubuntu/rumbarangay
docker inspect -f '{{.Id}} {{.State.StartedAt}} {{.State.Health.Status}} {{index .Config.Labels "com.docker.compose.project"}}' rumbarangay-{frontend,backend,nginx}-1 | cmp - "$1/before"
sudo systemctl enable --now rum-backup.timer
systemctl list-timers rum-backup.timer
rm -- "$1/env.before"
HOST
```

Keep release tags, certificates, app images and deployment controls unchanged. Leave the remaining staging files for review. If scheduling fails, inspect the service and timer logs. Never prune or run compose down. Follow POSTGRES.md for monitoring and later release gates. Repeat recovery after migrations before activation.
