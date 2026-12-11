# 0217. Derive the SUV spec from the Rubicon body

- Status: Accepted
- Date: 2026-11-04
- Supersedes in part: [0194](0194-enlarge-the-suv-for-seated-head-clearance.md): collision box, carHeight, hitboxFront, floatDraft, gearProbeOffset and enclosing probe values
- Extends: [0214](0214-replace-the-suv-with-the-rubicon-shape.md): derive the gameplay dimensions and roof tent mounts deferred by point 13
- Related: [0009](0009-vehicle-model-conventions.md): retain the square collision box principle, replacing the original 1.8 by 1.6 dimensions
- Related: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): SUV-only tuning
- Related: [0015](0015-dev-server-docker-nethernet.md): invalidate the cached roof tent geometry
- Related: [0170](0170-measure-suv-side-view-proportions.md): retain the roof margin and geometry guards

## Context

Issue #1278 follows the body replacement in 0214. The old gameplay envelope encloses the new body but no longer follows its dimensions. Driving feel, seats, interior and the flight axle are outside this change.

Measurements use `tests/support/geometry.ts` `turnedCorners` on all eight corners of every exported cube in `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`, including cube and bone rotations. Divide pixels by 16 only after transformation. The shell is `body` plus closed `door_*` bones, lamps are `headlights`, and road wheels are `wheel_*`.

| Measured extent                             |         Blocks |
| ------------------------------------------- | -------------: |
| Shell forward reach                         | 3.160625062500 |
| Headlight forward reach                     | 2.685625000000 |
| Shell half width (mirrors and overfenders)  | 1.433874500000 |
| Road wheel outer half width                 | 1.368750000000 |
| Shell rear reach, including spare           | 3.292500000000 |
| Farthest horizontal corner of every bone    | 3.500325255605 |
| Highest exported corner above entity origin | 2.450860498612 |
| Lowest road tyre corner                     | 0.000870243174 |
| Roof to road                                | 2.449990255438 |
| Hardtop flat top                            | 2.400000000000 |
| Roof rib size anchor                        | 2.468750000000 |

The lowest tyre corner and the roof-to-road height follow the removal of the raised tread blocks (0214), which stood below the 24-gon crown's corners. The highest corner includes the roof ribs. The flat top and rib anchor are distinct from that measured maximum. The rear hover glow discs set the complete-model radius after the flight axle extension in [0218](0218-extend-the-wheel-axle-straight-out-in-flight.md).

## Decision

`SUV_BODY` records the exported shell reaches, wheel width, flat hardtop height, roof support and farthest rotated corner. `envelopeOf` derives the gameplay values, while the pack tests compare the measurements to the generated model.

| Value                     |              Blocks |
| ------------------------- | ------------------: |
| Collision width           |                2.88 |
| Collision height          |                2.40 |
| Front body probe          |                3.17 |
| Body half-width probe     |                1.44 |
| Footprint                 |                3.51 |
| Front hitbox probe        |                1.44 |
| Float draft               |                1.80 |
| Landing gear probe offset |                1.28 |
| Roof tent height          |             2.46875 |
| Tent anchor x, z          | 1.078625, -0.996875 |
| Ladder foot x, z          | 3.534125, -1.371875 |

Round the measured shell half width up to two decimals and double it for the collision box. Round the hardtop reference height down to two decimals for the collision height. Round enclosing probes upward. The draft uses three quarters of the collision height, and the landing gear probe retains the same inset fraction of the half width. The visible roof stays within the 0.30-block allowance of [0170](0170-measure-suv-side-view-proportions.md). The collision box still fits the 3 by 3 by 3 placement clearance.

Use the 14.23-pixel hardtop support half width and the hardtop span from -42.7 to +10.8 px in tent coordinates. Align the right platform edge with the roof, centre the platform along z and use the 39.5 px roof height. The ladder length and tilt follow that height, with its horizontal reach retained. The two rack bars remain at -26 and -7 px. Seat positions and driving tuning stay as before.

## Consequences

The collision box (2.68 to 2.88 wide, 2.36 to 2.40 high) and the enclosing probes all grow with the rebuilt model: body front 2.68 to 3.17, body half width 1.43 to 1.44, footprint 3.18 to 3.51. Placement and vehicle-space checks therefore reserve about one extra cell ring around the SUV. The pool stays three blocks deep, with its floor at -64 in the dev world. Ground step clearance still probes three vertical cells. Existing step approaches and corridors fit the square box; float-line and landing-gear scenarios already read the SUV spec. The roof tent scenario now checks its right edge against the hardtop support instead of an inset from the old body. No scenario wait or run length changes, so catalog tick declarations stay unchanged.

Generator comparisons and rotated-corner tests guard the box, enclosing probes, mount support, longitudinal tent fit and ladder clearance. Roof tent access and exit code already consume the profile mount and need no shared-code changes. Regenerate assets with `pnpm model`; bump the RP and matching BP dependency for the changed rack geometry.

BDS and client checks remain for the reviewer. Revisit these dimensions if wall overlap, ground or water clearance, or roof tent mounting is unacceptable on PC or touch. Seats, interior and flight axle fitting remain issues #1279 and #1280.
