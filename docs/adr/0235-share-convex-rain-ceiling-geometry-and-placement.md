# 0235. Share convex rain ceiling geometry and placement

- Status: Proposed
- Acceptance condition: shared ceiling extraction is reviewed and roof tent regression checks pass
- Extended by: [0270](0270-shelter-a-parked-occupied-suv.md): apply shared ceiling geometry to a vehicle
- Date: 2026-11-09
- Extends: [0207](0207-lay-a-rain-ceiling-over-an-occupied-roof-tent.md): reusable geometry and block placement

## Context

A beach parasol needs an octagonal rain ceiling. The roof tent already provides
rectangular coverage and conservative block placement, but both belong to camp.
The shared components must preserve the roof tent's behavior.

## Decision

Use a factory-created, immutable `Footprint` in domain shared code. Rectangle and
regular octagon factories guarantee counterclockwise convex corners; a private
brand prevents callers from supplying arbitrary polygons. Local x points left and
local z points ahead. `footprintColumns` uses polygon edge normals and world x/z
axes to test overlap with unit block columns, including touching boundaries.
`rainCeilingCells` covers those columns at the first cell above the roof, at
`Math.floor(origin.y + roofHeight) + 1`. The roof tent supplies its variant
dimensions and ridge height in a thin wrapper.

Use the shared `SingleBlockLayer` in `src/infrastructure/shared/laid/laidBlockLayer.ts`
for placement, clearing, and saved-cell parsing and writing. Configure it with the
block ID, saved dynamic property key, vehicle-space check, and warning label.
The layer is a thin adapter over the shared `CellLayer` in
`src/infrastructure/shared/laid/laidCells.ts` with a single-block codec, so ownership,
saved records, save retries and cells left in another dimension live in one
ledger. It saves the flat cell array in the configured property. It places blocks only in air outside
vehicle space and clears only recorded blocks whose type still matches. An optional
shared warning callback keeps failures in the caller's pose reads and the layer's
block operations and persistence within one warning per operation. Camp keeps the
roof tent's block ID and saved property key, checks occupancy, and reads the tent
pose and shell to compute its ceiling cells. The invisible rain block ID
`OPEN_RAIN_BLOCK` is defined in shared code.

## Consequences

Other shelters can reuse rain coverage without importing camp. There are no pack
changes or roof tent behavior changes. Property tests compare the refactored roof
tent geometry to a preserved legacy implementation and check octagon geometry,
coverage, and bounds. The existing roof tent adapter tests remain unchanged.
