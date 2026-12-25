#!/usr/bin/env bash
# Exercise the real traps without connecting to Docker or a server.
set -euo pipefail
script=$PWD/deploy/release.sh
work=$(mktemp -d)
trap 'rm -f "$work"/{.env.production,.release.lock,.active-release,.previous-release,actions}; rmdir "$work"' EXIT
cd "$work"
echo RELEASE=old > .env.production
sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
flock() { return 0; }
sleep() { return 0; }
docker() {
  case "$*" in
    *" up "*)
      echo "$RELEASE" >> actions
      [[ $scenario != startup || $RELEASE != "$sha" ]] ;;
    *" ps "*) echo container ;;
    *Health.Status*) echo healthy ;;
    *'{{.Image}}'*) echo old-image ;;
    *) return 0 ;;
  esac
}
node() {
  [[ $scenario != preflight ]] && [[ $scenario != mismatch || $# == 3 ]]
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
