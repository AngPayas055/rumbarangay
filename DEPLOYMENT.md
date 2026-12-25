# Rumbarangay on one Ubuntu EC2 instance

See [automatic deployment and rollback](AUTOMATION.md) before enabling CI releases or manually updating an automated host.

The Git root is the directory containing `package.json`, `compose.yaml`, `game/`, `shared/` and `backend/`. On the development PC it is named `frontend`. A fresh clone has no additional frontend subdirectory. Both Docker builds use this root as context. A backend-only checkout would omit the physics and three circuit files.

Use two distinct DNS names on one public IPv4 address. Examples below use `play.example.com` and `rooms.example.com`. Substitute names you control before requesting a certificate.

| Route | Destination |
| --- | --- |
| HTTPS game host | Nginx to Next standalone on frontend:3000 |
| HTTPS room host | Nginx to Colyseus on backend:2567 for /matchmake/ and /health |
| WSS room host | Same backend, including process ID, room ID and session query |
| HTTP on either host | ACME webroot, then HTTPS redirect after TLS activation |

Only Nginx publishes host ports. It joins separate internal Docker networks for the game and the room server. It resolves service names at request time so backend startup or replacement does not block the frontend. One backend owns all rooms in memory. Restarting it ends active drives.

## 1. Review and test before provisioning

The **Production Docker validation** GitHub Actions workflow runs on pushes to
`feature/multiplayer-foundation` and `main`, and on pull requests targeting
`main`. It also supports manual runs once the workflow is on the default branch.
After review, push the feature branch with `git push origin feature/multiplayer-foundation`.
Open the Actions tab and check the run for that commit before provisioning.
No AWS credentials, registry credentials or deployment secrets are required.

The Ubuntu runner uses Playwright Chromium and `deploy/check-local.sh`.
The script validates both Compose configurations, builds both images, starts
the TLS stack, checks container health and published ports, exercises WSS
driving, then stops the backend for single-player checks. Its exit trap
captures failures before teardown. The `compose-failure` artifact contains
up to 300 log lines per service for three days. For failures before any
containers start, use the failed step's build or installation output.

The stable single-player branch was `main` at `2b1060746942a0caf94d6d014daed4444e85ae33`. Its local tag is `v1.0.0-singleplayer`. The remote multiplayer baseline was `da744ea`. Confirm that the reviewed deployment commit is on GitHub before cloning on EC2. These are manual release steps on the developer machine.

```bash
git status -sb
git show -s --oneline v1.0.0-singleplayer
git ls-files Dockerfile backend/Dockerfile compose.yaml deploy backend shared public/geo
git log -1 --oneline
# After review only, publish the feature branch and preserve the tag remotely.
git push origin feature/multiplayer-foundation
git push origin refs/tags/v1.0.0-singleplayer
```

On a local Linux Docker host with Compose v2, Node 22, OpenSSL, curl, Microsoft Edge and free ports 80 and 443, run the disposable test from the Git root. The user running it needs Docker access. It builds both images, uses a one-day self-signed certificate, binds only loopback, drives two browser contexts, stops the backend, tests single-player and removes the test stack on exit. The TLS bypass is confined to test browser contexts.

```bash
npm ci
docker compose --env-file deploy/production.env.example config --quiet
bash deploy/check-local.sh
```

Local verification on the Windows development machine covered Compose rendering in both modes, Linux x64 npm lockfile dry runs, a standalone Next build, compiled backend, native Nginx template syntax, HTTP challenge serving and redirects, HTTPS and WebSocket upgrades. Tests used loopback upstream addresses and alternate ports in place of Docker DNS and privileged ports. Two independent Edge contexts created and joined a room, drove, and reconnected over TLS. An untrusted origin returned 403. With the backend stopped, all three modes passed on all three circuits in desktop and touch layouts. Docker Engine and WSL were unavailable. Container builds, Docker DNS, the disposable script end to end, public DNS and real certificate issuance remain to be verified.

## 2. EC2 and networking

Provision only after approval. A reasonable initial build host is Ubuntu Server 24.04 LTS x86-64 with 2 vCPUs, 4–8 GiB RAM and 30 GiB encrypted gp3 storage. Prefer 8 GiB for on-instance builds. These are starting estimates. Measure memory, disk, bandwidth, CPU credits on burstable instances and simulation rate before admitting more rooms. Instance time, storage, public IPv4 and transfer can incur charges.

