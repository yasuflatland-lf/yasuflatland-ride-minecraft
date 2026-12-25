# 0131. Pitch a tent in the camp

- Status: Proposed
- Acceptance condition: the Tent checks T1 to T10 in manual-test.md pass (#505, #519)
- Superseded in part by: [0209](0209-lay-the-ground-tent-as-a-trapezoid-of-stepped-cells.md): footprint, room membership, and tunnel cell layout
- Extended by: [0132](0132-open-and-close-each-tent-flap-alone.md): the tent's cells and loop
- Extended by: [0133](0133-sleep-on-the-tent-mattresses.md): the tent's laid cells, its hit rule, and the hitbox that keeps taps inside off the entity
- Extended by: [0134](0134-switch-the-tent-lantern-with-the-headlight-switch.md): the tent's cells and shelter
- Extended by: [0135](0135-repaint-the-tent-with-dyes.md): the tent's hit paths
- Extended by: [0200](0200-roof-tent-as-a-host-bound-camp-entity.md): host-bound placement and removal
- Extended by: [0207](0207-lay-a-rain-ceiling-over-an-occupied-roof-tent.md): reuse the invisible tent ceiling for roof tent rain shelter
- Extended by: [0208](0208-fold-tents-with-older-layouts-on-load.md): registry layout versions and load-time folding
- Date: 2026-10-23
- Extends: [0068](0068-park-the-camper-with-room-blocks.md): clearing passable decorations and the hidden hit box
- Extends: [0101](0101-give-invisible-blocks-a-hidden-cube.md): invisible blocks
- Extends: [0116](0116-a-bumper-stand-in-takes-the-camper-hits.md): hit boxes fixed from spawn
- Extends: [0122](0122-a-low-chair-to-sit-on-outside-the-vehicles.md): the camp feature and three hits
- Extends: [0129](0129-share-room-primitives-between-features.md): camp space checked by the vehicles
- Extends: [0130](0130-a-tent-entity-whose-hits-land-on-its-blocks.md): the tent's cells, entity, and hit surfaces

## Context

0130 fixed the tent's cell layout, its entity, and the rule that its hits land on its
own blocks, but nothing could pitch it. This decision records how the item pitches a
tent, how its invisible wall and ceiling cells turn it into a shelter, and how three
hits take it back into its item.

The engine limits of 0068, 0084, and 0116 still decide the hit design: a
`minecraft:custom_hit_test` changed after spawn never reaches the client, hit box
pivots never turn with yaw, a block cannot be placed inside an entity's collision box,
and a tiny box inside a full block cannot be tapped. The stable API (0001) has no
`Block.isSolid`.

## Decision

### Pose and cells

The tent faces the player who pitches it. `tentPose(clicked, playerYaw)` puts local
`(0, 0, layer 0)` on the cell above the clicked block and snaps the yaw to
`normalizeYaw(round((playerYaw + 180) / 90) * 90)`. A snow layer, a carpet, leaf
litter, or a plant covers the ground and takes the click itself, so `tentGround` first
steps down through passable decorations of the shared list to the block they rest on;
the decorations then fall in the clear cells and are cleared with the rest. Local cells are `{ x, depth, layer }`:
`x` toward the tent's left; `depth` behind the tarp's
front edge, 0..11 (`depth = 11 - z` in 0130's frame); `layer` 0 resting on the ground.
The grid `LocalFrame` maps these to left, negative ahead, and up on exact cardinal
axes.
The entity stands at the bottom middle of local `(0, 11, 0)`, the rear wall's middle cell.

`tentCells(pose)` lays 137 cells:

| Part         | Cells                                                      | Count |
| ------------ | ---------------------------------------------------------- | ----- |
| Front wall   | depth 3, x -2..2, layers 0..2, plate toward the front room | 15    |
| Side walls   | x 3 and x -3, depth 4..10, layers 0..2, plates toward x 0  | 42    |
| Inner wall   | depth 8, x -2..2, layers 0..2, plate toward the front room | 15    |
| Rear wall    | depth 11, x -2..2, layers 0..2, plate toward the bedroom   | 15    |
| Room ceiling | layer 3, x -2..2, depth 4..10                              | 35    |
| Tarp ceiling | layer 2, x -2..2, depth 0..2                               | 15    |

That is 87 `yasu_ride:tent_wall` cells and 50 `yasu_ride:tent_ceiling` cells. The
flap cells of 0130 are laid as closed walls until 10/13; the mattress cells stay air
until 11/13. The wall's `yasu_ride:face` state and saved cells encode plate sides as 0 for -z,
1 for +z, 2 for -x, and 3 for +x. The domain represents these sides as strings,
and the cell codec converts them at the persistence and block-state boundaries. Its
2 px plate has equal collision and selection boxes, so hits from outside reach it.
The ceiling is a 3 px plate at the bottom of its cell, so the headroom is exactly 3
in the rooms and 2 under the tarp. Both blocks use the hidden cube of 0101 and are
indestructible.

### Pitching

`PitchTent` surveys, plans, and lays in one call on the tick after the press, so the
check and the lay see the same world. `planPitch` refuses for the first rule that fails,
in this order, and the item is kept:

1. `limit`: the world already holds 4 tents, in all dimensions together.
2. `vehicle`: any of the 336 clear cells (x -3..3, depth 0..11, layers 0..3) is vehicle
   space. Every layer is asked, because the clear rule reads a camper's light-block
   cells as air and would miss a dock cell above the ground.
3. `crowded`: a player or another entity with health (a mob, a Low Chair) meets the footprint box.
4. `blocked`: a clear cell is another tent's camp space (its corner columns and the air
   above its tarp read as air, so tents could overlap there), or is unreadable, or neither air (a light block reads as air)
   nor a passable decoration from the shared list of 0068 and 0119. This catches a step.
5. `ground`: a ground cell under the 84 columns is unreadable, air, liquid, or a passable
   decoration. This catches a hole. A slab or another block that is not full still
   counts as ground, since the stable API has no `isSolid`.

On success the item is taken (not in Creative), the decorations are cleared top first
without drops, and the entity is spawned, registered, and its cells laid. A failed
spawn gives the item back. A failure after the spawn is logged and undone step by
step, the registry entry first, so one failed step cannot leave an entry that holds a
tent slot and its camp space for good. The registry writes the property before it
updates its cache.

### Registry and camp space

The world dynamic property `yasu_ride:tents` holds the pitched tents as
`[{"id","dimensionId","pose":{"x","y","z","yaw"}}]`, read lazily on first use. Each
tent's laid cells are saved on its entity as `yasu_ride:tent_cells`, through the shared
`CellLayer` of 0096. Both shapes are fixed from this decision; later PRs may add
`TentBlock` members but must still read them.

`isCampSpace` answers from the registry: every clear cell of a registered tent is camp
space, so the vehicles refuse it (0129) even before the tent is loaded. The laid-block
owner falls back to the registry the same way, so a hit or a Creative break right
after `/reload` or a restart still finds its tent.

The loop lays every registered tent whose entity is loaded, and its live set for
`clearGone` is the registry, not the loaded entities: a tent whose entity chunk unloads
keeps its cells in a neighbor chunk that stays loaded. Only tents taken down or killed
in a loaded chunk (0125) leave the registry. An unreadable registry is rebuilt from
loaded tents instead of being read as empty, and rebuilding stays on because the
script cannot know when every tent has loaded (O-42). Outside rebuilding, an unknown
tent is removed as an orphan when it loads, after its saved cells are cleared.
Cells still in unloaded chunks stay in the layer for `clearGone`.

A take-down can come before the entity loads, because hits count from the registry.
The layer then holds nothing for the tent, so the take-down clears the loaded cells of
`tentCells(pose)` that still hold the tent's blocks, and outside rebuilding, orphan
removal clears the rest from the saved cells once the entity loads.

### Hits

Hits count on the tent's own blocks, which are world-aligned at all four yaws, and on
the entity's 0.1 hidden box at the bottom of the rear wall's middle cell. No stand-in
entity is needed, unlike the camper (0116). From inside, the rear wall's plate is in
front of the box, so taps inside reach blocks. No hit counts while a player's feet are
inside the tent (both rooms and the inner wall, x -2..2, depth 4..10, layers 0..2; not
the outer wall cells, whose plates sit on the room side so only a player outside can
stand in them, nor the tarp area or the roof); the hitter
sees "Someone is inside the tent" instead.

`entityHitBlock`, a Creative `playerBreakBlock` (whose break the shared guard of 0096
cancels), and `entityHitEntity` share the hit handler. It checks for dye first (0135),
accepts at most one paint and one take-down per player per tick across all
three paths, then defers the action with the tick of the swing. This counts a
Creative break once even when both block events fire. On a phone, holding a
press can count another non-dye swing when the engine reports it in a later tick. Three hits from outside by the same player, with at most 100 ticks between consecutive hits, take the tent down and drop one plain item where it stood (owner decision 2026-12-25: all gear drops on the spot).
Its cells that still hold its blocks are cleared, so a block a player put
in its place stays.

### Shelter

The ceiling block JSON sets `light_emission` to 4. Three layers below it the
block light is still 1, so no hostile mob spawns inside. The value is tuned in game.
Tent blocks have no decor slots for indoor camping gear. Outdoor camp chairs,
tables, fire pits, ovens, and lanterns may stand in the rooms wherever their
usual placement checks pass. Their specs refuse only vehicle space.

## Consequences

The tent can be pitched, sheltered in, and taken down. The Low Chair can stand on the
tent's floor, which is camp space and not vehicle space, but not on its walls or
ceilings, which are this add-on's blocks. Rain and snow must stop at the invisible
ceiling, and no mob may spawn inside through a night; both are manual checks, as are
the swing count of a held press on a phone and the ceiling light value. Revisit the
ground rule if a stable `isSolid` arrives.
