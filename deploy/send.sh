#!/usr/bin/env bash
set -euo pipefail
[[ $FRONTEND_HOST =~ ^[a-zA-Z0-9.-]+$ && $MULTIPLAYER_HOST =~ ^[a-zA-Z0-9.-]+$ ]]
[[ $TARGET =~ ^[a-zA-Z0-9_-]+@[a-zA-Z0-9.-]+$ ]]
umask 077
work=$(mktemp -d)
trap 'rm -f "$work/key" "$work/hosts"; rmdir "$work"' EXIT
printf '%s\n' "$SSH_KEY" > "$work/key"
printf '%s\n' "$HOST_KEYS" > "$work/hosts"
unset SSH_KEY HOST_KEYS
remote() {
  ssh -i "$work/key" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=15 \
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$work/hosts" "$TARGET" "$@"
}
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
  cd ~/rumbarangay
  dir=\$(mktemp -d .release.XXXXXXXX)
  trap 'rm -f \"\$dir/release.sh\" \"\$dir/probe.cjs\"; rmdir \"\$dir\"' EXIT
  tar -xf - -C \"\$dir\"
  PROBE_FILE=\"\$dir/probe.cjs\" bash \"\$dir/release.sh\" '$RELEASE' '$BUILD_NUMBER' '$FRONTEND_HOST' '$MULTIPLAYER_HOST'
"
