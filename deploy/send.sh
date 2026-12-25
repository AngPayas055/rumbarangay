#!/usr/bin/env bash
set -euo pipefail
# Only deploy/ssm.sh provides the authenticated tunnel.
[[ ${BASH_SOURCE[0]} != "$0" ]] && declare -F remote >/dev/null || exit 1
[[ $FRONTEND_HOST =~ ^[a-zA-Z0-9.-]+$ && $MULTIPLAYER_HOST =~ ^[a-zA-Z0-9.-]+$ ]]
current() {
  head=$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)
  if [[ $head != "$RELEASE" ]]; then echo "Superseded by $head"; exit 0; fi
}
current
docker save "rumbarangay-frontend:$RELEASE" "rumbarangay-backend:$RELEASE" |
  gzip -1 | remote 'docker load'
current
tar -C deploy -cf - release.sh probe.cjs | remote "
  set -eu
  cd /home/ubuntu/rumbarangay
  dir=\$(mktemp -d .release.XXXXXXXX)
  trap 'rm -f \"\$dir/release.sh\" \"\$dir/probe.cjs\"; rmdir \"\$dir\"' EXIT
  tar -xf - -C \"\$dir\"
  PROBE_FILE=\"\$dir/probe.cjs\" bash \"\$dir/release.sh\" '$RELEASE' '$BUILD_NUMBER' '$FRONTEND_HOST' '$MULTIPLAYER_HOST'
"
