# Social release readiness · 29 December 2026

**Hold production promotion.** The live production backend reported `1ead180`, matching origin/main. Beta previously passed on `4d22057` in run 52277277172. That run predates the local login and interface corrections. The new candidate needs its own immutable build and approval.

## Evidence

- Production home and rooms health returned HTTP 200. Current production backup freshness and live schema still need host confirmation.
- Frontend build, type checks, lint, game tests, nine backend gameplay tests and three database-backed account/social tests passed. Restricted logins return 403 only after password verification. No session is created for a banned or suspended player.
- Chrome with simulated account responses passed at 1280×720, 844×390 and 568×320. The checks include wrong passwords, bans, protected reset links, opening and sending chat, preserving a draft on outside tap, and dismissing Friends, room selection and settings. Run a local production build on loopback port 3157 and use `node social-ui-test.mjs` with Playwright Chromium or set `CHROME_CHANNEL=chrome` for installed Chrome.
- Disposable PostgreSQL 17 passed an upgrade from 001–003 with an existing player. A forced error after 006 rolled back the whole migration transaction. A clean upgrade, repeat migration, runtime permission check and isolated restore of the pre-upgrade dump passed. This local fixture did not exercise production S3 or recovery keys.

## Before approval

1. Validate the corrected candidate on beta, including touch input and the software keyboard on a physical phone. Confirm the release pin references the corrected game commit. Do not reuse an older artifact or approval. Exclude local infrastructure and recovery work from the release.
2. Require the production Docker workflow on the proposed main change. Confirm Compose, HTTPS/WSS, app rollback, failure injection after 006, and encrypted database and queue recovery using the isolated S3 emulator. Docker was unavailable locally.
3. Confirm the existing production timer and last completed job, expected 001–003 hashes, production image identities and available capacity. The local operator file `ProductionReadiness.sh` checks the baseline, container health, schema hashes and recent scheduled job evidence without writes. Inspect any mismatch before continuing. Verify the latest complete backup with existing authorized recovery access, including object versions and both ciphertext hashes against the manifest. Keep the recovery identity offline except during the authorized procedure. The deferred second independent recovery copy remains a risk.
4. Obtain explicit approval for merge and production deployment including migrations. Keep the protected production environment, production SMTP, beta isolation, release lock and existing recovery controls intact. No beta data, tester identities or staff assignments transfer to production.

## Cutover and rollback

- Schedule a quiet window with no active races. Under the existing release lock, require a healthy baseline and a fresh production backup. The release script encrypts the database and outbox with the production recipient, submits checksummed uploads and writes the completion manifest last. It does not perform an independent restore before migrating. Stop on failed checks. Keep the previous image references and completed backup prefix.
- Apply only 004 (friendships), 005 (blocks, messages and reports) and 006 (staff roles, restrictions and audit). They create new tables and indexes with scoped runtime grants. Foreign keys can briefly lock existing tables. The migrator checks history and checksums, uses an advisory lock and a three-second lock timeout, and runs inside one transaction. Keep staff assignments empty unless separately authorized.
- Require runtime and mail checks, matching frontend/backend version, health, guest WSS, account login, Friends and private messaging. Check the next scheduled backup and rehearse the expanded schema on an isolated restore. Recheck beta health and isolation.
- A failed migration rolls back the transaction. A post-commit failure leaves the expanded schema in place. Before activation the old apps remain running. After activation use the existing release rollback to restore both prior images and probe them. Keep PostgreSQL, outbox and all new records. The older backend does not enforce 006 restrictions. If restrictions have been issued, contain account access under the approved incident procedure before allowing old logins.
- If rollback fails or data integrity is uncertain, stop and preserve the live volumes and queue. Use a separately authorized isolated recovery with the pinned encrypted database, queue and manifest. Verify schema, grants, counts and outbox, invalidate sessions and tokens, and reconcile writes since the snapshot before any separately approved database cutover. Never restore over the live database as a routine rollback.
