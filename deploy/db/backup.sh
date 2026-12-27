#!/usr/bin/env bash
# Run under the same host release lock as migrations (see the systemd unit).
set -euo pipefail
umask 077
export PATH="/usr/local/bin:$PATH"
test "$(age --version)" = v1.4.0
source deploy/db/stack.sh
bucket=$(cat "$dbdir/bucket")
recipient=$(sed 's/\r$//' "$dbdir/recipient")
[[ $bucket =~ ^[a-z0-9][a-z0-9.-]+$ && $recipient =~ ^age1pq1[a-z0-9]+$ ]] || { echo "Expected bucket and a single age post-quantum recipient" >&2; exit 1; }
export AWS_DEFAULT_REGION=ap-southeast-1 AWS_PAGER=""
work=$(mktemp -d "$dbdir/backup.XXXXXXXX")
trap 'rm -f "$work/queue.age" "$work/database.age" "$work/complete"; rmdir "$work"' EXIT
prefix="rumbarangay/$(date -u +%Y%m%dT%H%M%SZ)-$(openssl rand -hex 8)"
# Snapshot pending files first. A concurrently committed race can occur in both
# archives and is deduplicated by UUID on replay. Fail if a file cannot be read.
docker run --rm --network none --read-only --cap-drop ALL --user 1000:1000 \
  -v "$PWD/$dbdir/outbox:/pending:ro" --pull never postgres:17-alpine \
  tar -C /pending -cf - . | age -r "$recipient" -o "$work/queue.age"
dc exec -T postgres pg_dump -U postgres -d rum -Fc --no-owner --no-acl \
  | age -r "$recipient" -o "$work/database.age"
(cd "$work" && sha256sum database.age queue.age > complete)
for name in database.age queue.age complete; do
  file="$work/$name"
  test -s "$file"
  # Single PUT keeps the instance role write-only. Alert before this ceiling.
  test "$(stat -c %s "$file")" -lt 5000000000
  aws s3api put-object --bucket "$bucket" --key "$prefix/$name" --body "$file" \
    --server-side-encryption AES256 --if-none-match '*' \
    --checksum-sha256 "$(openssl dgst -sha256 -binary "$file" | openssl base64 -A)" >/dev/null
done
echo "Encrypted backup complete: $prefix"
