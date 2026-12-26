#!/usr/bin/env bash
# Only install this folder at /home/ubuntu/rumbarangay-beta, outside production.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
[[ $(pwd -P) == /home/ubuntu/rumbarangay-beta && $(id -un) == ubuntu ]]
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_PROFILES COMPOSE_PROJECT_NAME COMPOSE_FILE
export DOCKER_HOST=unix:///var/run/docker.sock
exec 8>.beta.lock
flock -n 8 || exit 1
prod=/home/ubuntu/rumbarangay
healthy() {
  for svc in frontend backend postgres nginx; do
    [[ $(docker inspect -f '{{.State.Health.Status}}' "rumbarangay-$svc-1") == healthy ]] || return 1
  done
  curl -fsS --max-time 5 https://rumbarangay.com/ -o /dev/null &&
  curl -fsS --max-time 5 https://rooms.rumbarangay.com/health -o /dev/null
}
prior=$(cat .active 2>/dev/null || true)
case ${1:-} in
  status)
    free -m; df -h /; uptime; docker stats --no-stream; healthy; exit ;;
  stop)
    # Emergency stop must remain available even during production maintenance.
    bash services.sh stop "${prior:-0000000000000000000000000000000000000000-0-0}"; exit ;;
  resume) tag=$prior ;;
  rollback) tag=$(cat .previous) ;;
  deploy) tag=${2:?expected SHA-runId-attempt} ;;
  *) exit 2 ;;
esac
[[ $tag =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]]
# Never create, truncate or wait on the production lock.
exec 9<"$prod/.release.lock"
flock -n 9 || { echo "Production busy"; exit 1; }
healthy
[[ $(awk '/MemAvailable/ {print $2}' /proc/meminfo) -ge 2097152 ]]
[[ $(df -Pk / | awk 'NR==2 {print $4}') -ge 12582912 ]]
if [[ $1 == deploy ]]; then
  archive="beta-$tag.tar.gz"
  [[ ${3:-} =~ ^[0-9a-f]{64}$ ]]
  printf '%s  %s\n' "$3" "$archive" | sha256sum -c -
  nice -n 15 docker image load -i "$archive"
fi
# Fail closed. Retain storage and previous tags for an operator-directed rollback.
trap 'bash services.sh stop "$tag" || true' ERR
action=$1
if [[ $action == resume ]]; then action=rollback; fi
bash services.sh "$action" "$tag"
healthy
if [[ -n $prior && $prior != "$tag" ]]; then printf '%s\n' "$prior" > .previous; fi
printf '%s\n' "$tag" > .pending
mv .pending .active
trap - ERR
