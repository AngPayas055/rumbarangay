# Rumbarangay circuits

The three featured circuits share the simulation, race timing, kart, audio,
minimap and AI systems. The original Practice Circuit remains available as
the default training option. Game distances use horizontal metres.

## Data and loading

- The picker reads `game/circuit-cards.json` for lightweight route silhouettes
  and metadata. The selected ID survives a return to the menu.
- `game/catalog.ts` fetches one local data file on mode launch. It checks
  ID, track version, laps and length against the picker.
- `game/registry.ts` constructs the minimap, checkpoint distances, recovery
  poses and progress. San Juanico has its own adapter for the existing bridge,
  coastline and district data. Its ID and geometry remain unchanged.
- The engine creates a single track scene. Returning to selection disposes it
  and releases the course, AI field and racing line. Restart reuses the scene.
- Time Trial keeps the fastest run and lap with their respective kart names.
  Record keys include circuit ID, track version, mode, physics and rules versions
  and lap count. Easy and Hard have separate Quick Race keys. Normal keeps the
  legacy key, which may contain pre-expansion results from any difficulty.

## Editing a mountain course

The control points in `scripts/build-mountains.mjs` generalize selected OSM
centerlines and join them to fictional returns. See `public/geo/index.html`
for sources, attribution, database downloads and license terms. The elevation
functions are periodic and fictional. The horizontal length must be divisible
by four. The generator samples the closed spline at four-metre intervals and
places oriented checkpoints about 160 m apart. Leave enough room before the
finish for the grid and behind each turn for the guardrails.

Use a unique track ID. Increment trackVersion for material layout changes.
Set the environment to forest or highland for the shared mountain renderer.
Register the file and region in `scripts/circuit-cards.ts`. Run
`npm run mountains` from frontend to regenerate the mountain databases and
the picker. Run `npm run cards` after changing San Juanico metadata.

`game/surface.ts` creates shared road cross sections and vertex grades.
The rendered road and contact height use the same triangles, including the
diagonal in each half of the road. Update both if changing the mesh.
The AI derives curvature and grade from the ordered centreline. Landmarks
use thin instances grouped into distance and quality bands.

## Verification

Run `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build`.
Run `node circuits-test.mjs` against the running production server on port
3000 or set GAME_URL. The browser checks use Edge, a desktop viewport and a
touch viewport. They verify selected-file requests, custom paint, minimaps,
rival markers, scene exits and WebGL buffer counts. Frame samples cover the
opening straight. Whole laps, nitro and checkpoint order run in the fixed-step
simulation. Use real devices for sustained thermal and frame pacing checks.
