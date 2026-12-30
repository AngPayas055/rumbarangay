#!/usr/bin/env bash
# Exercise the real traps without connecting to Docker or a server.
set -euo pipefail
script=$PWD/deploy/release.sh
work=$(mktemp -d)
trap 'rm -f "$work"/{.env.production,.release.lock,.active-release,.previous-release,actions,deploy/db/stack.sh,deploy/db/backup.sh}; rmdir "$work"/deploy/db "$work"/deploy "$work"' EXIT
mkdir -p "$work/deploy/db"
cp deploy/db/stack.sh "$work/deploy/db/stack.sh"
: > "$work/deploy/db/backup.sh"
cd "$work"
echo RELEASE=old > .env.production
sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
flock() { return 0; }
sleep() { return 0; }
docker() {
  case "$*" in
    *" up "*)
      if [[ $scenario == managed ]]; then
        if [[ $RELEASE == "$sha" ]]; then
          [[ $* == *compose.account-mail.yaml* ]] || return 1
        else
          [[ $* != *compose.account-mail.yaml* && $ACCOUNTS_ENABLED == 0 ]] || return 1
        fi
      fi
      echo "$RELEASE" >> actions
      [[ $scenario != startup || $RELEASE != "$sha" ]] ;;
    *" ps "*) echo container ;;
    *Health.Status*) echo healthy ;;
    *'{{.Image}}'*) echo old-image ;;
    *) return 0 ;;
  esac
}
node() {
  [[ $scenario != preflight ]] && [[ ($scenario != mismatch && $scenario != managed) || $# == 3 ]]
}
export -f docker node sleep flock
export scenario
for scenario in preflight startup mismatch success; do
  : > actions
  result=0
  bash "$script" "$sha" 123 play.test rooms.test || result=$?
  case $scenario in
    preflight) [[ $result == 1 && ! -s actions ]] ;;
    success) [[ $result == 0 && $(cat actions) == "$sha" && $(cat .active-release) == "$sha" ]] ;;
    *)
      previous=$(cat .previous-release)
      [[ $result == 1 && $previous == previous-* && $(cat .active-release) == "$previous" ]]
      [[ $(cat actions) == "$sha"$'\n'"$previous" ]] ;;
  esac
  echo "$scenario passed"
done
printf 'RUM_DATABASE=1\nACCOUNTS_ENABLED=1\n' >> .env.production
mkdir -p .env.production.db/outbox
for key in admin migrate runtime mail; do echo mock > ".env.production.db/$key.env"; done
touch .env.production.db/approved
scenario=managed
: > actions
result=0
ACCOUNTS_ENABLED=1 bash "$script" "$sha" 123 play.test rooms.test || result=$?
previous=$(cat .previous-release)
[[ $result == 1 && $(cat actions) == "$sha"$'\n'"$previous" && $(cat .active-release) == "$previous" ]]
rm -f .env.production.db/{admin.env,migrate.env,runtime.env,mail.env,approved}
rmdir .env.production.db/outbox .env.production.db
echo 'Managed rollback excluded account credentials and disabled login'
