# 0056. Render README previews of the sports boat

- Status: Accepted
- Date: 2026-10-12

## Context

The README shows four previews of the SUV, rendered from the model files (0016, 0027, 0045). The sports boat (0051) has no picture, so a reader cannot see that the add-on holds a second vehicle or what it looks like. Its model differs from the SUV's in ways the SUV renderer does not handle: the windshield plates contain translucent texels and are drawn with `entity_alphablend`, the hull floats with its feet about 0.45 blocks under the water surface (docs/spikes/sportsboat.md), and x and z rotations turn the other way in game from the renderer's `rotate()` (0051, 0058).

## Decision

- `tools/render_preview.py` also writes four boat images into `docs/images`, all in the default black paint: `sportsboat-afloat.png` and `sportsboat-headlights.png` (headlights on at dusk) from the SUV's front-left view, `sportsboat-side.png` from the right side, and `sportsboat-rear.png` from the rear-right corner. The README shows them as a second row of the SUV's four-column table, with the camper's column headings, so a reader sees the starboard side, the stern deck, and the swim platform as well as the bow
- `BOAT_LAYERS` lists geometry and texture pairs in draw order. The renderer maps each layer's texture onto its own geometry using the shared per-texel path.
- The side and rear views match the camper's: the side view looks along `(1, 0.15, 0)` with the side brightness, and the rear view along `(1, 0.65, 1)`
- Poses seen from the same direction share one camera and frame. Each view is centered on its own, and all four share one scale, separate from the SUV's: the largest that keeps every view inside the margin, so the boat has the same size in each picture. The image size and margin are the SUV's
- The boat's x and z rotations are negated on cubes and bones before drawing, so the tower struts, helm display and hull plates lean the way they do in game
- The renderer reverses U on south faces so the two sides of a plate align as they do in game. It merges equal neighboring texels and caps sampling at 16 cells per model unit along each face axis. The fixed and paint passes cut texels with alpha 0 and blend patches with alpha 1 through 254 farthest first over opaque surfaces. With the lamps on, the lit pass draws opaque lamp faces without alpha cutout and replaces the fixed headlights.
- The water is a see-through blue plane at the waterline, 7.2 model pixels (0.45 blocks) above the feet, in 10 layers that fade out 14 pixels beyond the hull's footprint. The hull below the waterline shows through it. With the headlights on, a beam lies on the water ahead of the lamps, 40 pixels long, with the SUV's dusk tint, spread, and bloom
- Everything else in 0016 and 0027 stays: the standard library only, no `math.sin` or `math.cos`, a transparent background, and `pnpm model:check` comparing decoded pixels of every image in CI

## Consequences

- A change to the boat model or its paint textures updates the boat pictures with `pnpm model`, and `pnpm model:check` fails in CI if any is stale
- The SUV previews and the pack icons render to the same pixels as before
- The water and the beam are illustrations, not how the game renders them
- Rendering takes longer: `pnpm model:check` with the boat runs in about 21 seconds on a Mac
