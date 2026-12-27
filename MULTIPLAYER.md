# Multiplayer rooms

The Git root is the existing frontend directory. Local tag `v1.0.0-singleplayer` points to `2b1060746942a0caf94d6d014daed4444e85ae33` on main. Multiplayer work lives on `feature/multiplayer-foundation`.

## Local development

Use Node 22.17 or compatible newer Node 22 and npm. Run these commands from the Git root in separate terminals.

```sh
npm ci
npm run dev
```

```sh
cd backend
npm ci
npm run dev
```

The backend compiles once and watches its compiled JavaScript. After editing TypeScript, rerun `npm run build` in backend or run `npx tsc --watch` there in another terminal. The server needs the shared protocol, game physics and circuit files. It runs without Next or the frontend dependency install.

Use http://localhost:3000 and check http://localhost:2567/health. Defaults work without env files. For overrides copy the root .env.example to .env.local and backend/.env.example to backend/.env. Restart after changing settings.

| Variable | Default | Purpose |
| --- | --- | --- |
| NEXT_PUBLIC_LOBBY_URL | ws://localhost:2567 | Public backend address embedded at frontend build time |
| PORT | 2567 | HTTP and WebSocket port |
| FRONTEND_ORIGINS | http://localhost:3000,http://127.0.0.1:3000 | Comma-separated browser origins including scheme and port |
| TICK_HZ | 30 | Fixed simulation rate. Supported values are 20, 24, 30, 40 and 60 |
| GRACE_SECONDS | 60 | Reconnection seat hold, 1 through 120 seconds |

For a phone on a LAN, use the development machine's reachable address in the public URL and add the phone's frontend origin to the allowlist. Clipboard access can require HTTPS. The code remains selectable.

## How to play and how state works

1. Open Multiplayer in two browser sessions. Sign in or enter guest nicknames. Choose **Public** and **Create Room** in one, then select **Join** beside the host in the other. **Private** is the default and requires sharing the six-character code. Codes work for either visibility.
2. The host selects San Juanico, Marilaque Mountain or Route 955 Highland. A circuit change clears everyone's readiness. Open Garage to change the current kart or paint. Opening it clears your ready flag. Closing it sends your selected model and body, accent and spoiler colors. Garage preferences are shared with single-player.
3. Each driver selects Ready. At least two drivers must be present, connected and ready. Only the host can enter preparation. The room locks and each browser loads the selected circuit. Every scene must render and report ready before the server starts driving. A failed load, departure during preparation or 60-second timeout returns the group to the lobby.
4. Once everyone loads, the server holds the grid through **3, 2, 1**. Inputs and race timing start at **GO!**. Use the usual controls. Pause releases your inputs while other drivers continue. Pause > Main Menu keeps your seat connected with idle controls while the race continues. Choose Return to Race to resume, or Leave Room to retire. Refreshing the page ends this in-memory connection. There are no collisions between karts or late joins during a race.
5. Each featured circuit requires one lap. Cross the ordered checkpoints (88 on San Juanico, 83 on Marilaque and 92 on Highland) before crossing the finish line forward. The initial grid crossing, reverse crossings and recovery jumps do not count. The server times each driver from the shared start and interpolates the crossing within a physics step. Equal unrounded times retain grid order.
6. Finishers see confirmed standings over a live chase view. Use the arrows to follow a different racer and **Minimize** to hide the table. The camera follows another active racer if the current target disconnects or finishes. Spectators send no driving inputs. The race ends when everyone has finished or retired, two minutes after the winner, or 30 minutes after the start, whichever comes first. Drivers who leave or exhaust reconnect grace before finishing are marked DNF. Running out of time also counts as DNF. Recorded finishes survive departures for the rest of that run.
7. Select **Back to lobby** to return unready or **Ready for rematch** to return ready. Once everyone is ready the host selects **Prepare race**. The room code stays the same and all timing, checkpoints, inputs and results start fresh.

The browser subscribes to server-sent events at `GET /rooms` while choosing a room. Only public rooms appear. Each entry shows the host's display name, circuit, driver count, capacity and status. The public room code identifies the join target. Only open rooms offer **Join**.

Next loads the Colyseus client on demand. Direct joins and typed codes use the same server checks and Colyseus seat reservation before upgrading to WebSocket. Reconnection uses the existing seat token. The server samples a restricted alphabet, checks a process-local set before allocation and releases the code on disposal.

