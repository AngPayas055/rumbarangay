# Reviewed application releases

Deployment is off by default. Keep the repository variable PRODUCTION_DEPLOY_ENABLED unset until review and staging validation are complete. The target is the existing single-host layout in [DEPLOYMENT.md](DEPLOYMENT.md). Verify it against the actual EC2 instance before enabling. This workflow does not provision infrastructure or apply changes to Compose, Nginx, DNS, environment files or certificates.

## Build identity

The root package version starts at 1.0.0. Bump it and its lockfile when releasing a semantic version. The menu shows the version, build number and eight-character commit from the frontend bundle. Compare GET /version on both HTTPS hosts. Each returns version, build, commit, sha, timestamp and environment with no-store. Exclude both routes from any CDN or service worker cache. An open tab keeps its own build label until reloaded.

Use npm run dev or npm run build in each package. Both generate their own ignored build-info.json before compilation. Local builds use Git when available, otherwise unknown, a millisecond build number and local environment. For manual Docker builds export BUILD_SHA=$(git rev-parse HEAD), BUILD_NUMBER=$(date +%s), BUILD_TIMESTAMP=$(date -u +%FT%TZ) and BUILD_ENV before Compose builds both images. Docker has no Git history. CI supplies these automatically and shares one timestamp per pair.

## Review and setup

1. Protect main with required pull requests, reviewer approval for workflow and deploy changes, and the existing production validation job. Any push to main qualifies, including direct pushes if branch rules allow them. Feature pushes, pull requests and manual runs cannot deploy. Review the workflow and run validation first. The disposable TLS test uses loopback hosts. Production images are rebuilt from the same commit with the real lobby URL.
2. Create a GitHub environment named production restricted to main. Configure environment variables FRONTEND_HOST and MULTIPLAYER_HOST as bare DNS names matching .env.production. Use required reviewers for an initial supervised release. Keeping reviewers requires approval on every run.
3. Set three environment secrets. DEPLOY_TARGET is user@host with SSH on port 22. DEPLOY_SSH_KEY is a dedicated multiline private key for that account. DEPLOY_KNOWN_HOSTS is the matching OpenSSH known_hosts line verified via a trusted EC2 console or administrator. Install the public key in the account's authorized_keys. Disable forwarding and PTY for this key. Keep credentials out of the repository.
4. Use an x86-64 Ubuntu host with Docker Compose v2, flock, Bash, tar, Node 22 and the existing healthy TLS stack in ~/rumbarangay under that account. The account needs noninteractive Docker access, which is root-equivalent. From a reviewed checkout in that directory run npm ci --ignore-scripts --no-audit --no-fund once to install the locked Colyseus client for the probe. Verify node -e "require('colyseus.js')" over noninteractive SSH. Confirm sufficient disk for incoming and retained images, DNS resolution and HTTPS access to both public hosts from EC2. Keep app ports private. No AWS API credentials or registry are used.
5. The deploy runner must reach SSH. Use a dedicated GitHub runner with fixed outbound IP or private routing and change only the deploy job's runs-on label accordingly. Allow that source in the security group alongside administrator access. Standard hosted runners may lack access under the existing SSH rules. Keep SSH closed to unrestricted internet access. Keep ports 80 and 443 and Certbot renewal as documented.
6. Rehearse on an isolated matching staging host with separate DNS, TLS and credentials. Run bash deploy/release-test.sh and the disposable Docker test. For a staging rollout, load both staging images tagged with the full SHA, copy the reviewed release.sh and probe.cjs under deploy/ there, then run PROBE_ENV=staging bash deploy/release.sh FULL_SHA BUILD_NUMBER PLAY_HOST ROOMS_HOST with matching staging build arguments. Repeat with an intentionally wrong build number to verify restoration. Check both running image IDs and TLS afterwards. Review results before setting the **repository** variable PRODUCTION_DEPLOY_ENABLED to true. The next qualifying main push triggers deployment.

## Operation and recovery

GitHub serializes deployments. The runner checks main before transfer and again before activation, streams SHA-tagged images over pinned SSH and sends temporary scripts. The host takes a lock, checks the existing game, health and private WebSocket room, then tags the actual running image IDs for recovery. Only frontend and backend are updated. Brief downtime is possible and replacing the in-memory backend ends active races. Notify players before merging.

After Compose health checks, the host requests the game and backend health over HTTPS, compares both version responses to each other and the expected commit and build, and creates and leaves a private room over WSS. Failed activation or exhausted probe retries trigger restoration of both saved images and another connectivity check. A failed deployment stays red even after successful recovery. Preflight failures leave running containers untouched.

The host checkout and .env.production stay unchanged. For subsequent manual Compose operations use the recorded tag to avoid reverting to the original RELEASE. Avoid the manual update procedure in sections 6?7 while automation is active.

```bash
cd ~/rumbarangay
export RELEASE=$(cat .active-release)
docker compose --env-file .env.production ps
```

For failed rollback, power loss, forced termination or manual recovery, disable the repository switch, ensure no rollout is running, inspect logs and verify .previous-release against retained image tags. On the host run the following with the real names and a reviewed copy of the probe.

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
