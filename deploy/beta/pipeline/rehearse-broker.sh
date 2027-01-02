#!/usr/bin/env bash
# Run only inside the existing disposable Docker rehearsal. No AWS or external probes.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $RUNNER_ENVIRONMENT == github-hosted && $EUID != 0 ]]
prior=$1 tag=$2 archive=$3
[[ $prior =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ && $tag =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]]
[[ ! -e /opt/rum-beta && ! -e /var/lib/rum-beta && ! -e /home/ubuntu/rumbarangay && ! -e /home/ubuntu/rumbarangay-beta ]]
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends age skopeo
fixed=fc2ae7a9579098a6840f7926929bdcb15c297471-52048273516-1
docker tag "rum-beta-rooms:$prior" "rum-beta-rooms:$fixed"
base=/var/lib/rum-beta
dir=/opt/rum-beta
sudo mkdir -p "$dir/migrations" "$base/used" "$base/snapshots" /home/ubuntu/{rumbarangay,rumbarangay-beta}
sudo touch /home/ubuntu/rumbarangay/.release.lock /home/ubuntu/rumbarangay-beta/.beta.lock
sudo cp -r private /home/ubuntu/rumbarangay-beta/
sudo cp pipeline/{broker.sh,snapshot.sh,compose.yaml,schema.before,schema.after,migrations.sha256,previous.sha,candidate.sha} "$dir"
sudo cp ../../backend/migrations/*.sql "$dir/migrations/"
echo rumbarangay-beta-releases-000000000000-ap-southeast-1 | sudo tee "$dir/bucket" >/dev/null
echo "$prior" | sudo tee "$base/active" >/dev/null
key=$(mktemp -d)/test.key
age-keygen -o "$key" 2>/dev/null
age-keygen -y "$key" | sudo tee "$dir/beta-recipient.txt" >/dev/null
id=$tag-$(sha256sum "$archive" | cut -d' ' -f1)
sudo cp "$archive" "$base/artifact"
# Only the runner's synthetic candidate tags are removed. Reimport via the broker.
docker image rm "rum-beta-rooms:$tag" "rum-beta-web:$tag" >/dev/null
sudo tee "$dir/fixture.sh" >/dev/null <<'FIXTURE'
set -euo pipefail
cd /opt/rum-beta
export DOCKER_HOST=unix:///var/run/docker.sock
# Stand-ins for S3 objects, production health and the external gate.
aws(){
  case "$2:$6" in
    head-object:releases/*) stat -c %s "$base/artifact";;
    get-object:releases/*) cp "$base/artifact" "$7" && date -u -r "$base/artifact" +%FT%TZ;;
    put-object:receipts/*) cp "$8" "$base/result";;
    *) exit 3;;
  esac
}
systemctl(){ echo inactive; }
curl(){ case "$*" in *beta/inbox*) echo 404;; *http_code*) echo 200;; esac; return 0; }
docker(){
  if [[ $1 == inspect && ${!#} =~ ^rumbarangay-(frontend|backend|nginx|postgres)-1$ ]]; then
    echo healthy
  else
    command docker "$@"
  fi
}
source ./broker.sh "$1"
FIXTURE
run(){ sudo bash "$dir/fixture.sh" "$1"; }
reject(){ if run "$1"; then echo "unexpected acceptance"; exit 1; fi; }
sudo touch -d '61 minutes ago' "$base/artifact"
expired="$tag-$(printf '%064d' 1)"
reject "$expired"
sudo grep -Fxq "FAIL $expired" "$base/result"
# Use a different fixture ID for the expired attempt, leaving the real ID unused.
sudo touch "$base/artifact"
if sudo flock -n /home/ubuntu/rumbarangay/.release.lock bash "$dir/fixture.sh" "$id"; then exit 1; fi
[[ ! -e $base/used/$id ]]
reject "$tag-$(printf '%064d' 0)"
sudo grep -q '^FAIL ' "$base/result"
run "$id"
sudo grep -Fxq "PASS $id" "$base/result"
[[ $(sudo cat "$base/active") == "$tag" && $(sudo cat "$base/previous") == "$prior" ]]
sudo age -d -i "$key" "$base/snapshots/$id/database.age" | docker exec -i rumbarangay-beta-beta-db-1 pg_restore -l >/dev/null
reject "$id"
echo "PASS isolated broker: permit, lock, tamper rejection, snapshot restore, migration, cutover and replay rejection"
