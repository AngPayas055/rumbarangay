#!/usr/bin/env bash
set -euo pipefail
for script in deploy/*.sh; do bash -n "$script"; done
node <<'NODE'
const assert = require("node:assert/strict");
const subject = require("./deploy/oidc.cjs");
const env = { GITHUB_REPOSITORY: "owner/game", GITHUB_REPOSITORY_ID: "42", GITHUB_REPOSITORY_OWNER_ID: "7" };
const claims = {
  iss: "https://token.actions.githubusercontent.com", aud: "sts.amazonaws.com",
  ref: "refs/heads/main", repository: "owner/game", repository_id: "42", repository_owner_id: "7",
  sub: "repo:owner/game:environment:production",
};
for (const sub of [claims.sub, "repo:owner@7/game@42:environment:production"])
  assert.equal(subject({ ...claims, sub }, env), sub);
for (const changes of [{ref:"refs/heads/dev"}, {aud:"wrong"}, {repository_id:"43"},
  {sub:"repo:owner/game:ref:refs/heads/main"}, {sub:"repo:owner@7/game@43:environment:production"}])
  assert.throws(() => subject({...claims, ...changes}, env));
NODE

export GITHUB_REF=refs/heads/main GITHUB_EVENT_NAME=workflow_dispatch
export GITHUB_RUN_ID=10 GITHUB_RUN_ATTEMPT=1 AWS_REGION=ap-southeast-1
export EC2_INSTANCE_ID=i-085c6a11d295ad490 AWS_DEPLOY_ROLE_ARN=arn:aws:iam::123456789012:role/test
export SSH_KEY=fixture HOST_KEYS=fixture PRODUCTION_DEPLOY_ENABLED=false
node() { [[ $1 == deploy/oidc.cjs ]]; }
aws() { [[ "$*" == "sts get-caller-identity" ]]; }
ssh() {
  [[ "$*" == *AWS-StartSSHSession* && "$*" == *StrictHostKeyChecking=yes* ]]
  [[ "$*" == *"ubuntu@$EC2_INSTANCE_ID bash -se" ]]
  cmp - deploy/readiness.sh
  echo "Mock SSM verification passed"
}
export -f node aws ssh
bash deploy/ssm.sh verify
if GITHUB_REF=refs/heads/test bash deploy/ssm.sh verify; then exit 1; fi
if GITHUB_EVENT_NAME=push bash deploy/ssm.sh deploy; then exit 1; fi
if bash deploy/ssm.sh deploy; then exit 1; fi
echo "OIDC and workflow guard tests passed"

# Exercise both production streams using in-process fixtures only.
export GITHUB_EVENT_NAME=push PRODUCTION_DEPLOY_ENABLED=true
export RELEASE=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa BUILD_NUMBER=12
export GITHUB_REPOSITORY=owner/game FRONTEND_HOST=play.example MULTIPLAYER_HOST=rooms.example
gh() { echo "$RELEASE"; }
docker() {
  [[ "$*" == "save rumbarangay-frontend:$RELEASE rumbarangay-backend:$RELEASE" ]]
  echo fixture
}
ssh() {
  [[ "$*" == *AWS-StartSSHSession* && "$*" == *HostKeyAlias="$EC2_INSTANCE_ID"* ]]
  if [[ "$*" == *"docker load" ]]; then
    [[ $(gzip -dc) == fixture ]]
  else
    [[ "$*" == *"/home/ubuntu/rumbarangay"* && "$*" == *"$RELEASE"* ]]
    [[ $(tar -tf -) == $'release.sh\nprobe.cjs' ]]
  fi
}
export -f gh docker ssh
bash deploy/ssm.sh deploy
echo "Mock image and release transfers passed"
