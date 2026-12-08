# 0162. Smooth the sports boat bow's inner outline

- Status: Proposed
- Acceptance condition: owner confirms the bow interior and passage on PC and mobile
- Date: 2026-10-26
- Extends: [0051](0051-sports-boat.md): open-bow interior
- Extends: [0161](0161-smooth-sports-boat-hull-planking.md): plan chains and seams

## Context

From above the old transverse slices left steps around the bow lounge and inner gunwale. The bow opening also has to meet the walk-through floor.

## Decision

Follow the hull sections when building the gunwale and liner. Fit the nose plate, locker and bow fittings to the foredeck, with the bow loungers on either side of the passage. The old yawed bow planks and clipped transverse slices no longer form the interior ([0264](0264-sports-boat-plate-model.md)).

## Consequences

The walkable bow rectangle follows the floor between the fittings (0063). Its block coverage and the visual fit of the lounge against the liner need separate checks.