The room accepts validated commands and broadcasts complete lobby snapshots for up to eight players. Session IDs identify the sender. No command accepts another driver's ID, a race result or arbitrary state. After the server countdown, the client sends sequenced gas, brake, turn, drift, nitro and recovery requests. The server binds inputs to the socket, checks the run and sequence, and applies the most recent valid input. It ignores stale sequences, limits recovery to once per second and releases held inputs after roughly 250 ms of silence.

## Shared driving

The server and the client use the same staggered grid, model stats, collision boundaries and 120 Hz physics. At 30 Hz each server tick runs four physics substeps. Catch-up is bounded to five ticks. Each snapshot contains the tick, run, kart states, current controls, reset revisions and acknowledged sequences. Elevation and pitch are sampled from the same track surface in each renderer.

The frontend uses the Practice HUD and scene lifecycle. During online play the engine bypasses standalone simulation and uses the network driver. It reconciles against the authoritative kart, replays unacknowledged inputs and eases small visual corrections. Recovery, large corrections over eight metres and reconnects can snap. A rolling buffer renders remote karts about 100 ms behind, varying playback speed slightly with jitter. Prediction stops after 500 ms without frames. The network display shows application round-trip time, including scheduling delay.

Remote karts use the same painted vehicle renderer and animated wheels, steering and nitro. Nearby opponents share the particle pool and existing engine audio channels. Audio prioritizes the nearest two or three within 45 m. Nameplates are visible within 80 m and meshes within 260 m. The minimap follows the player's visibility setting and covers the entire circuit.

During a connection interruption the server freezes that driver's kart and checkpoint progress. The race clock and other drivers continue. Other clients dispose of the disconnected mesh and label. Reconnection restores the same session and current authoritative position.

Voluntary departure transfers host to the earliest remaining connected driver. Unexpected disconnect cancels preparation and reserves the guest's seat and host role through the grace period. A successful return keeps the same membership and resets readiness. On expiry the seat is removed and host migration runs. Colyseus automatically disposes empty rooms after outstanding reservations and cleanup timers expire. Colyseus handles graceful termination signals.

## Deployment after review

For the complete single-instance Docker deployment, use [DEPLOYMENT.md](DEPLOYMENT.md). The following instructions cover running the backend separately.

Build from a checkout containing backend, shared, game and public/geo. Use a long-running Node service with backend as its working directory.

```sh
npm ci
npm run build
npm prune --omit=dev
npm start
```

Keep ../public/geo available relative to backend at runtime. Use the same circuit revision on both services.

Run one instance. Set PORT, GRACE_SECONDS and FRONTEND_ORIGINS for the target environment. Terminate TLS at the platform or proxy and forward HTTP and WebSocket upgrades on all paths to the same service. Use GET /health as the probe. Set NEXT_PUBLIC_LOBBY_URL to the public wss:// host before building the frontend. Verify two sessions through that host before releasing. No deployment or remote Git operations were performed.

## Verification and limitations

Run **npm test** in backend/ for full laps with two AI drivers using server controls, same-tick finishing order, checkpoints, recovery, DNF and input validation. For the results browser test, build the backend and leave port 2567 free. Start the frontend on http://127.0.0.1:3000 with the default local lobby URL, then run **node race-completion-test.mjs** from the Git root. The test launches its own loopback backend with accelerated simulation in a child process, checks two independent browsers, starts a rematch and disconnects a driver. The normal server has no acceleration or test commands.

From the root, run `npx tsc --noEmit`, `npm run lint`, `npm test` and `npm run build`. In backend run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Backend tests start isolated processes on ports 2598 and 2599.

With the default local services running and Edge installed, run `node multiplayer-test.mjs`, `node circuits-test.mjs` and `node garage-test.mjs`. For `node mobile-test.mjs` set GAME_URL to http://localhost:3000.

