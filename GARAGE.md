# Rumbarangay Garage

Choose a kart directly in the multiplayer lobby or open Garage from the lobby or mode picker. Switching karts clears Ready. Drag across the platform to rotate the kart.
Paint changes save immediately for each model. Select Kart equips the preview
and returns to the menu. Return to Main Menu leaves the equipped kart unchanged.
The engine preview uses the existing motor and power samples on the engine bus.

## Tuning

Edit `game/roster.ts` to tune the seven multipliers. Agila retains the original
physics. Normal top speed scales from 46 m/s. Nitro keeps accelerating on pavement until the driver releases boost, brakes or runs out of fuel. Off-road limits still apply. Nitro efficiency multiplies the
duration of a full tank. Steering affects response and normal turn rate.
Drift control increases countersteer and reduces speed loss at high slip.
Weight determines how much each kart moves during kart-to-kart contact.

The player and rivals run the same fixed-step controller. Difficulty still
controls AI decisions. Each rival keeps its model across restarts. The Garage
uses the existing Babylon engine and renders only the workshop while open.

## Storage and records

`rumbarangay.garage` stores the equipped model and per-model paint.
Time Trial retains one best total and one fastest lap per course. Each records
its own kart. Earlier records use Agila because it matches the original tuning.

## Regression checks

Run `npm test` for the five San Juanico drives, bridge runs in both directions,
AI races, handling comparisons and records. With the game running locally,
run `node garage-test.mjs` and `node effects-test.mjs` in an environment with
Edge. Both default to port 3000 and accept `GAME_URL`. The Garage test saves
screenshots in the Windows temporary directory. Use `node quick-test.mjs`
to sample race frame rates at desktop and touch viewport sizes.
