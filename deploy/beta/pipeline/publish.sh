#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $BETA_ACCOUNT =~ ^[0-9]{12}$ && $BETA_INSTANCE =~ ^i-[0-9a-f]{17}$ ]]
export AWS_MAX_ATTEMPTS=1
[[ $GITHUB_REF == refs/heads/beta-staging && $GITHUB_REF_PROTECTED == true ]]
[[ $RELEASE_ID =~ ^[0-9a-f]{40}-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-[0-9a-f]{64}$ ]]
[[ $ARTIFACT_ID =~ ^[0-9]+$ && $ZIP_HASH =~ ^[a-f0-9]{64}$ ]]
[[ ${RELEASE_ID%%-*} == "$(cat deploy/beta/pipeline/candidate.sha)" ]]
base=$PWD/deploy/beta/pipeline
work=$(mktemp -d)
cd "$work"
trap 'rm -f token' EXIT
[[ "$(gh api repos/AngPayas055/rumbarangay/git/ref/heads/beta-staging --jq .object.sha)" == "$GITHUB_SHA" ]]
gh api "repos/AngPayas055/rumbarangay/actions/artifacts/$ARTIFACT_ID/zip" > archive.zip
unset GH_TOKEN
printf '%s  archive.zip\n' "$ZIP_HASH" | sha256sum -c -
[[ $(unzip -Z1 archive.zip) == beta-release.tar.gz ]]
unzip -p archive.zip beta-release.tar.gz > images
[[ $(stat -c %s images) -lt 400000000 ]]
hash=${RELEASE_ID##*-}
printf '%s  images\n' "$hash" | sha256sum -c -
export AWS_REGION=ap-southeast-1 AWS_ROLE_ARN=arn:aws:iam::${BETA_ACCOUNT}:role/RumbarangayBetaDeploy
export AWS_WEB_IDENTITY_TOKEN_FILE=$work/token AWS_ROLE_SESSION_NAME=beta-$GITHUB_RUN_ID AWS_EC2_METADATA_DISABLED=true AWS_PAGER=""
node "$base/oidc.cjs"
unset ACTIONS_ID_TOKEN_REQUEST_TOKEN ACTIONS_ID_TOKEN_REQUEST_URL
bucket=rumbarangay-beta-releases-${BETA_ACCOUNT}-ap-southeast-1
aws s3api put-object --bucket "$bucket" --key "releases/$RELEASE_ID" --body images --if-none-match '*' --server-side-encryption AES256 --checksum-sha256 "$(openssl dgst -sha256 -binary images | openssl base64 -A)" >/dev/null
aws ssm send-command --document-name RumBetaReleaseV1 --document-version 1 --instance-ids "$BETA_INSTANCE" --parameters "Release=$RELEASE_ID" --timeout-seconds 90 --query Command.CommandId --output text
for attempt in {1..80}; do
  if aws s3api get-object --bucket "$bucket" --key "receipts/$RELEASE_ID" result >/dev/null 2>&1; then
    grep -Fxq "PASS $RELEASE_ID" result || { echo "Beta did not activate. Check the protected journal."; exit 1; }
    echo "Beta release confirmed"; exit 0
  fi
  sleep 10
done
echo "No receipt. Reconcile host state before another release."
exit 1
