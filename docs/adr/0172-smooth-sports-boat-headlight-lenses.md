# 0172. Smooth sports boat headlight lenses

- Status: Proposed
- Acceptance condition: owner confirms the fitted bow lamps on PC and mobile
- Date: 2026-10-28
- Supersedes in part: [0161](0161-smooth-sports-boat-hull-planking.md): the original plank-mounted lens construction

## Context

The old lens edges showed steps between adjacent planks. A finer split reduced the steps but tied each lens to the plank layout.

## Decision

Fit one mirrored pair of 3.0 by 1.2 by 0.3 px lamp cubes to the new bow flanks at build-frame z = 52 px. Fit the rear corners to the local hull facets, then use the same geometry for the unlit and lit faces. The old forty sub-panels and swatch-slot rule no longer apply ([0264](0264-sports-boat-plate-model.md)). The headlight property selects the fixed or emissive rendering for the two lamps.

## Consequences

The pair has no internal panel joints. Inspect the fit on each flank by day and the glow at night, including through a turn.
