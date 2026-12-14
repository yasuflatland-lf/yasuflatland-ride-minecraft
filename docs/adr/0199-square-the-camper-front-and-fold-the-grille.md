# 0199. Square the camper front and fold the grille

- Status: Proposed
- Acceptance condition: the owner checks the squared camper front and the folded grille on a client and sees no shimmer or z-fighting (#1077)
- Superseded in part by: [0226](0226-lean-and-fold-the-camper-front-panels.md): the rolled grille halves, the 175-degree angle seen from the front, the dark-run cap, and the snapshot boundary
- Date: 2026-11-01
- Supersedes in part: [0067](0067-camper.md): the camper front geometry
- Supersedes in part: [0091](0091-alpha-blend-only-the-camper-glass.md): corner glass, now removed
- Supersedes in part: [0190](0190-ribbed-camper-shell-atlas.md): front geometry

## Context

The owner's play-test request on 2026-11-01 asked for a squarer camper front:
no 45-degree chamfered corners, a windshield running edge to edge, and the
black panel around the lights reaching the edge. The owner supplied reference
photos of a square-fronted camper-van.

## Decision

Generate the front with `tools/gen_camper.py` without 45-degree corners. The
windshield and grilles run edge to edge, and the black panel around the lights
reaches the edge. The upper and lower grilles share one textured plate per side.
Each chrome frame uses a second plate. A round cutout behind each lens carries its bezel. The outer
trim keeps a 0.4 px inset (`EDGE_INSET`). Follow 0226 for the forward crease,
level slats and sill.

Remove the corner glass from 0091's `glass` bone. The windshield, side windows,
and rear window stay in that alpha-blended bone. The plated mirrors use the opaque `mirror` bone (0234).

The squaring changed only cubes whose origins were ahead of z = -47.5; every
previous cube at or behind that boundary remained unchanged. The front tests
check the crease and panel geometry, and the tracked exterior previews cover
the squared front. Geometry-preserving refactors compare against the base
commit as described in the [camper spec](../specs/camper.md).

## Consequences

Use Resource Pack version 0.1.225 so clients refresh the assets (0015).
Regenerate the previews in `docs/images` and the pack icons with `pnpm model`.

The grille and windshield share the same fold in plan view. The client look
needs an owner check. Revisit the panels if the crease shimmers or z-fights.
