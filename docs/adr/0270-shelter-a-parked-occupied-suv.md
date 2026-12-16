# 0270. Shelter a parked, occupied SUV

- Status: Proposed
- Acceptance condition: The owner confirms rain coverage and cleanup on the iPad.
- Date: 2026-12-16
- Extends: [0235](0235-share-convex-rain-ceiling-geometry-and-placement.md): apply shared ceiling geometry to a vehicle
- Related: [0207](0207-lay-a-rain-ceiling-over-an-occupied-roof-tent.md)
- Related: [0050](0050-vehicle-kinds-and-per-kind-profiles.md)

## Context

Bedrock draws precipitation by block column. The SUV model alone leaves its
occupants exposed. Moving a ceiling every tick would repeatedly edit the world
along the road. A parked SUV can keep a fixed ceiling like a roof tent (0207).
The bulldozer shares the drive, so the drive alone cannot opt into shelter.

## Decision

Only the SUV profile sets `rainShelter`, using `SUV_SPEC.roofTentRoofHeight`.
The transforming drive reports rest only in car form on the ground with zero
drive speed, no throttle or sideways creep input and no step jump in progress.
Observed horizontal speed must also be below 0.01 blocks per tick
(`MOTION.restMaxSlide`) because the SUV can still slide under the handbrake.
A player aboard, including a deck rider, or
defined test input counts as occupation. While occupied and resting, cover
the yaw-rotated symmetric body rectangle at `floor(y + roofHeight) + 1`
using `rainCeilingCells` regardless of weather. Otherwise request no cells.

Call `keepShelter` every tick after cutting and paving and before motion.
Use the Beach Parasol block `yasu_ride:parasol_ceiling` through `OPEN_RAIN_BLOCK`.
Filter out camp space and fill only air. The vehicle-space check would
exclude the SUV's own roof, so disable it for this layer. Save the cells
on the vehicle as `yasu_ride:shelter_cells`. Register recorded ownership with
the Creative break guard and share the layer with the vehicle releaser.

Apply changed sets immediately and repair unchanged ceilings every 20 ticks.
Clear on the first empty tick, including after reload, preserving replacements.
Retry inaccessible cells every 20 ticks while they remain. Release on removal
or unload and retain pending cleanup in memory.

## Consequences

The grid can extend past the body. Terrain and camp space can leave gaps.
Losing the entity and the script's record while cells are inaccessible can
leave blocks requiring manual cleanup. No pack asset changes are needed.

Open issue: the owner has not yet verified that the parasol block stops rain
on the iPad. The in-game scenario checks blocks only. Check precipitation,
roof tent use and repeated entry in manual rows 67–70. Revisit the block
choice if rain still falls inside.
