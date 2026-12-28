#!/usr/bin/env bash
# Local control-flow test only. No host, Docker, AWS or network access.
set -euo pipefail
cd "$(dirname "$0")"
case_dir=$(mktemp -d)
trap 'rm -f "$case_dir"/{decisions,active,interrupted,runner.sh}; rmdir "$case_dir"' EXIT
runner="$case_dir/runner.sh"
# Extract only the actual failure handler. Deliberately stub all external actions.
sed -n '/^fail(){/,/^}/p' broker.sh > "$runner"
cat >> "$runner" <<'TEST'
set -euo pipefail
base=$1
changed=$2
state=$3
prior=previous-beta
healthy(){ [[ $state != prod-down ]]; }
start(){ echo "start $1" >> "$base/decisions"; [[ $state != rollback-failed ]]; }
dc(){ echo "$*" >> "$base/decisions"; }
receipt(){ echo "$1" >> "$base/decisions"; }
trap fail EXIT TERM INT
false
TEST
exercise(){
  local changed=$1 state=$2 expected=$3
  : > "$case_dir/decisions"
  : > "$case_dir/interrupted"
  echo current > "$case_dir/active"
  if bash "$runner" "$case_dir" "$changed" "$state"; then exit 1; fi
  [[ $(cat "$case_dir/decisions") == "$expected" ]]
  if [[ $state == recover ]]; then
    [[ $(cat "$case_dir/active") == previous-beta && ! -e $case_dir/interrupted ]]
  else
    [[ $(cat "$case_dir/active") == current && -e $case_dir/interrupted ]]
  fi
  echo "PASS $state"
}
exercise 0 preflight FAIL
exercise 1 recover $'start previous-beta\nFAIL'
exercise 1 prod-down $'previous-beta stop beta-web beta-rooms\nFAIL'
exercise 1 rollback-failed $'start previous-beta\nprevious-beta stop beta-web beta-rooms\nFAIL'
