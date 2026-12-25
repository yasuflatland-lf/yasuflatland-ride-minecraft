# 0206. Seat the roof tent occupant on a rideable seat

- Status: Proposed
- Acceptance condition: owner confirms in game
- Date: 2026-11-03
- Extends: [0200](0200-roof-tent-as-a-host-bound-camp-entity.md): roof tent occupant seating and dismount detection

## Context

The per-tick teleport hold introduced in the previous commit of this PR fights
client gravity and shakes the camera. The server repeatedly returns a falling
occupant to the tent interior while the client continues applying gravity.

ADR 0200 does not prohibit a rideable component. The current camping gear spec
says, "The tent is a persistent, unpushable, damage-proof, summonable entity with
no gravity, physics collision, rideable, or interact component." That clause is
under ground tent entity interaction and remains the ground tent contract.
The roof tent access rule is what changes: it previously required the cleanup
interval to call `holdInside` and teleport displaced occupants back each tick.
This ADR extends 0200 and replaces that roof tent spec rule.

## Decision

- The roof tent base entity carries one `minecraft:rideable` seat for a player,
  including ground, camper, and SUV placements. It retains no gravity, no physics
  collision, non-pushability, damage immunity, and persistence. The rideable has
  `crouching_skip_interact: true` and no `interact_text`.
- Entry teleports the player near the seat in the tent's dimension, then calls
  `addRider`. An already seated player stays in place. A missing rideable,
  rejection, or exception leaves a one-shot teleport fallback to `seatPosition`;
  entry does not fail because seating failed. There is no per-tick teleport hold.
- The target eye height is 0.2 blocks below the shell ridge. The SUV ridge
  from `tools/gen_roof_tent.py` is `(5 + 1.2 * 12 + 6.6) / 16` = 1.625 blocks,
  placing the eye at 1.425. The JSON seat y equals the target eye height
  minus the standing eye height plus the rider offset, rounded to four decimals.
  For the SUV, `1.425 - 1.62 + 0.35` gives 0.155 blocks above the tent origin.
  The tests derive the expected JSON seat from `tests/support/packContract.ts`.
  The rider's feet overlap the platform below the bed, so the body is hidden.
  The one-shot teleport fallback remains at `seatLift` = `(5 + 2.4) / 16`
  (0.4625 blocks), avoiding placement below ground in a ground tent.
  The 0.35 rider offset follows the Java ridingOffset convention; the Bedrock
  value is unmeasured and the owner tunes the seat positions live.
- The occupant is invisible while inside: an invisibility effect without
  particles lasts 30 ticks and refreshes every 10 ticks for a valid tracked,
  seated occupant whose occupancy still matches. `LeaveRoofTent` removes it on
  every exit, even if no safe outside position is found. Tracking mismatch and
  forgetting an unloaded tent also reveal the former occupant. The restore scan
  resumes refresh after reload or restart; lost tracking expires within 30 ticks.
- The tent's sneak entry and occupant menu flow remain unchanged because
  `playerInteractWithEntity` is cancelled before the default rideable action.
- The cleanup interval requires release of entry sneak before another sneak
  requests leaving. The watcher retries seating a dismounted occupant once
  per tick for the first 10 loaded, valid-player tracking ticks. After this
  grace, a dismount invokes `LeaveRoofTent` to request outside placement and
  clear occupancy. Sneak after release still leaves immediately, before seating checks.
- To preserve a warp destination, skip re-seating and outside placement when
  the player is in another dimension or more than `SEAT_RETURN_REACH` (6 blocks)
  from the tent origin. Entry has its own interaction and entrance reach rules.
- An unloaded tent produces an unknown seating state and skips dismount handling.
  Outside placement ejects a seated rider before teleporting and also accepts an
  already dismounted occupant. Existing occupancy mismatch, offline grace, and
  player lifecycle cleanup remain in effect.

## Consequences

The stable API cannot force a lying or sleeping pose: `Entity.playAnimation`
requires an animation on the entity's client definition, and overriding the
vanilla player client entity is fragile. The sleeping bag model represents the
hidden occupant. Invisibility also hides armor and the held item; removing it
also removes any potion invisibility the player already had because effects
cannot be attributed to their source. This is an accepted trade-off.

The engine seat holds the player instead of competing client gravity and server
teleports. The 0.35 rider offset, first-person eye height, and camera stability
are unverified in game until the owner confirms. Holding sneak at entry may cause vanilla to
dismount immediately; bounded re-seating tolerates that race but may still expire
while sneak remains held. The owner must check this on PC and touch controls.
A failed seat mount can leave a player at the teleport fallback until the next
re-seat attempt or exit. Revisit the offset and grace values after live checks.