- Local type checks, lint, automated suites and production builds passed for both packages.
- Across two local 30 Hz runs, independent WebSocket clients measured 29.7 to 30.1 Hz for two on San Juanico, 29.6 to 30.3 Hz for four on Marilaque and 30.2 to 30.3 Hz for eight on Route 955. Eight-kart physics took 0.058 to 0.236 ms at the 95th percentile across the circuits, excluding encoding, transport and rendering. Tests compared physics against standalone steps and sampled all three centerlines at intervals of at most one metre.
- Run `node recovery-test.mjs` against a disposable loopback account stack with PostgreSQL and Mailpit or TEST_INBOX. This registers a test player and records a race. Use TEST_BROWSER=chrome for desktop Chrome and Pixel landscape emulation. TEST_EXPIRY=1 waits through the full 60-second hold and checks for one DNF. Run separately from account tests that assert exact database counts.
- The two-context browser test also checks driving, customization, minimap movement, reconnection and departure. Set MAP to juanico, marilaque or highland to choose the circuit. The test injects 70 to 105 ms of outbound delay. A separate 60 FPS synthetic test varies both directions with ordered bursts. Peak per-frame travel during three seconds of straight acceleration was 0.798 m local and 0.680 m remote.
- Four- and eight-client tests use SDK connections. Eight simultaneous GPU renderers, subjective audio quality, prolonged Internet stalls and sustained server capacity were not benchmarked. WebSocket delivery can stall behind lost packets. Full snapshots trade bandwidth for simplicity.
- The backend integration test covered health, origin rejection, sanitization, invalid commands, host restrictions, readiness resets, preparation, reconnection, capacity, migration after timeout, rate limiting and cleanup.
- Independent Edge contexts passed code copying, invalid code handling, joining, kart and paint sync, readiness, preparation, forced socket closure and recovery, explicit migration and offline Practice. Seven additional SDK guests filled the remaining seats for the full-room UI check.
- Desktop and touch circuit tests passed across all three modes on all three featured tracks. Garage and mobile checks passed. Touch testing used emulation. No physical-device or production-network testing was performed.

Rooms disappear on server restart. Signed-in players can select Rejoin Race after a refresh or browser restart during an unfinished race. The default hold is 60 seconds from disconnect, subject to GRACE_SECONDS and race completion. The original valid HttpOnly session cookie identifies the seat. The server releases its rotating token only to that session on rejoin. Guests can reconnect within the current page. Explicit retirement ends eligibility. Separate tabs are independent guests and may share a nickname. A code grants access to anyone who knows it. Browser origin checks allow native clients without Origin. The server limits each socket to 20 lobby commands per second plus a separate input and ping budget of 2 times TICK_HZ plus 6 per second and each direct peer address to 120 seat requests per minute. A reverse proxy may share this budget across users. Plan proxy-side traffic controls before scaling.

## Files

- backend/driving.ts and shared/drive.ts implement the authoritative tick, grid and input protocol. game/network.ts handles prediction and interpolation. backend/driving.test.ts and network-test.ts cover synchronization and physics.
- game/engine.ts, session.ts, scene.ts, kart.ts, opponents.ts, audio.ts and effects.ts connect the shared drive to rendering and sound. app/page.tsx, menu.tsx and minimap.tsx integrate driving with the HUD.

- app/race-ui.tsx and app/garage.tsx connect the menu and Garage. app/multiplayer.tsx and app/multiplayer.css implement the lobby.
- shared/lobby.ts defines the protocol. backend/server.ts handles HTTP, transport and configuration. backend/lobby.ts owns validation and lifecycle.
- backend/lobby.test.ts and multiplayer-test.mjs cover server and browser flows.
- Root and backend package manifests, lockfiles, TypeScript configs and env examples configure builds. backend/eslint.config.mjs configures server lint. .gitignore excludes local settings and generated output.


## Driver settings

Open **Settings > Controls** from the main menu or **Pause > Controls** on track. Touch is the default. Use **Action layout** to swap pedal, drift and nitro slots and adjust their sizes. The preview accepts touches without driving the kart.

For tilt, use a secure browser context, select **Enable tilt**, grant permission if asked and tap **Calibrate** at a comfortable neutral angle. Repeat after turning the phone to the other landscape orientation. Calibration stays on the device. On the HTTP LAN address the game uses touch steering.

Account servers need migration **003_controls.sql**. The authenticated **/account/controls** endpoint saves separate desktop and mobile preferences. Guests use browser storage. Pending saves retry on reconnect or the next account refresh. To exercise the simulated sensor and layout checks, set **GAME_URL** to the loopback frontend URL and run **node controls-test.mjs**.
