# Player accounts and multiplayer history

Accounts are opt-in on the backend. With ACCOUNTS_ENABLED unset, the server works without PostgreSQL, a mail server or an outbox. Existing guest play and single-player records work as before. This branch does not enable production services.

## Local stack

Use Docker Compose v2, Node 22 and free loopback ports 3000, 2567 and 8025. Stop any standalone development backend on 2567 first. Run these commands from the directory containing package.json. Generate the ignored password file **once** per volume. The generator refuses to overwrite it.

```sh
npm ci
node scripts/accounts-env.mjs
docker compose --env-file .env.accounts -f compose.accounts.yaml up -d --build --wait
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Use http://127.0.0.1:3000 and leave NEXT_PUBLIC_LOBBY_URL unset. Keep the browser and lobby on the same hostname. The local backend runs migrations before listening. PostgreSQL 17 lives on an internal network without published ports. Only the backend and the Mailpit inbox publish loopback ports. Mailpit captures mail and never needs a real recipient.

1. Choose **Sign in**, then **Create account**. Use a test address and a unique test password with at least 12 characters.
2. Open [Mailpit](http://127.0.0.1:8025), follow the link and press **Verify email**. Sign in using the username or email. Reload and select the username to see the profile.
3. Use a separate browser profile or private window for another player. Signed drivers use the reserved @username label. Choose **Switch to guest** for an uncredited seat. Race and rematch, return to the main menu and reopen the profile. The latest ten races appear alongside lifetime totals.
4. Try **Forgot password** and follow the new email link. Successful reset invalidates all existing sessions. Sign out ends only the current session.

To pause the stack while retaining data, run the following. Keep .env.accounts with the local volumes. Never commit it, forward the test inbox or expose the database port.

```sh
docker compose --env-file .env.accounts -f compose.accounts.yaml down
```

To verify persistence, start the stack again without regenerating the password and sign back in. Rebuild after backend changes. Use a different project name and separate credentials for any isolated test data.

## Behavior and security

- PostgreSQL enforces case-insensitive username uniqueness and normalized email uniqueness. Argon2id uses 64 MiB, three iterations and one lane. The backend limits account operations per IP and login name or mail recipient, bounds concurrent account work, checks exact allowed origins and accepts JSON POSTs only. Limits are per server process.
- Email verification links last 24 hours. Reset links last 30 minutes. Links use fragments that the UI removes before sending the token in a POST body. Only digests are stored. Tokens are single use. The user can request a replacement if delivery fails.
- Each login issues a random 32-byte session secret in a host-only HttpOnly SameSite=Strict cookie, valid for 14 days. Production uses Secure and the __Host- prefix. Development uses a separate local cookie. The browser and room service must be same-site with HTTPS in production. Profiles are owner-only. No email, credential digest or account ID enters a public player snapshot.
- The Colyseus service resolves an account from its cookie at matchmaking, validates signed reconnects and rechecks sessions before each start. Guests cannot choose a verified handle. Each registered account can occupy one seat per room. Session expiry or logout during a race does not erase that race's attribution. It prevents subsequent authenticated starts.
- The server snapshots the starting grid and allocates a race UUID for each run with members. Guest seats count toward grid size and on-track positions. No guest result is persisted. Only the server's final standings enter the history writer. One transaction stores the race and all member rows. A retry with the same race UUID cannot double count. DNF includes departures after grace expires, voluntary departures before finishing and timeouts. Win rate uses victories divided by all registered starts with recorded results, including DNF. Personal bests use completed race times in milliseconds.
- During a database outage, authentication and new account-backed race starts fail closed. Guest-only games continue. Completed standings are written to the private result volume before database work. The worker replays files on start and every ten seconds, deleting them after commit. Monitor queue age, disk space, database availability and storage errors. If storage fails too, a direct transaction is attempted. Simultaneous database and disk failure can lose results. Active races remain in memory and cannot survive a server restart.

## Testing

The read-only **Isolated player accounts** workflow runs on pushes to feature/player-accounts. It uses an ephemeral project, random credentials, PostgreSQL, Mailpit, browser automation, a database interruption and container recreation. Its cleanup removes only disposable CI volumes. Do not run scripts/test-accounts.sh against a development or live stack. The existing TLS regression suite runs separately after the account stack shuts down.

For a disposable local stack with the frontend running, use **node accounts-test.mjs** from the root. It creates a test account, exercises the registered and guest paths, and deliberately reaches the rate limit. Allow one minute before repeating. Set TEST_BROWSER=chromium for Playwright Chromium instead of Edge. Use **npm --prefix backend ci** and **npm --prefix backend test** for guest, connection and physics tests.

## Backup and recovery rehearsal

Keep encrypted database backups and copies of the pending result volume outside the instance. Restrict access to the database operator. Schedule daily logical backups plus point-in-time recovery where available. Define retention and recovery targets before launch. Quiesce new writes for a coordinated backup, drain pending results if possible and retain any remaining queue files. Example for the local sandbox, using a private backup directory outside Git and Docker's binary-safe file copy.

```sh
docker compose --env-file .env.accounts -f compose.accounts.yaml exec -T postgres pg_dump -U rum -d rum -Fc -f /tmp/players.dump
docker compose --env-file .env.accounts -f compose.accounts.yaml cp postgres:/tmp/players.dump ../players.dump
docker compose --env-file .env.accounts -f compose.accounts.yaml cp backend:/app/backend/outbox ../pending-results
```

Restore into a fresh isolated database. The following commands use a separate database name for local verification only.

```sh
docker compose --env-file .env.accounts -f compose.accounts.yaml exec -T postgres createdb -U rum rum_restore
docker compose --env-file .env.accounts -f compose.accounts.yaml exec -T postgres pg_restore -U rum -d rum_restore --exit-on-error --no-owner /tmp/players.dump
docker compose --env-file .env.accounts -f compose.accounts.yaml exec -T postgres psql -U rum -d rum_restore -c 'SELECT count(*) FROM race_results'
```

For a new host copy the saved dump back to /tmp/players.dump first. Compare schema checksums, account and result counts, sample statistics and referential integrity against the backup. Invalidate restored sessions and outstanding tokens before cutover. Restore pending files with backend-only permissions and replay against the restored database. Preserve the original database until review. Treat dumps as sensitive even after token revocation.

## Future production change requiring separate approval

1. Rehearse against an isolated restore. Provision private PostgreSQL, encrypted volumes, backup monitoring and a real authenticated SMTP relay only after approval. Use a separate migration owner and a least-privilege runtime role. Keep DATABASE_URL, SMTP_URL and MAIL_FROM in the operator's secret store. Require TLS with certificate verification, same-site game and room hosts, the exact FRONTEND_ORIGINS allowlist and a trusted proxy overwriting client IP headers. Never use the local Compose file, Mailpit or development cookies in production.
2. Review the existing host Compose layout and connectivity separately. Add private database and mail connectivity and a durable node-writable RESULT_OUTBOX mount shared across releases. The current isolated room network needs explicit connectivity before accounts can be enabled. Keep the database outside the frontend/backend replacement lifecycle.
3. Preserve branch protection, required validation, environment approval and the host lock. Back up before migration. Run **node dist/backend/migrate.js** from /app/backend in the reviewed SHA-tagged image as a separate one-shot task under that lock before application activation. It checks ordered SQL files against schema_versions and applies new versions transactionally under an advisory lock. Never edit applied migrations. Use additive changes compatible with both image pairs and defer destructive cleanup to a later approved release.
4. Abort on migration failure. Deploy with accounts disabled first. After separate approval enable ACCOUNTS_ENABLED=1 and verify the database, mail delivery, a canary login, guest play, a member race and its persisted history alongside existing HTTPS, WSS and version probes. The existing health endpoint checks the game service only.
5. On failure disable account access, retain the outbox and use the existing image rollback procedure in [AUTOMATION.md](AUTOMATION.md). Leave compatible schema changes in place. Do not automatically restore an older database over new results. For data corruption, stop writes, restore separately, reconcile pending results, validate and obtain approval before switching databases.
