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

The second body swap in [0214](0214-replace-the-suv-with-the-rubicon-shape.md) changes the shell, folded wheel reach and roof support. The gameplay envelope follows the shipped geometry. Driving tuning and seat positions are outside this decision.

Measure the eight corners of every exported cube in `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json` with `tests/support/geometry.ts` `turnedCorners`. Divide pixels by 16 after rotation. The shell comprises `body` and the closed `door_*` bones, and the static export includes the glow discs at their deployed hubs. Apply the generated wheel animation separately to measure the folded and submerged poses.

| Measured extent                                      |      Blocks |
| ---------------------------------------------------- | ----------: |
| Shell forward reach                                  | 3.160625047 |
| Headlight forward reach                              |    2.685625 |
| Shell rear reach, including spare                    |      3.2925 |
| Shell half width at the overfender                   | 1.433874486 |
| Road wheel outer half width                          |     1.36875 |
| Farthest exported corner, at a glow disc             | 3.500325258 |
| Farthest fully folded tyre corner at level bank      | 3.762503912 |
| Farthest folded tyre corner at peak horizontal reach | 3.889063473 |
| Farthest submerged rear tyre corner                  | 3.555745901 |
| Front upper edge of the hardtop crown                | 2.386493770 |
| Highest exported corner, at the rear of the crown    | 2.450860499 |
| Lowest road tyre corner                              | 0.000057223 |
| Roof to road                                         | 2.450803276 |

The measurable height reference is the front upper crown edge at 38.183900 px. The design's 38.4 px datum preceded the crown panel's inset and slope. The nominal 39.5 px roof-rib datum still locates the tent and preserves the ladder length and tilt.

## Decision

`SUV_BODY` records the rotated extents and the hardtop support datums. `envelopeOf` rounds the measured shell half width up to two decimals and doubles it for the square, axis-aligned collision box. Round the front crown height down to two decimals and the enclosing probes up. Use the larger of the static export radius and fully folded tyre sweep for the footprint. Keep the existing draft fraction and gear probe inset.

| Value                                                       |              Blocks |
| ----------------------------------------------------------- | ------------------: |
| Collision width and depth                                   |                2.88 |
| Collision height (`carHeight`)                              |                2.38 |
| Front and rear body probes                                  |       3.17 and 3.30 |
| Body half-width probe                                       |                1.44 |
| Footprint radius                                            |                3.89 |
| Front hitbox probe                                          |                1.44 |
| Float draft (0.75 × `carHeight`)                            |               1.785 |
| Landing gear probe offset (`hitboxFront * (1 - 0.1 / 0.9)`) |                1.28 |
| Roof tent height                                            |             2.46875 |
| Tent anchor x, z                                            | 1.078625, -0.996875 |
| Ladder foot x, z                                            | 3.534125, -1.371875 |

The box covers the shell in width. The bumper and spare project beyond the square and are covered by their respective longitudinal probes. Geometry checks identify the front-door mirror mounts, stems, housings, caps and glass separately from the load-bearing shell. The 1.44-block collision half width leaves 0.06 blocks in each direction within the 1.5-block placement boundary. Keep `halfX=halfZ=1` and `height=ceil(carHeight)=3`. The placement checks cover the collision box at any yaw.

The visible roof remains within the 0.30-block allowance of [0170](0170-measure-suv-side-view-proportions.md). Align the platform's right edge with the 14.23 px hardtop support half width and center it within the -42.7 to +10.8 px span in tent coordinates. Center the rack bars at two thirds of the support half width to each side of the host center, which gives tent-local x positions of about -26.745 and -7.771 px. Limit the bar depth to the span and extend the feet to the measured front crown height. The ladder still reaches ground with a 7.3 px outward run.

The flight axle extends 20.271921 px and drops the tyre by 2.615 px. The folded tyres reach farther than the glow discs. Banking by about 19.17 degrees brings the farthest tyre corner level with the roll pivot and gives the greatest horizontal reach. The submerged rear axle extends 18.241921 px. With the full 6.6 px tyre width, the turned rear wheels' innermost corners sit at least 25.972 px from the centerline, 3.030 px clear of the shell's widest overfender. Keep the translations derived by [0218](0218-extend-the-wheel-axle-straight-out-in-flight.md).

## Consequences

SUV scenarios derive their start margins, step approaches, wall contact, parking separation and flight corridor from the envelope. The current approach and pool start positions are preserved. Step checks wait for the measured rear reach to clear the riser, the turn check keeps the full footprint over the arena floor, and fleet parking leaves seven blocks between centers to clear the 6.47-block longitudinal probe span. The draft and pool depth follow the collision height. The pool remains three blocks deep with its floor at -64 in the flat dev world. The roof tent course checks its right edge against the supported hardtop and places its rider fixture clear of the ladder. Catalog tick declarations are unchanged.

The pack tests compare rotated corners, animate the fold samples, check tyre clearance and verify tent rack and ladder fit. Resource Pack 0.1.527 and the matching Behavior Pack dependency deliver the revised rack. In-game checks of wall clearance, flight, submarine and tent mounting remain pending.