Use a public subnet with an internet gateway, a stable public IPv4 address and an SSH key. Require IMDSv2. The app needs no AWS keys. Configure the [EC2 security group](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html) as follows.

| Inbound TCP | Source | Purpose |
| --- | --- | --- |
| 22 | Your administrator IP /32 only | SSH, omit if using configured Session Manager |
| 80 | 0.0.0.0/0 | HTTP challenge and redirect |
| 443 | 0.0.0.0/0 | HTTPS and WSS |

Leave 3000, 2567, 8080 and Docker management ports closed. Permit outbound DNS, package downloads, GitHub, container registries and certificate services. This configuration publishes IPv4 only. Create two A records pointing at the same address. Remove stale AAAA records unless IPv6 is separately configured and tested. Check both names from outside the instance. Use direct DNS during initial setup.

## 3. Install Docker and Certbot

Connect as ubuntu. The commands assume a fresh instance. For existing Docker packages consult the [Ubuntu installation instructions](https://docs.docker.com/engine/install/ubuntu/) before changing them. Keep Docker access restricted to administrators.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git certbot dnsutils
sudo install -d -m 0755 /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod 0644 /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker compose version
sudo docker run --rm hello-world
```

## 4. Clone and configure

Use a read-only GitHub deploy key if the repository is private. Never put tokens in the clone URL, build arguments or public variables. Replace the branch if the reviewed work has been merged elsewhere.

```bash
git clone --branch feature/multiplayer-foundation https://github.com/AngPayas055/rumbarangay.git ~/rumbarangay
cd ~/rumbarangay
git log -1 --oneline
test -f compose.yaml && test -f backend/Dockerfile
cp deploy/production.env.example .env.production
chmod 600 .env.production
nano .env.production
sed -i "s/^RELEASE=.*/RELEASE=$(git rev-parse --short=12 HEAD)/" .env.production
sudo mkdir -p /var/www/rumbarangay/.well-known/acme-challenge /etc/letsencrypt
```

Set FRONTEND_HOST and MULTIPLAYER_HOST to bare hostnames. Leave PROXY_MODE=bootstrap and PUBLIC_BIND=0.0.0.0 for initial issuance. Keep CERT_DIR=/etc/letsencrypt and ACME_DIR=/var/www/rumbarangay for the commands below. RELEASE identifies both images. Use the default TICK_HZ=30 and GRACE_SECONDS=15 unless testing a deliberate change.

Compose derives the browser variable NEXT_PUBLIC_LOBBY_URL as `wss://MULTIPLAYER_HOST` and the server allowlist FRONTEND_ORIGINS as `https://FRONTEND_HOST`. Changing the room hostname requires rebuilding the frontend. A change to either name also requires updating DNS, certificates and the proxy. TRUST_PROXY=1 relies on private backend access and Nginx overwriting X-Real-IP. Keep the backend unexposed. Local development env examples are separate.

Define this helper again after reconnecting via SSH. Use the actual names for PLAY and ROOMS.

```bash
cd ~/rumbarangay
dc() { sudo docker compose --env-file .env.production "$@"; }
PLAY=play.example.com
ROOMS=rooms.example.com
dig +short A "$PLAY"
dig +short A "$ROOMS"
dc config --quiet
dc pull nginx
dc build --pull frontend backend
dc up -d --wait nginx
dc exec -T nginx nginx -t
echo ready | sudo tee /var/www/rumbarangay/.well-known/acme-challenge/check
curl -fsS "http://$PLAY/.well-known/acme-challenge/check"
curl -fsS "http://$ROOMS/.well-known/acme-challenge/check"
```

Both checks should return ready. Repeat the curl checks externally. Other HTTP paths return 503 until TLS is enabled. The health probe is private to Nginx.

## 5. Issue TLS, start the application and renew

Use [Certbot webroot mode](https://eff-certbot.readthedocs.io/en/stable/using.html) with a fixed certificate name. The full certificate directory is mounted read-only so the live symlinks resolve. Keep port 80 accessible for renewal.

```bash
sudo certbot certonly --webroot -w /var/www/rumbarangay \
  --cert-name rumbarangay -d "$PLAY" -d "$ROOMS" \
  --email admin@example.com --agree-tos
sudo test -s /etc/letsencrypt/live/rumbarangay/fullchain.pem
sudo test -s /etc/letsencrypt/live/rumbarangay/privkey.pem
sed -i 's/^PROXY_MODE=.*/PROXY_MODE=tls/' .env.production
dc run --rm --no-deps nginx nginx -t
dc up -d --no-build --wait
dc ps
curl -fsSI "https://$PLAY/"
curl -fsS "https://$ROOMS/health"
```

Replace the example email before running Certbot. Expect HTTP 200 and an OK JSON health response. The [Nginx WebSocket configuration](https://nginx.org/en/docs/http/websocket.html) passes Upgrade and Connection headers. Test two independent browsers, switch circuits, copy a room code, join, ready both players, prepare and drive. Check for HTTP 101 on the secure game socket and confirm both minimaps move. A public test should never disable certificate verification.

Install the renewal hook once. It finds the running proxy by Compose project and service labels and tests the config before reloading.

```bash
sudo install -d /etc/letsencrypt/renewal-hooks/deploy
sudo tee /etc/letsencrypt/renewal-hooks/deploy/rumbarangay > /dev/null <<'HOOK'
#!/bin/sh
set -eu
id=$(docker ps -q --filter label=com.docker.compose.project=rumbarangay --filter label=com.docker.compose.service=nginx)
test -n "$id"
docker exec "$id" nginx -t
docker exec "$id" nginx -s reload
HOOK
sudo chmod 0755 /etc/letsencrypt/renewal-hooks/deploy/rumbarangay
sudo /etc/letsencrypt/renewal-hooks/deploy/rumbarangay
sudo systemctl enable --now certbot.timer
sudo certbot renew --dry-run
```

## 6. Monitor and update

Run `dc ps`, `dc logs --tail=100 nginx backend frontend` and `sudo docker stats --no-stream`. Each service rotates three 10 MB JSON log files. Restart policy is unless-stopped. Health probes report failures. Docker does not automatically restart a running process solely because it becomes unhealthy. Investigate logs and restart the affected service as needed. Nginx omits query strings from access logs. Treat error logs as sensitive.

Before updates, warn players that changing the backend ends their sessions. Keep the prior release images and private environment file. From a clean checkout, replace REVIEWED_SHA with the full reviewed commit. Run each stage only after the previous one succeeds.

```bash
git status --short
git fetch origin
git rev-parse HEAD > "$HOME/rumbarangay.previous"
cp -p .env.production "$HOME/rumbarangay.previous.env"
git switch --detach REVIEWED_SHA
sed -i "s/^RELEASE=.*/RELEASE=$(git rev-parse --short=12 HEAD)/" .env.production
dc config --quiet
dc build --pull frontend backend
dc run --rm --no-deps nginx nginx -t
dc up -d --no-build --wait frontend backend
dc up -d --force-recreate --wait nginx
dc ps
curl -fsS "https://$ROOMS/health"
```

Recreating Nginx regenerates its templates and briefly interrupts connections. Skip proxy recreation for app-only updates when proxy settings and files are unchanged. Repeat the two-browser checks. Keep an eye on disk space and retain known-good image tags.

## 7. Rollback

For a failed release, restore the previous commit, matching environment and retained images. Do not prune the old images before verifying the new release. If the certificates or domains changed, confirm the restored names are covered first.

```bash
git switch --detach "$(cat "$HOME/rumbarangay.previous")"
cp -p "$HOME/rumbarangay.previous.env" .env.production
dc config --quiet
dc run --rm --no-deps nginx nginx -t
dc up -d --no-build --pull never --force-recreate --wait
dc ps
```

If an image is missing, rebuild from the restored checkout with `dc build frontend backend` before retrying. For a room outage, leave the frontend and proxy running and use `dc stop backend` followed by `dc up -d backend` after repair. The game loads independently. The original single-player tag predates Docker and is a source recovery point. A deployment rollback should use a tested Compose release.
