# Windows database credential escrow

This is a manual procedure for the operator. It does not start Phase B. Keep approvals paused and ACCOUNTS_ENABLED=0. Never rerun init.sh. Preserve the original files and passwords.

## Prepare the destination

1. On a trusted Windows PC, leave the age identity volume dismounted. In VeraCrypt select Create Volume, Create an encrypted file container, then Standard VeraCrypt volume. Choose a new file on offline removable media outside sync folders and repositories. Use a separate strong passphrase entered only in VeraCrypt. Store its recovery instructions separately. Select a 64 MiB volume, format as NTFS and mount it as V: with password caching disabled. Confirm the backing file and letter in VeraCrypt. Use a private Windows account with exclusive access.
2. Use Git Bash from the frontend checkout. Confirm the existing EC2 SSH login file is one directory above it. Supply only the pinned public IPv4 address and instance ID from the EC2 console. Stop if the SSH host key is unknown or changed. Never disable host verification or use the age key for SSH.
3. Use a fresh session without tracing, recording or transcripts. Copy only admin.env (postgres), migrate.env (rum_migrate) and runtime.env (rum_runtime). Keep the complete files byte-for-byte. Exclude roles.sql, env.before, the application environment, outbox and all keys. Never preview, paste, print or edit credentials. Each block runs in a subshell where appropriate. Stop on any error. Leave partial transfers on encrypted storage and investigate before retrying.

## Connect and copy

Run this setup in Git Bash. It defines functions only. Keep the session open.

```bash
set +x
set +v
read -rp 'Pinned EC2 IPv4: ' server
read -rp 'Expected EC2 instance ID: ' instance
login=$(realpath ../rumbarangay-key.pem)
opts=(-o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o BatchMode=yes -o IdentitiesOnly=yes -i "$login")
target="ubuntu@$server"
dest=/v/rum-db-escrow
files=(admin.env migrate.env runtime.env)
check_source() {
  [[ $server =~ ^[0-9]+(\.[0-9]+){3}$ && $instance =~ ^i-[a-f0-9]{17}$ && -f $login ]] || return 1
  ssh "${opts[@]}" "$target" "bash -se -- $instance" <<'HOST'
set -euo pipefail
test "$(cat /var/lib/cloud/data/instance-id)" = "$1"
cd /home/ubuntu/rumbarangay
grep -qx ACCOUNTS_ENABLED=0 .env.production
test ! -e .env.production.db/approved
test ! -L .env.production.db
cd .env.production.db
test "$(stat -c %u:%a .)" = 1000:700
for f in admin.env migrate.env runtime.env; do
  [[ -f $f && ! -L $f && -s $f ]]
  test "$(stat -c %u:%a "$f")" = 1000:600
done
HOST
}
verify_copy() (
  set -euo pipefail
  check_source
  cd "$dest"
  ssh "${opts[@]}" "$target" 'cd /home/ubuntu/rumbarangay/.env.production.db && sha256sum admin.env migrate.env runtime.env' |
    cmp -s - <(sha256sum "${files[@]}")
  echo 'All three files match'
)
```

Run once after confirming V: in VeraCrypt. Relative SCP destinations keep the transfer inside the mounted container.

```bash
(
  set -euo pipefail
  umask 077
  check_source
  test -d /v
  mkdir "$dest"
  cd "$dest"
  for f in "${files[@]}"; do
    scp -q "${opts[@]}" "$target:/home/ubuntu/rumbarangay/.env.production.db/$f" "./$f"
  done
  verify_copy
)
```

Require the all-three-files match message. Dismount V: normally, clear cached passwords, and remount the same container read-only as V: using the stored passphrase. Confirm the backing file again. Run the following separately.

```bash
verify_copy
```

Require a second match. Record only date, operator, volume inventory reference and pass/fail in the private recovery record. Keep the volume read-only for cleanup or dismount it and repeat setup and remount verification later. A mismatch, inaccessible volume or incomplete inventory blocks cleanup. These comparisons verify file integrity and recoverability after remount. They do not test a database restore.

## Separate cleanup after verification and explicit authorization

Leave roles.sql in place until both comparisons pass and cleanup is authorized. Run only the following block after read-only remount. It rechecks the files under the release lock before deleting the single bootstrap file. It changes no database roles. Never use wildcards or remove any .env files.

```bash
(
  set -euo pipefail
  verify_copy
  read -rp 'Type VERIFIED-AND-APPROVED after escrow verification and cleanup approval: ' answer
  test "$answer" = VERIFIED-AND-APPROVED
  cd "$dest"
  manifest=$(sha256sum "${files[@]}")
  printf '%s\n' "$manifest" | ssh "${opts[@]}" "$target" "bash -ec '
    set -euo pipefail
    test \"\$(cat /var/lib/cloud/data/instance-id)\" = \"$instance\"
    cd /home/ubuntu/rumbarangay
    exec 9<>.release.lock
    flock -n 9
    grep -qx ACCOUNTS_ENABLED=0 .env.production
    test ! -e .env.production.db/approved
    test ! -L .env.production.db
    cd .env.production.db
    test -f roles.sql
    test ! -L roles.sql
    current=\$(sha256sum admin.env migrate.env runtime.env)
    cmp -s - <(echo \"\$current\")
    rm -- roles.sql
    test ! -e roles.sql
  '"
  echo 'Bootstrap file removed'
)
```

Dismount V:, clear the VeraCrypt password cache, safely eject and store the media offline. Close Git Bash. Keep the second verified offline age recovery copy requirement separate. No backup, timer, migration, account activation or deployment is authorized by this procedure.
