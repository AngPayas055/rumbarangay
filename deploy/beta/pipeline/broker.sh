#!/usr/bin/env bash
# Trusted operator-installed service. No input scripts, compose files or host paths.
set -Eeuo pipefail
umask 077
[[ $# == 1 && $1 =~ ^([a-f0-9]{40}-[1-9][0-9]{0,18}-[1-9][0-9]{0,4})-([a-f0-9]{64})$ ]] || exit 2
id=$1 tag=${BASH_REMATCH[1]} digest=${BASH_REMATCH[2]}
base=/var/lib/rum-beta
home=/home/ubuntu/rumbarangay-beta
bucket=$(cat /opt/rum-beta/bucket)
[[ $bucket =~ ^rumbarangay-beta-releases-[0-9]{12}-ap-southeast-1$ ]]
[[ $PWD == /opt/rum-beta && $EUID == 0 && $DOCKER_HOST == unix:///var/run/docker.sock ]]
unset COMPOSE_FILE COMPOSE_PROJECT_NAME DOCKER_CONTEXT COMPOSE_PROFILES
exec 8<"$home/.beta.lock"; flock -n 8
exec 9</home/ubuntu/rumbarangay/.release.lock; flock -n 9
prior=$(cat "$base/active")
[[ $prior =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ && $prior != "$tag" ]]
[[ ! -e "$base/interrupted" ]]
work=$(mktemp -d)
get(){ aws s3api get-object --bucket "$bucket" --key "$1/$id" "$work/$1" --query LastModified --output text; }
mkdir "$base/used/$id"
receipt(){
  printf '%s %s\n' "$1" "$id" > "$work/status"
  aws s3api put-object --bucket "$bucket" --key "receipts/$id" --body "$work/status" --server-side-encryption AES256 --if-none-match '*' >/dev/null
}
dc(){ local version=$1; shift; BETA_TAG="$version" docker compose --env-file /dev/null -f /opt/rum-beta/compose.yaml -p rumbarangay-beta "$@"; }
sql(){ docker exec rumbarangay-beta-beta-db-1 psql -XqAt -U postgres -d rum_beta -v ON_ERROR_STOP=1 -c "$1"; }
healthy(){
  local s
  for s in frontend backend nginx postgres; do
    [[ $(docker inspect -f '{{.State.Health.Status}}' "rumbarangay-$s-1") == healthy ]] || return 1
  done
  curl -fsS --max-time 5 https://rumbarangay.com/ -o /dev/null &&
  curl -fsS --max-time 5 https://rooms.rumbarangay.com/health -o /dev/null
}
gate(){
  [[ $(curl -sS --max-time 6 -o /dev/null -w '%{http_code}' https://beta.rumbarangay.com/health) == 401 ]] &&
  [[ $(curl -sS --max-time 6 -o /dev/null -w '%{http_code}' https://beta.rumbarangay.com/account/me) == 401 ]]
}
check(){
  local v=$1 s
  for s in web rooms; do
    local expected
    expected=$(docker image inspect -f '{{.Id}}' "rum-beta-$s:$v") || return 1
    [[ $expected =~ ^sha256:[a-f0-9]{64}$ && $(docker inspect -f '{{.Image}}' "rumbarangay-beta-beta-$s-1") == "$expected" ]] || return 1
    docker exec "rumbarangay-beta-beta-$s-1" node -e '
      fetch("http://127.0.0.1:"+process.env.PORT+"/version").then(r=>r.json()).then(x=>{
        if(x.commit!==process.argv[1]||x.environment!=="beta")process.exit(1)
      }).catch(()=>process.exit(1))' "${v%%-*}" || return 1
  done
  gate && healthy
}
start(){
  dc "$1" up -d --no-build --no-deps --pull never --wait --wait-timeout 100 beta-web beta-rooms &&
  check "$1"
}
changed=0
fail(){
  trap - ERR EXIT TERM INT
  set +e
  if ((changed)); then
    if healthy && start "$prior"; then
      printf '%s\n' "$prior" > "$base/next" && mv "$base/next" "$base/active" && unlink "$base/interrupted"
    else
      dc "$prior" stop beta-web beta-rooms
    fi
  fi
  receipt FAIL
  exit 1
}
trap fail EXIT TERM INT
check "$prior"
[[ $(awk '/MemAvailable/ {print $2}' /proc/meminfo) -ge 2097152 ]]
[[ $(df -Pk / | awk 'NR==2 {print $4}') -ge 12582912 ]]
[[ $(systemctl show rum-backup.service -p ActiveState --value) == inactive ]]
[[ $(sql 'select current_database()') == rum_beta ]]
sql 'select name,checksum from schema_versions order by name' > "$work/versions"

for n in ingress mail data; do
  [[ $(docker network inspect -f '{{.Internal}}' "rumbarangay-beta_$n") == true ]]
done
for volume in pg17 outbox; do
  [[ $(docker volume inspect -f '{{index .Labels "com.docker.compose.project"}}' "rumbarangay-beta_$volume") == rumbarangay-beta ]]
done
# No active beta WebSocket connections or pending results at cutover.
docker exec rumbarangay-beta-beta-rooms-1 sh -ec 'test -z "$(ls -A /app/backend/outbox)"; awk '\''$2 ~ /:0A07$/ && $4=="01"{n++}END{exit(n>0)}'\'' /proc/net/tcp /proc/net/tcp6'
size=$(aws s3api head-object --bucket "$bucket" --key "releases/$id" --query ContentLength --output text)
[[ $size =~ ^[0-9]{1,9}$ && $size -lt 400000000 ]]
modified=$(get releases)
# Use S3 metadata from the same GET as the release, never a client timestamp.
[[ $modified =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(Z|[+]00:00)$ ]]
issued=$(date -u -d "$modified" +%s)
now=$(date -u +%s)
(( issued <= now && now - issued < 3600 )) || { echo 'STOP invalid beta release age'; exit 1; }

printf '%s  %s\n' "$digest" "$work/releases" | sha256sum -c -
# Copy only named images, never import the archive's entire tag namespace.
for s in web rooms; do
  image="rum-beta-$s:$tag"
  if docker image inspect "$image" >/dev/null 2>&1; then exit 1; fi
  skopeo copy "docker-archive:$work/releases:$image" "docker-daemon:$image"
  [[ $(docker image inspect "$image" -f '{{json .Config.Volumes}}') == null ]]
done
# The tested rooms image carries SQL as data. Never execute release scripts on the host.
stage="$base/used/$id"
docker image inspect -f '{{index .Config.Labels "rum.beta.schema"}}' "rum-beta-rooms:$tag" > "$work/manifest"
[[ $(stat -c %s "$work/manifest") -le 1048576 ]]
mkdir "$stage/migrations"
{
  read -r source_sha previous_sha
  [[ $source_sha == "${tag%%-*}" && $previous_sha == "${prior%%-*}" ]]
  i=0
  while IFS='|' read -r name hash payload; do
    ((++i))
    [[ $name =~ ^[0-9]{3}_[a-z0-9_]{1,64}\.sql$ && ${name:0:3} == "$(printf '%03d' "$i")" ]]
    [[ $hash =~ ^[a-f0-9]{64}$ && -n $payload ]]
    printf '%s' "$payload" | base64 -d > "$stage/migrations/$name"
    printf '%s  %s\n' "$hash" "$stage/migrations/$name" | sha256sum --quiet -c -
    chmod 644 "$stage/migrations/$name"
    printf '%s|%s\n' "$name" "$hash" >> "$stage/expected"
  done
} < "$work/manifest"
[[ $i -ge 8 && -s "$work/versions" ]]
head -n "$(wc -l < "$work/versions")" "$stage/expected" | cmp - "$work/versions"
chmod 755 "$stage/migrations"
# Change only the read-only SQL mount in the operator-owned template.
[[ $(grep -Fc '/opt/rum-beta/migrations:/app/backend/migrations:ro' compose.yaml) == 1 ]]
sed "s|/opt/rum-beta/migrations:/app/backend/migrations:ro|$stage/migrations:/app/backend/migrations:ro|" compose.yaml > "$stage/compose.yaml"
check "$prior"
printf '%s\n' "$id" > "$base/interrupted"
changed=1
dc "$prior" stop beta-web beta-rooms
bash /opt/rum-beta/snapshot.sh "$id"
healthy
BETA_TAG="$prior" docker compose --env-file /dev/null -f "$stage/compose.yaml" -p rumbarangay-beta run --rm -T --no-deps --pull never beta-migrate
sql 'select name,checksum from schema_versions order by name' > "$work/after"
cmp "$work/after" "$stage/expected"
dc "$prior" run --rm -T --no-deps --pull never beta-rooms node dist/backend/db-check.js
start "$tag"
printf '%s\n' "$prior" > "$base/previous.next"
printf '%s\n' "$tag" > "$base/next"
mv "$base/next" "$base/active"
mv "$base/previous.next" "$base/previous"
unlink "$base/interrupted"
changed=0
trap - EXIT TERM INT
receipt PASS
