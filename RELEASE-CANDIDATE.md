# RUMBARANGAY controlled release review

**Hold for review.** The application snapshot is ac12c26 on feature/production-postgres, based on de1211d. Rebuild and recheck the final approved SHA before promotion. No production state was queried. Do not infer approval from local test results.

## Scope

- e5ee55b adds player control storage, owner checks and profile layout fixes.
- a4b3c6e adds separate desktop and mobile preferences, input rebinding, tilt, mobile layout and automatic acceleration. The new default also applies to legacy profiles with the old auto flag. Players can turn it off in Settings. Old explicit off choices cannot be distinguished from the former default.
- e21a5e1 removes the on-road nitro ceiling while retaining tank duration, braking and grass limits. Launch audio uses the existing samples. Earlier personal bests remain recorded under different tuning.
- ac12c26 adds public discovery, direct kart selection, visible readiness, a server countdown, live standings, spectator controls and same-tab return to a connected race. The room directory is process-local. Refreshing the tab can lose the connection. Leaving a room retires the driver.
- All 61 original paths were reviewed. 54 belong to the release. Four operational PostgreSQL documents and three separate recovery scripts remain local and uncommitted. The initial snapshot predates the dependency fixes below. Workflows are unchanged. No embedded secrets or temporary files identified in the candidate. Only the grace default changed in the deployment templates. The two additional test corrections cover manual throttle during fullscreen prompts and the third migration in Docker validation.

## Local evidence

- Frontend and backend TypeScript and lint passed. Gameplay regression and eight backend tests passed, including simultaneous joins, private visibility, server authority, finalization, reconnect grace and 2/4/8 clients.
- Edge passed smoke, startup, circuits, effects, fullscreen, garage, minimap, mobile, controls, nitro, quick, rush, trial, multiplayer, accelerated race completion and accounts suites. Four simultaneous touches, mirrored controls, steering calibration and fallback were simulated. Quick-race samples were about 135 desktop and 144 touch-emulated frames/s on the test PC. These are short desktop samples. Device thermals, frame pacing, radio interruptions and physical tilt remain unverified.
- Server input lock and ordered finishes passed. Spectators received peer-only frames, cycled targets and sent no driving inputs. A two-browser AI race covered finish, standings, rematch and DNF. Kart changes propagated and cleared readiness. Normal acceleration resumed after braking. Straight-line boost exceeded the former 220 km/h ceiling and slowed after fuel depletion.
- Isolated PostgreSQL 17 passed fresh installation, upgrade with existing player and result, repeated migration, intentional DDL failure rollback, runtime privilege checks, outage and two-result outbox replay, and synthetic dump/restore. Account tests used captured mail. Session expiry, origin enforcement, rate limiting, owner isolation, offline retry and duplicate-result protection passed.
- Static Compose and workflow YAML checks, shell syntax, mocked release rollback, mocked SSM/OIDC checks and synthetic escrow comparisons passed. Standalone Next and backend builds with existing dependencies passed loopback version, health, private room and disabled-account probes. No real AWS operation or recovery rehearsal was performed.

## Backend dependency stabilization

Full and runtime npm audits went from two high and four moderate package findings to zero. Frontend audits remained clean. These are dependency findings. Code review found no player-controlled path to the affected operations.

