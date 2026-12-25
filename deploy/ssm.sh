#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_REF == refs/heads/main ]]
[[ $AWS_REGION == ap-southeast-1 && $EC2_INSTANCE_ID == i-085c6a11d295ad490 ]]
[[ $AWS_DEPLOY_ROLE_ARN =~ ^arn:aws:iam::[0-9]{12}:role/.+$ ]]
[[ -n $SSH_KEY && -n $HOST_KEYS ]]
case "$1:$GITHUB_EVENT_NAME" in
  verify:workflow_dispatch) ;;
  deploy:push) [[ $PRODUCTION_DEPLOY_ENABLED == true ]] ;;
  *) exit 1 ;;
esac

umask 077
work=$(mktemp -d)
trap 'rm -f "$work/key" "$work/hosts" "$work/token"; rmdir "$work"' EXIT
printf '%s\n' "$SSH_KEY" > "$work/key"
printf '%s\n' "$HOST_KEYS" > "$work/hosts"
unset SSH_KEY HOST_KEYS AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_PROFILE
export AWS_ROLE_ARN="$AWS_DEPLOY_ROLE_ARN" AWS_ROLE_SESSION_NAME="rum-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
export AWS_WEB_IDENTITY_TOKEN_FILE="$work/token" AWS_DEFAULT_REGION="$AWS_REGION"
export AWS_EC2_METADATA_DISABLED=true AWS_PAGER=""
node deploy/oidc.cjs
unset ACTIONS_ID_TOKEN_REQUEST_TOKEN ACTIONS_ID_TOKEN_REQUEST_URL
aws sts get-caller-identity >/dev/null
echo "AWS role authenticated"

remote() {
  ssh -F /dev/null -T -i "$work/key" -o BatchMode=yes -o IdentitiesOnly=yes \
    -o ConnectTimeout=45 -o StrictHostKeyChecking=yes -o UpdateHostKeys=no \
    -o GlobalKnownHostsFile=/dev/null -o UserKnownHostsFile="$work/hosts" \
    -o HostKeyAlgorithms=ssh-ed25519 -o HostKeyAlias="$EC2_INSTANCE_ID" \
    -o 'ProxyCommand=aws ssm start-session --region "$AWS_REGION" --target %h --document-name AWS-StartSSHSession --parameters portNumber=%p' \
    "ubuntu@$EC2_INSTANCE_ID" "$@"
}

if [[ $1 == verify ]]; then
  remote 'bash -se' < deploy/readiness.sh
else
  source deploy/send.sh
fi
