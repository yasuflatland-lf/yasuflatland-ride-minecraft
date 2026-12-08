# 0176. Move the sports boat's front seats back

- Status: Accepted
- Date: 2026-10-29
- Supersedes in part: [0117](0117-move-the-suv-front-seats-back.md): the original sports boat front-row offset
- Extends: [0051](0051-sports-boat.md)
- Extends: [0058](0058-refine-the-sports-boat-interior.md)
- Extends: [0117](0117-move-the-suv-front-seats-back.md)

## Context

On the earlier hull the driver sat too far forward and overlapped the wheel. Aligning the drawn buckets and the rideable seats requires a per-kind layout (0050).

## Decision

Align the four riders with the seating in [0264](0264-sports-boat-plate-model.md). In blocks the front riders sit at (x, z) = (-0.6125, 0.15) and (0.65625, -0.16875), and the rear riders at (-0.6, -1.86) and (0.6, -1.86). All four rideable anchors sit 0.95 blocks above the boat origin. Seat 0 drives. Keep `sportsboat.se.json`, the domain profile and `boat_seat_probe.se.json` aligned. The new bucket geometry replaces the old fixed three-pixel shift.

## Consequences

Half the shortest horizontal seat gap gives a 0.6-block boarding aim radius. The monitor derives its viewer point from seat 0 and the docked deck seats use the same ride height. Verify torso, knee, wheel and display clearance on PC and mobile.