- Direct [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) 3.25.76 to 4.6.6 (high). Current request validation uses bounded objects and scalars without the affected collection constraints.
- Transitive [semver](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) 7.5.4 to 7.8.6 (moderate). The scoped override covers @pm2/io 6.1.0, which checks runtime versions against fixed ranges.
- Transitive [Nano ID](https://github.com/advisories/GHSA-xwg4-73v4-xw9w) 2.1.11 to 3.3.18 (high). Colyseus selects ID sizes internally. The other three moderate findings were inherited through @pm2/io, @colyseus/core 0.16.26 and @colyseus/ws-transport 0.16.5.
- Core 0.16 calls the CommonJS export directly. The private backend/compat adapter forwards to the named Nano ID function via the secure-id alias. npm resolves the override relative to node_modules/@colyseus/core. Keep install-links enabled for clean builds and pruning. Remove this adapter when upstream supports the patched API. The registry package was also audited directly.

## Personal best compatibility

The boost change makes times across builds non-comparable. Local quick and trial keys include physicsVersion, currently 1 for both tunings. Existing PostgreSQL results lack that tag. Keep all records and lifetime totals. Treat mixed or untagged times as historical, including pre-release runs. Never infer tuning from a timestamp or assign an old queued result the processing server's version.

Before ranking, allocate physics version 2 for the new tuning in the shared rules. Retain legacy local keys and expose old bests separately. Capture the version on the server at race start, carry it through the outbox and store it in an additive nullable race column. Leave unknown versions null. Compare only matching track and track version, rules, physics, mode, distance and vehicle class. Separate lap and total times. This is a recommendation only. No history or schema was changed by this review.

## Open gates

1. Recheck audits on the approved build and keep dependency installation reproducible.
2. Docker, Compose, Buildx and WSL were unavailable here. Require clean Linux image builds, Nginx TLS/WSS and room stream validation, isolated container health, offline frontend, and the hosted disposable database backup, migration and rollback workflow. Keep its runner and identity restrictions. The separate accounts workflow is scoped to feature/player-accounts. Do not fake its branch or CI environment.
3. Complete the physical phone test below. Verify auto-throttle at GO, release after braking, both steering directions, frame pacing and reconnection over real Wi-Fi separately. Do not compare competitive records across builds without accounting for the boost change.
4. Preserve the existing production approval environment, release lock, backup preflight and recovery gates. The independent second offline copy and recovery verification remain pending. No account activation, automated backup scheduling, or production backup or migration is authorized by this review.

## Physical HTTPS tilt test

Use a dedicated Android test device, USB cable and a development certificate for **localhost** already trusted by that device. Keep the PEM chain and key outside the repository. Do not bypass browser warnings, disable secure-context requirements or distribute private keys. If no trusted test certificate is available, stop before device testing. The local relay was checked with an ephemeral test certificate and explicit client trust. Nothing was installed on a phone.

1. Confirm the Windows local game frontend listens on 127.0.0.1 port 13000. From the repository root run `node scripts/tilt-https.cjs "PATH_TO_LOCALHOST_CHAIN.pem" "PATH_TO_LOCALHOST_KEY.pem"`. This separate guest practice relay accepts GET requests on Windows loopback only. It does not proxy browser credentials, account POSTs or multiplayer sockets.
2. Connect USB, authorize debugging only on the trusted PC and use [Chrome device port forwarding](https://developer.chrome.com/docs/devtools/remote-debugging/local-server) to map device port 8443 to 127.0.0.1:8443. Open https://localhost:8443 in Android Chrome. Confirm the certificate is trusted. Do not open a firewall port or a public tunnel.
3. In Settings > Controls, tap Enable tilt and grant the [sensor permission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static) if prompted. Calibrate while neutral. Check the meter, dead zone and proportional steering in Practice, then repeat rotated 180 degrees. Check brake, drift and nitro together. Deny permission and confirm usable touch steering. Record device, browser, orientation and results. iOS Safari still needs its own trusted HTTPS device check.
4. Stop with Ctrl+C. Remove the forward, revoke USB debugging authorization and remove any temporary device trust. The ordinary HTTP LAN URL stays touch-only.

## Migration and rollback runbook

- Compare the approved host Compose files, database overlay, proxy, release scripts, protected environment and active image IDs against the candidate before any approved rollout. The transfer sends the images, driver and probe. It does not replace host configuration. Explicit GRACE_SECONDS overrides the 45-second template default. Keep one Colyseus process and verify the room stream behind Nginx with buffering off.
- Only under separate approval, drain rooms and prevent mixed clients. Confirm the previous image pair and release markers, database health and outbox durability. Use the existing managed release procedure with its locked encrypted backup and checks. Stop on missing prerequisites. Keep ACCOUNTS_ENABLED=0 and leave the mail overlay off.
- The migration runner verifies checksums and applies missing files in order. An empty schema needs 001 through 003. An intact 002 schema needs only 003_controls.sql. It adds players.controls as non-null JSONB with an empty object default and grants the runtime role column update via rum_migrate. Previously stored rows and results stay intact. Verify schema history, runtime db-check, disabled accounts, matching version probes, guest room joins and TLS/WSS before acceptance.
- If backup or migration preflight fails, stop before replacing application containers. After activation failure, the existing rollback trap restores both tagged images and probes them. For a later approved rollback use the recorded .previous-release pair through the existing host rollback procedure. Verify both image IDs and expected previous versions, health, guest joins, disabled accounts and persistent outbox. Keep the expanded schema. Do not run the older migration runner against the longer history, drop the column, delete volumes or replay backups automatically. If rollback fails, keep approvals paused and escalate for separate recovery authorization.
