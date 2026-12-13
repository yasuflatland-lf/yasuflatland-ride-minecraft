# 0267. Derive the SUV gameplay envelope from the plate model

- Status: Proposed
- Acceptance condition: The owner accepts the plate SUV envelope and tent fit at review.
- Date: 2026-12-13
- Supersedes in part: [0214](0214-replace-the-suv-with-the-rubicon-shape.md): body construction, dimensions and seat landmarks for the plate SUV
- Supersedes in part: [0217](0217-derive-the-suv-spec-from-the-rubicon-body.md): source geometry, envelope values and hardtop support for the plate SUV
- Related: [0265](0265-build-vehicle-models-from-plates-and-textures.md)

## Context

The plate SUV uses a 63.1 px wheelbase, a nominal 39.4 px body width and a sloping hardtop. The fenders, door mirrors, tyre shoulders and form assemblies extend beyond the nominal body. Scaling the old box by the wheelbase ratio would widen it past the three-block placement clearance. Measuring only the shell would miss the rear submarine shaft.

The existing pack still uses the earlier body. Issue #2751 stages the measurements separately so the entity, profile, tent and model can switch together in #2752.

## Decision

Use `tools/suv_plate_envelope.py` to measure the seven areas assembled by `build_car()`. Plates carry the surface detail in textures (0265). Measure all eight corners of each cube in its exported orientation, including transparent margins. The model is already at final size, with 16 px per block. Mirror prototype x for Bedrock and reverse model z for forward-positive gameplay positions. Read the seats in numeric order from `SEAT_PIVOTS`.

Round the largest absolute x of the body and closed doors up to hundredths of a block, then double it for the square box. Floor the roof mount height to hundredths for collision height. Keep the roof within 0.30 block above the box. Use half the width for hitbox reach, eight ninths of that reach for gear probes and three quarters of the height for draft. Retain the step lanes inside the box, shore probe drop and landing threshold.

Round each enclosing distance up to hundredths. Measure forward reach on the shell and lamps, add road wheels for half width, and take the largest horizontal radius across every bone for the footprint. These are bind-pose bounds. The footprint includes the glow discs and extended arms. It does not sweep the wheel animations.

Use the central `body.roof` plate for rack support. Project its centre plane onto the ground. Align the platform's right edge with the plate's right edge and centre it fore and aft. The two level bars retain their original offsets. Set the mount at the crown centre plane under the front feet, 12 px forward of the midpoint. The rear feet overlap the rising roof by about 0.49 px more than the front feet. Using midpoint height would leave the front pair floating. Offset the entrance from the anchor by the ladder pivot and its 7.3 px outward reach.

These values compare the shipped SUV with the assembled probe at this stage. Distances are in blocks except where marked. Displayed decimals are rounded.

| Value                        |                     Shipped |                   Plate |
| ---------------------------- | --------------------------: | ----------------------: |
| Collision width              |                        2.68 |                    2.74 |
| Collision height / carHeight |                        2.36 |                    2.41 |
| hitboxFront                  |                        1.34 |                    1.37 |
| stepLaneOffset               |                         0.8 |                     0.8 |
| gearProbeOffset              |                 1.191111111 |             1.217777778 |
| bodyFront                    |                        2.68 |                    2.76 |
| bodyHalfWidth                |                        1.43 |                    1.38 |
| footprint                    |                        3.18 |                    3.81 |
| floatDraft                   |                        1.77 |                  1.8075 |
| submarineStepProbeDrop       |                         0.5 |                     0.5 |
| gearDownHeight               |                           4 |                       4 |
| seat_0 (x, y, z)             |      (-0.463, 0.74, -0.089) |   (-0.45625, 0.8, 0.15) |
| seat_1                       |       (0.463, 0.74, -0.089) |    (0.45625, 0.8, 0.15) |
| seat_2                       |      (-0.463, 0.74, -0.974) | (-0.4125, 0.8, -1.1125) |
| seat_3                       |       (0.463, 0.74, -0.974) |  (0.4125, 0.8, -1.1125) |
| roofTentAnchor (x, z)        | (1.165810683, -1.077014898) |   (1.071125, -0.996875) |
| roofTentEntrance (x, z)      | (3.621310683, -1.452014898) |   (3.526625, -1.371875) |
| roofTentRoofHeight           |                   2.3653125 |             2.418954439 |
| Host half_width (px)         |                12.835029070 |                   14.35 |
| Host half_depth (px)         |                20.902761628 |            26.869974643 |
| Host hardtop_center_z (px)   |               -17.232238372 |                  -15.95 |
| Host roof_height (px)        |                      37.845 |            38.703271028 |
| Host shell_lift (px)         |                           5 |                       5 |
| Host mount_bar_x (px)        |                   (-26, -7) |               (-26, -7) |
| Host ladder_pivot (px)       |              (31.988, 2, 6) |          (31.988, 2, 6) |
| Host shell_half_width (px)   |                      31.488 |                  31.488 |
| Host shell_half_depth (px)   |                        19.2 |                    19.2 |

## Consequences

The box still fits three cells along each axis. The larger footprint reserves more horizontal space around the SUV. The platform overhang keeps the ladder clear of the tyres without resizing the tent. The level mount depends on the slope staying within the foot height.

Run `tests/tools/suvPlateEnvelope.test.ts` against the assembled model and mounted tent. Remeasure before switching the pack because the front, doors and lamps can change the extrema as their full assemblies replace the pilot geometry. Revisit the mount if the roof slope or rack changes.
