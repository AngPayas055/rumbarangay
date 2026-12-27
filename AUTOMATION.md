# Reviewed application releases

Production deployment is enabled with **PRODUCTION_DEPLOY_ENABLED=true**. The workflow targets the existing single-host layout in [DEPLOYMENT.md](DEPLOYMENT.md). It leaves infrastructure, Compose configuration, Nginx, DNS, environment files and certificates in place.

## First controlled release

| Verification | Result |
| --- | --- |
| [Production connectivity #51748988609](https://github.com/AngPayas055/rumbarangay/actions/runs/51748988609) | Passed on main at f37dc310. GitHub OIDC, AWS role authentication, SSH over Systems Manager, host key verification and host readiness checks succeeded without restarting services. |
| [Disposable staging and rollback #51750878776](https://github.com/AngPayas055/rumbarangay/actions/runs/51750878776) | Passed on a GitHub-hosted runner. The release script activated f37dc310, rejected 437e8c24 after an intentional build-number mismatch and restored both original image IDs. HTTPS, WSS, version checks, multiplayer and offline racing passed. |

The rehearsal blocked overlapping releases and preserved the staging proxy, environment file and TLS certificates. It used loopback TLS and local Docker images. The first production rollout will exercise image transfer over the live SSM tunnel.

1. Require a reviewed pull request and successful **Production Docker validation** before merging to main. Pull request runs skip deployment.
2. After the manual merge, wait for validation on the new main commit. Confirm the commit SHA, notify players that active rooms will end and approve the protected production environment only when ready.
3. Monitor activation and rollback logs. Confirm both /version endpoints report the merged SHA and the same build number, then verify a two-player session. If verification fails, follow [Operation and recovery](#operation-and-recovery).

## Build identity

The root package version starts at 1.0.0. Bump it and its lockfile when releasing a semantic version. The menu shows the version, build number and eight-character commit from the frontend bundle. Compare GET /version on both HTTPS hosts. Each returns version, build, commit, sha, timestamp and environment with no-store. Exclude both routes from any CDN or service worker cache. An open tab keeps its own build label until reloaded.

Use npm run dev or npm run build in each package. Both generate their own ignored build-info.json before compilation. Local builds use Git when available, otherwise unknown, a millisecond build number and local environment. For manual Docker builds export BUILD_SHA=$(git rev-parse HEAD), BUILD_NUMBER=$(date +%s), BUILD_TIMESTAMP=$(date -u +%FT%TZ) and BUILD_ENV before Compose builds both images. Docker has no Git history. CI supplies these automatically and shares one timestamp per pair.

## SSH through Systems Manager

Preserve main-only branch rules and required approval on the production environment. Only deploy and connectivity request id-token write. Validation has read-only repository access. Both AWS jobs install or verify the [Ubuntu Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/install-plugin-debian-and-ubuntu.html) and use the [AWS CLI web identity provider](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-role.html) with a temporary runner-only token file. No permanent AWS keys or public SSH ingress are needed.

Confirm these production environment variables.

| Variable | Expected value |
| --- | --- |
| AWS_DEPLOY_ROLE_ARN | Existing role trusted for this repository and environment |
| AWS_REGION | ap-southeast-1 |
| EC2_INSTANCE_ID | i-085c6a11d295ad490 |
| FRONTEND_HOST and MULTIPLAYER_HOST | Bare DNS names matching .env.production |

The tunnel script also checks the region and instance against the reviewed target. DEPLOY_TARGET is unused. The [SSH session document](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-getting-started-enable-ssh-connections.html) is AWS-StartSSHSession. Confirm the deployment role can start sessions on that instance using that document and open the required session data channel. Limit session management to its own sessions. A successful administrator console session alone does not establish these permissions. Keep the existing instance role, online SSM agent, outbound HTTPS to SSM services and local sshd listening on port 22. No inbound rule changes.

Check role trust for sts:AssumeRoleWithWebIdentity, GitHub issuer https://token.actions.githubusercontent.com, audience sts.amazonaws.com and the exact production subject. The [GitHub subject format](https://docs.github.com/en/actions/reference/security/oidc) depends on repository settings. For this repository the expected forms are

- repo:AngPayas055@42253989/rumbarangay@1509497746:environment:production
- repo:AngPayas055/rumbarangay:environment:production for legacy subjects

Use the exact one reported by verification in the trust policy. Avoid wildcard matching. The environment occupies the subject suffix. The job and token checks separately require refs/heads/main. The diagnostic validates the issuer, audience, repository, IDs, branch and subject before STS verifies the token. It prints only the matched subject and a success message. Never print tokens, AWS credentials, environment dumps or SSH private keys.

## Manual prerequisites for an authorized administrator

1. Generate a dedicated key on a trusted workstation. Use a fresh filename and an empty passphrase for unattended use. Keep its private half outside the checkout.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/rumbarangay_actions -C rumbarangay-actions
```

2. Through an independently authenticated Session Manager console, as ubuntu, ensure ~/.ssh is mode 700 and authorized_keys is mode 600, owned by ubuntu. Append one line consisting of restrict followed by a space and the complete .pub line. Preserve existing keys. SSH forwarding and PTY are unnecessary. Save the full multiline private key with header and footer as the production environment secret DEPLOY_SSH_KEY.
3. From the trusted instance console verify the host fingerprint and generate the exact DEPLOY_KNOWN_HOSTS environment secret line. This uses the server's public key, separate from the Actions identity.

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
awk '{print "i-085c6a11d295ad490", $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
```

On key rotation repeat verification before replacing the secret. Never disable strict checking. The tunnel pins the instance ID as HostKeyAlias and accepts only Ed25519.

4. Install Node.js 22 and npm through an approved package source for Ubuntu 24.04. Make both available to non-interactive ubuntu SSH sessions. From /home/ubuntu/rumbarangay run npm ci --ignore-scripts --no-audit --no-fund as ubuntu after reviewing the locked dependencies. This refreshes host node_modules for the Colyseus probe. It does not update container images. Verify node -v, npm -v and node -e "require('colyseus.js')".
5. Confirm Docker Engine, Compose v2 with --wait, Git, tar, gzip, Bash and flock. The release requires non-sudo Docker access. Membership in docker is root-equivalent. After explicit approval an administrator can use sudo usermod -aG docker ubuntu and test docker info in a new login. Ensure ubuntu can read .env.production, write the deployment directory and access both HTTPS domains. Check disk capacity for incoming and recovery images. Keep the existing TLS, DNS, renewal, proxy and network configuration.

## Verification and staging

To repeat the connectivity check, manually run **Verify production connectivity** on main and approve the protected environment. It runs read-only checks over pinned SSH. No upload, Docker load, container change or room creation occurs. SSH success followed by a failed readiness step is expected until the prerequisites above are complete. Resolve missing tools or permissions and rerun. If authentication fails, check the matched subject, trust policy, SSM document permissions, sshd and both key types in order.

The 58fad30 Compose file uses project rumbarangay, services frontend and backend and rumbarangay-frontend and rumbarangay-backend images selected by RELEASE. The only Compose differences in this branch are build arguments. The older host file can activate prebuilt images with RELEASE and --no-build. First preflight and rollback allow older images without /version. The candidate must serve matching metadata. Confirm live configuration has no drift from this baseline. Keep a reviewed probe copy available for manual recovery because 58fad30 lacks deploy/probe.cjs.

Run bash deploy/ssm-test.sh, bash deploy/release-test.sh and bash deploy/check-local.sh on a disposable Linux Docker runner with free ports 80 and 443. Never run check-local.sh on production. Rehearse using an existing isolated staging host with separate credentials, TLS and matching Compose configuration. Keep the production workflow target fixed. Use a separately authorized staging tunnel and load both staging images tagged with the full SHA. Copy reviewed release.sh and probe.cjs to staging deploy/ and run

```bash
PROBE_ENV=staging bash deploy/release.sh FULL_SHA BUILD_NUMBER PLAY_HOST ROOMS_HOST
```

Use BUILD_ENV=staging, matching production-style build arguments and staging DNS. Repeat with an incorrect build number, confirm a failed exit, restored image IDs, HTTPS and WSS. Review the staging results before approving a rollout. Keep direct pushes to main blocked.

## Operation and recovery

GitHub serializes deployments. The runner checks main before transfer and again before activation, streams SHA-tagged images over pinned SSH and sends temporary scripts. The host takes a lock, checks the existing game, health and private WebSocket room, then tags the actual running image IDs for recovery. Only frontend and backend are updated. Brief downtime is possible and replacing the in-memory backend ends active races. Notify players before merging.

After Compose health checks, the host requests the game and backend health over HTTPS, compares both version responses to each other and the expected commit and build, and creates and leaves a private room over WSS. Failed activation or exhausted probe retries trigger restoration of both saved images and another connectivity check. A failed deployment stays red even after successful recovery. Preflight failures leave running containers untouched.

The host checkout and .env.production stay unchanged. For subsequent manual Compose operations use the recorded tag to avoid reverting to the original RELEASE. Avoid the manual update procedure in sections 6 and 7 while automation is active.

```bash
cd ~/rumbarangay
export RELEASE=$(cat .active-release)
docker compose --env-file .env.production ps
```

Use Session Manager as ubuntu for recovery. For failed rollback, power loss, forced termination or manual recovery, disable the repository switch, ensure no rollout is running, inspect logs and verify .previous-release against retained image tags. On the host run the following with the real names and a reviewed copy of the probe.

```bash
set -e
cd ~/rumbarangay
export RELEASE=$(cat .previous-release)
test -n "$RELEASE"
docker compose --env-file .env.production up -d --no-build --pull never --no-deps --wait frontend backend
node deploy/probe.cjs https://PLAY_HOST https://ROOMS_HOST
printf '%s\n' "$RELEASE" > .active-release
```

Keep the previous pair until recovery is verified. Monitor disk usage and remove obsolete tags selectively. Never prune the recovery images during a rollout. The temporary script transfer does not install a permanent copy of the probe.

## Optional managed database

Follow [PostgreSQL operations](POSTGRES.md) before installing host overlays. Keep accounts disabled. Use its stack-aware rollback commands on managed hosts.
