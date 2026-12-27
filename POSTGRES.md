# Single-host PostgreSQL 17 operations

Plan only. All AWS and host steps require separate approval. Keep ACCOUNTS_ENABLED=0 throughout infrastructure setup. Never run deploy/db/test.sh on EC2. The GitHub rehearsal uses disposable Docker volumes, synthetic credentials and a loopback S3 emulator.

## 1. Prepare recovery access first

Use ap-southeast-1. After approval, generate the recovery key once on a trusted Windows PC in an encrypted offline directory outside the repo and cloud sync. [age v1.4.0](https://github.com/FiloSottile/age/releases/tag/v1.4.0) defaults to [post-quantum keys](https://age-encryption.org/age-keygen.1). Select this explicitly. Run in PowerShell.

```powershell
$ErrorActionPreference = 'Stop'
if ((age --version) -ne 'v1.4.0' -or (age-keygen --version) -ne 'v1.4.0') { throw 'Require age v1.4.0' }
age-keygen -pq -o .\rum.agekey
if ($LASTEXITCODE -ne 0) { throw 'Key generation failed' }
$recipient = age-keygen -y .\rum.agekey
if ($LASTEXITCODE -ne 0 -or $recipient -cnotmatch '^age1pq1[a-z0-9]+$') { throw 'Check identity' }
Set-Content -LiteralPath .\recipient -Value $recipient -Encoding ascii
Get-FileHash .\recipient -Algorithm SHA256
```

Escrow rum.agekey in two separate encrypted offline locations. Never paste the identity into chat, GitHub, EC2 or logs. Test both copies with the restore drill. Transfer only the long public recipient file intact via SSM SSH after host initialization. Compare its SHA-256 on EC2 with the Windows output. ASCII CRLF is supported. New backups reject legacy recipients. Retain prior identities for older archives until their retention period ends.

On both Ubuntu x86-64 hosts (EC2 and isolated recovery), run bash deploy/db/install-age.sh from the reviewed checkout with curl, tar, coreutils and sudo. It checks the pinned [Linux archive digest](https://api.github.com/repos/FiloSottile/age/releases/tags/v1.4.0) before extraction, verifies both versions and compares installed bytes under /usr/local/bin. Stop on any error. Review the upstream digest and update all version checks together before a future upgrade.

In S3 create a globally unique general purpose bucket in Singapore. Keep all public access blocked, bucket owner enforced, [versioning](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html) enabled and default SSE-S3 encryption. Deny insecure transport in the bucket policy. Set a [lifecycle rule](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html) for rumbarangay/ expiring current versions after 30 days and noncurrent versions after 30 additional days. Budget for both. No public bucket URL is needed.

IAM > Roles > existing EC2 instance profile role > Add permissions > Create inline policy > JSON. Replace BUCKET with the bucket name. Keep SSM access. Check that no broader S3 permissions apply. Leave GitHub OIDC permissions unchanged.

```json
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"s3:PutObject","Resource":"arn:aws:s3:::BUCKET/rumbarangay/*"}]}
```

Give a separate MFA-protected recovery operator s3:ListBucket and s3:ListBucketVersions on the bucket ARN and s3:GetObject and s3:GetObjectVersion on the same object prefix. Enable IMDSv2 with hop limit 1 after checking other host workloads. Allow outbound HTTPS to S3 from the host. Keep inbound rules unchanged. Never publish port 5432. Verify Docker storage and /home are on encrypted EBS before proceeding.

## 2. Stage host files

Pause release approvals. Use the existing SSM SSH alias for ubuntu on i-085c6a11d295ad490. On a trusted Linux checkout replace HOST with that alias and SHA with the approved full commit. Review differences in live compose.yaml and deploy/nginx against that commit before continuing. Preserve host overrides, project name, certificates and .env.production. The release transfer sends images and the release driver only. Repeat this file review whenever host tooling changes.

```bash
git archive SHA compose.postgres.yaml compose.account-mail.yaml deploy/db backend/migrations | ssh HOST 'cd /home/ubuntu/rumbarangay && tar -xf -'
ssh HOST 'cd /home/ubuntu/rumbarangay && docker compose --env-file .env.production ps'
```

In an interactive Bash session as ubuntu, verify the existing three services are visible and healthy. Require UID 1000, non-sudo Docker Compose v2 with --wait, Node 22, existing probe dependencies, AWS CLI v2 with [conditional uploads](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-object.html), openssl and flock. Verify aws sts get-caller-identity uses the instance role. Use the pinned installer and check free disk. Only initialize a **fresh** volume. Stop on any failure. Never regenerate passwords for an existing volume.

```bash
set -euo pipefail
cd /home/ubuntu/rumbarangay
test "$(id -u)" = 1000
bash deploy/db/install-age.sh
df -h /home /var/lib/docker
aws --version
aws s3api put-object --generate-cli-skeleton input | grep IfNoneMatch
chmod 600 .env.production
# Edit in place. Keep exactly one unquoted line per setting.
# RUM_DATABASE=1
# ACCOUNTS_ENABLED=0
nano .env.production
bash deploy/db/init.sh
source deploy/db/stack.sh
read -rp 'Backup bucket name: ' bucket
echo 'From Windows run scp .\recipient HOST:/home/ubuntu/rumbarangay/.env.production.db/recipient'
read -rp 'Press Enter after transfer' _
printf '%s\n' "$bucket" > "$dbdir/bucket"
chmod 600 "$dbdir/recipient"
sha256sum "$dbdir/recipient"
read -rp "Type MATCH after comparing to Windows: " confirmation
test "$confirmation" = MATCH
dc config --quiet
dc up -d --wait postgres
dc exec -T postgres psql -X -U postgres -d rum -v ON_ERROR_STOP=1 -1 < "$dbdir/roles.sql"
docker port "$(dc ps -q postgres)"  # expect no mappings
sudo install -m 644 deploy/db/rum-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start rum-backup.service
sudo journalctl -u rum-backup.service -n 15 --no-pager
sudo systemctl enable --now rum-backup.timer
systemctl list-timers rum-backup.timer
```

Keep .env.production.db private (0700), escrow role credentials separately and remove roles.sql after successful bootstrap. Treat Docker access as privileged. Avoid printing expanded Compose config or container environments. Use set -euo pipefail and source deploy/db/stack.sh from the host root in each new shell. Never run compose down -v or volume pruning. The private bridge carries SCRAM-authenticated local database traffic without TLS. Do not route it off host.

Start with 768 MiB and 0.75 CPU for PostgreSQL on this 3.7 GiB / 2 vCPU host. [Memory settings](https://www.postgresql.org/docs/17/runtime-config-resource.html) include 128 MiB shared buffers and 2 MiB per work operation. There are 30 connections, 12 allowed to runtime and two to migrations. Check docker stats, disk, OOM events and query latency during peak races and backups. Alert at 70% disk use or under 6 GiB free, queue files older than 10 minutes, failed timer runs or no new complete object within 7 hours. Configure independent monitoring before activation. Each encrypted file must stay below 5 GB. Allow room for both temporary archives, WAL and rollback images. WAL targets are not hard disk caps.

## 3. Release and email gates

Keep main protection, validation, OIDC, SSM, production approval and the existing deployment switch unchanged. Unconfigured hosts stay guest-only. The presence of the secret directory requires the managed path. Do not approve releases during partial setup. After separate release approval, deploy first with accounts off. Under .release.lock the driver checks HTTPS/WSS, PostgreSQL health and a complete encrypted upload, runs the candidate SHA's migrations as rum_migrate, then probes rolled-back writes as rum_runtime. It replaces only frontend and backend and checks runtime, versions and gameplay connectivity. Check /account/me on the multiplayer HTTPS host returns {"enabled":false}. Run another backup after migration and restore it before enabling accounts.

Append numbered SQL only. Never edit applied checksums. Use small additive changes and explicit grants. Test both old and new images against a restored expanded schema. Defer backfills and destructive changes until every rollback image is compatible. A failed migration aborts before activation. Later failures automatically restore the previous images with the current overlay and retain the database and queue. For manual recovery, pause approvals, set ACCOUNTS_ENABLED=0, remove the approval marker if present and open a fresh shell. After confirming the previous tag and reviewing active races, use:

```bash
set -euo pipefail
cd /home/ubuntu/rumbarangay
source deploy/db/stack.sh
(
  flock -n 9
  RELEASE=$(cat .previous-release)
  export RELEASE
  test -n "$RELEASE"
  dc up -d --no-build --no-deps --pull never --wait frontend backend
  node deploy/probe.cjs https://FRONTEND_HOST https://MULTIPLAYER_HOST
  printf '%s\n' "$RELEASE" > .active-release
) 9>.release.lock
```

Substitute actual hosts. For guest-only recovery on the current image use .active-release instead. App recreation interrupts active rooms. Never revert schema automatically.

In SES Singapore, create a verified sending domain, publish the Easy DKIM DNS records and DMARC policy, confirm successful verification, configure bounce/complaint handling and [request production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). In SMTP settings generate dedicated [regional SMTP credentials](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html) restricted to the approved sender. Allow outbound TCP 465 to the [Singapore endpoint](https://docs.aws.amazon.com/general/latest/gr/ses.html). Run the following as ubuntu after an accounts-capable image is active. Use a plain verified address and enter credentials only at the prompts.

```bash
bash deploy/db/mail.sh
RELEASE="$(cat .active-release)" docker compose --env-file .env.production -f compose.yaml -f compose.postgres.yaml -f compose.account-mail.yaml run --rm -T --no-deps --pull never mailcheck
```

This checks TLS and authentication only. Confirm delivery to a controlled inbox from SES. Check both hosts are HTTPS on the same site, FRONTEND_ORIGINS is exact, and Nginx overwrites forwarded client IPs. Keep the marker absent. Only after a separate activation approval create .env.production.db/approved with mode 0600 and change the host flag to 1 for an approved release. Check registration, verification, recovery, a member race, history and guest access. Revert to guest mode on failure. Disabled mode never drains pending results.

## 4. Restore drill and cutover

Every six hours plus up to five minutes jitter and before managed releases, backup.sh captures pending files first and a consistent [logical dump](https://www.postgresql.org/docs/17/app-pgdump.html) second. These are separate snapshots. UUID deduplication handles overlap. A concurrent queue change can fail a backup. Investigate and rerun with sudo systemctl start rum-backup.service. Missing complete means unusable. Single-instance loss can lose all changes since the last successful snapshot. No continuous recovery or standby is provided.

Monthly and before activation, use an isolated encrypted Linux workstation with Docker, AWS CLI, the pinned Linux age v1.4.0 installation and the recovery role. Select a trusted completed prefix from the timer logs and S3 versions. If tampering is suspected, validate historical versions independently first. Hashes detect corruption but do not authenticate a malicious writer.

```bash
export AWS_DEFAULT_REGION=ap-southeast-1
aws s3 ls s3://BUCKET/rumbarangay/ --recursive | grep '/complete$'
bash deploy/db/restore.sh BUCKET rumbarangay/YYYYMMDDTHHMMSSZ-0123456789abcdef /secure/rum.agekey /secure/drill
```

Mount the matching offline identity read-only at /secure/rum.agekey for the drill and unmount it afterwards. Require successful decryption of both database.age and queue.age. Never generate a replacement key to recover old backups. Require expected tables and player/result counts. The first pre-migration snapshot can be empty. The drill strips sessions and account tokens. Keep recovered.dump and outbox on encrypted storage and securely dispose of drill data afterwards. For actual disaster recovery, freeze writes and preserve original volumes and any newer queue. Bootstrap **another empty** PostgreSQL stack through the roles step above, with timers, deployments and accounts off. Securely transfer only the sanitized dump and queue to that target. From its root with stack.sh sourced and the matching migration files:

```bash
dc exec -T postgres pg_restore -U postgres -d rum --role=rum_migrate --no-owner --no-privileges --single-transaction --exit-on-error < /secure/drill/recovered.dump
dc exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d rum -1 -c 'SET ROLE rum_migrate' -f - < backend/migrations/002_runtime.sql
find /secure/drill/outbox -maxdepth 1 -type f -name '*.json' -exec install -m 600 -t "$dbdir/outbox" {} +
dc exec -T postgres psql -U postgres -d rum -c 'SELECT (SELECT count(*) FROM players), (SELECT count(*) FROM races), (SELECT count(*) FROM race_results)'
export RELEASE=REVIEWED_IMAGE_SHA
dc run --rm -T --no-deps --pull never dbcheck
```

Reapply any later permission migrations too. Compare counts and recent results against known records. Reconcile newer pending JSON by race UUID, inspect temporary files separately and verify UID 1000 ownership. Run a fresh backup and full release checks. Obtain cutover approval, then monitor queue drain and account recovery. Do not restore over a running database.
