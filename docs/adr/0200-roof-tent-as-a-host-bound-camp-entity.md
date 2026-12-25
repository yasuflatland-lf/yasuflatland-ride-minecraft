# 0200. Roof tent as a host-bound camp entity

- Status: Proposed
- Acceptance condition: the roof tent checks in docs/manual-test.md pass on PC and mobile
- Superseded in part by: [0207](0207-lay-a-rain-ceiling-over-an-occupied-roof-tent.md): only the clause "Roof tents lay no room blocks and claim no camp-space cells", for a temporary rain ceiling while occupied
- Extended by: [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md): roof tent occupant seating and dismount detection
- Extended by: [0231](0231-release-every-roof-tent-spawn-setter.md): removal releases every recorded spawn setter
- Date: 2026-11-02
- Extends: [0129](0129-share-room-primitives-between-features.md): host-state port next to SpaceCheck
- Extends: [0130](0130-a-tent-entity-whose-hits-land-on-its-blocks.md): separate roof tent entity
- Extends: [0131](0131-pitch-a-tent-in-the-camp.md): host-bound placement and removal
- Extends: [0135](0135-repaint-the-tent-with-dyes.md): roof tent paint follows the shared palette
- Extends: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): per-kind roof tent mount

## Context

The ground tent builds a room from world-aligned blocks and claims its entire
footprint. A roof tent must instead fit a vehicle's roof, keep its identity across
reloads, and stop sheltering its occupant before the vehicle departs. Camp cannot
import vehicle domain objects under the feature boundary of 0129. The SUV and
camper also have different roofs and entrance positions, so shared camp logic
cannot assume either vehicle's dimensions.

## Decision

- The roof tent is a separate camp entity, not the block-built ground tent of
  0130 and 0131. It does not lay the ground tent's room blocks. Its host marker is
  `vehicle:<id>` in the shared camp host codec; the full suffix is the vehicle ID,
  including any colons or newlines. Unknown or malformed markers decode as ground.
- Each supported kind supplies a `RoofTentMount` through `VehicleProfile.roofTent`.
  The contract lives in `src/domain/shared/roofTent.ts`: roof height, vehicle-local
  anchor, shell, ladder requirement, and entrance foot point. Absence of a mount means
  the kind does not support a roof tent. Camp never branches on vehicle kind.
  The host's `LocalFrame` reads both the anchor and entrance as x-left and
  z-ahead offsets in blocks.
- Features exchange host state through `VehicleHostLookup` next to `SpaceCheck`.
  The port in `src/application/shared/ports/vehicleHost.ts` is a pure read wired
  through bootstrap; it reports presence, location, yaw, mount, and motion
  without exposing a vehicle aggregate. This extends 0129's space-only boundary
  with a shared host-state port.
- Deployment requires a supported, present, stationary host and an
  unoccupied roof mount. Riders in any seat have no effect on placement or
  removal. Placement uses the host's quarter-turn
  facing and its per-kind mount rather than ground tent cells.
- A host check removes the roof tent when the host is positively removed
  or moving. Unknown presence, including an unloaded host,
  keeps the tent until the host can be checked. Ordinary tabletop item guards skip
  vehicle hosts; roof tent removal uses this host rule. Camp supplements a lookup
  that reports absent hosts as unknown with session-local evidence from deferred
  block probes on host removal (0125); load and spawn events clear that evidence.
- The application use case `RoofTentCleanup` ejects the occupant to safe ground,
  clears the rain ceiling (0207), releases recorded spawn points (0231), and
  forgets the tent, in that order. Folding and host removal run this cleanup
  before deleting the entity. The removal handler runs it for external removals
  in loaded chunks. Safe exits are on ground beside the vehicle, outside the
  vehicle body. Spawn cleanup uses `BedWorld.clearSpawnPoint` to clear matching
  spawn points and preserve any later spawn set elsewhere.
- An immutable `RoofTentState` holds one occupant, the exit cell, and the spawn
  setters. Entry fails while occupied, and leaving by another player has no
  effect. A player occupies at most one roof tent; entering another releases
  the first. The entity hit handler routes dye to paint first, accepts one paint and
  one fold request per player per tick, then defers each with `system.run`.
  Three hits by the same player with at most 100 ticks between consecutive hits fold the tent.
  Folding by hand or because the host moves or disappears drops one item at the tent (owner decision 2026-12-25: all gear drops on the spot).
  Host checks run every 4
  ticks, faster than ordinary hosted gear checks.
- Roof tents lay no room blocks and claim no camp-space cells. A hosted tent
  therefore overlaps its host without the ground tent's vehicle-space refusal;
  it does not prevent the host from departing. Ground placement checks vehicle
  and ground-tent space before spawning the entity.
- Roof tent paint follows the shared palette and dye behavior of 0135, with its
  own entity and assets.

- Give each Survival player one roof tent item on their first eligible join,
  including existing players without the receipt flag. Creative players receive
  nothing and are not marked, so a later Survival join remains eligible. Creative players
  can take the recipe-free roof tent from their catalog.

### Crawl mechanism

Entry uses a sneak-through low entrance: a player within the roof tent interaction
reach must sneak while interacting with the tent. The stable Script API cannot
force a crawl pose; the entry use case opens the flap and moves the sneaking
player into the interior. Interacting again as the occupant opens the sleeping
bag menu with Sleep and Get out. Cancelling leaves the player inside. To leave
by sneaking, first release the entry sneak and then sneak again; this release
requirement prevents the entry gesture from immediately ejecting the player.
Player leave, death and dimension-change events also invoke the exit use case.
The occupant adapter searches loaded terrain around the saved entrance with
`searchExitCell`. Both feet and head must be in air outside vehicle and camp
space, over a solid, non-liquid floor free of clearable decorations.

### Ladder mechanism

No climbable blocks are placed. The SUV ladder is the roof tent entity's
`ladder` property and hangs from the tent's side on the vehicle's left, which is
the viewer's right when looking at the vehicle from the front. The mount
entrance is the foot of that ladder, so "the rotated mount entrance" below means
that left-side foot; the camper adds no ladder and uses its existing rear ladder's
roof end. Alongside direct entity interaction reach, a player within
`entranceReach` (1.5 blocks horizontally) of the rotated mount entrance may enter
by the usual sneak interaction. Their feet must be within `entranceBand`
(1.5 blocks vertically) of host ground height when the mount has a ladder, or
host roof height for either kind. Entry teleports the player into the tent;
exit uses `exitCell` and the loaded-terrain search. Nothing is left in the world
when the tent is removed because no blocks exist for this mechanism.

## Consequences

Camp owns the roof tent lifecycle while vehicles supply only mount data and a
shared host-state query. Adding a supported kind requires profile data rather
than a kind-specific camp branch. Unknown host state preserves saved shelters
across unloaded chunks, but removal waits until presence is known.

The domain rules can be tested without Bedrock. Entity assets, application actions,
occupant ejection, spawn clearing, and paint have automated coverage. The fused
`roof_tent_course` checks engine behavior; its BDS run and PC/mobile acceptance
remain unverified. The ADR remains Proposed until the roof tent manual checks pass
on both input types. Revisit the host port if another feature needs state beyond
this snapshot; do not pass live vehicle objects across the boundary.
