# 0122. A low chair to sit on outside the vehicles

- Status: Proposed
- Acceptance condition: the in-game checks under Consequences pass: place, sit, and three-hit fold-up of the low chair (#464, #467)
- Extended by: [0129](0129-share-room-primitives-between-features.md): camp space checked by the vehicles
- Extended by: [0130](0130-a-tent-entity-whose-hits-land-on-its-blocks.md): camp and the Camping Gear group
- Extended by: [0131](0131-pitch-a-tent-in-the-camp.md): the camp feature and three hits
- Extended by: [0144](0144-split-camping-gear-into-inside-and-outside-groups.md): its own creative group, Proposed
- Extended by: [0152](0152-a-two-seat-folding-camp-table.md): outside camping gear
- Extended by: [0153](0153-a-polished-folding-fire-pit.md)
- Extended by: [0168](0168-a-dutch-oven-and-a-grill-for-the-fire-pit.md)
- Extended by: [0169](0169-a-lantern-for-the-oil-lamp-and-a-noga-chair.md)
- Extended by: [0170](0170-measure-suv-side-view-proportions.md): footprint
- Extended by: [0180](0180-a-wide-bulldozer-blade.md): `footprint`
- Date: 2026-10-22
- Extends: [0008](0008-vehicle-item-and-breaking.md): placing from an item and taking back with three hits
- Extends: [0046](0046-organize-each-layer-by-feature.md): feature folders
- Extends: [0093](0093-decorate-the-parked-camper.md): the Camping Gear group

## Context

Issue #464 asks for camping gear that stands outside the car: a low folding aluminium camp chair, like the four reference photos, that seats the player when they press "Sit".

1. Everything the add-on placed in the world until now was either a vehicle or decor inside a parked camper (0093). The chair is neither. It is not driven, so it does not belong to the `vehicle` feature, which holds every driven entity (0046). Decor lives in the camper's furniture slots and is not an entity a player can sit on.
2. Placing the chair must not land it inside a vehicle or a parked camper's room. The vehicle feature knows where its vehicles stand and which cells its room blocks fill (0068, 0093), but a second feature cannot import it (0046).
3. On touch screens a short tap on an entity is an attack and a long press is the interaction (0036). A rule that took the chair back on one hit would fold it up whenever a player tapped it to sit.
4. Seats on the deck seat entity (0063) already use `minecraft:rideable` with the `action.interact.yasu_ride.sit` text ("Sit", already translated), which gives mobile players a Sit button.

## Decision

- **A new `camp` feature.** The chair gets `src/domain/camp`, `src/application/camp`, and `src/infrastructure/camp`, with its own `installCamp()`. `installVehicles()` returns `isVehicleSpace(dimensionId, cell)`, and `bootstrap.ts` hands it to `installCamp()`, so only the composition root knows both features. `tests/architecture.test.ts` keeps an example of this wiring.
- **Shared helpers move to `shared/`.** The hit counter in `src/domain/shared/hitCounter.ts` takes a rule with `hits`, `resetTicks`, `scope`, and `minBySamePlayer`. The default of 1 for `minBySamePlayer` leaves chair and vehicle recovery unchanged. Vehicles use `SPEC.takeBack` to count per player. Chairs use `GEAR_RECOVERY` to count per player on each chair. Both rules use `TAKE_BACK_PACE` for the count and reset window. `consumeHeld`, `giveOrDrop`, and `isCreative` move to `src/infrastructure/shared/engine/players.ts`.
- **The entity.** `yasu_ride:low_chair` (`low_chair.se.json`) is summonable but never spawns on its own. Its families are `yasu_ride_low_chair` and `inanimate`, so vehicle rams skip it (0006). It has a 0.75 x 1.0 collision box and physics with gravity and collision, so it settles onto whatever holds it: through short grass, a flower, or another block with no collision, onto a carpet, a snow layer, or a slab. A vehicle settles the same way after it is placed (0008), and without gravity a chair placed by clicking the top of short grass would hang a block above the dirt. It cannot be pushed, takes no damage from any cause, is persistent, and has no behaviors, movement, or despawn component. `minecraft:rideable` seats one player at `[0, 0.14, 0.1]` with the interact text `action.interact.yasu_ride.sit` and `crouching_skip_interact`. The seat height puts the player 0.24 below the sling's top (6 px), as the camper's front cushion top sits about 0.24 above its seat.
- **Placing it.** The item `yasu_ride:low_chair_item` (stacks to 16) follows the vehicle pattern on land (0008, 0024): `beforeEvents.playerInteractWithBlock`, the first event only, once per player per tick, then `system.run` with the hotbar slot. Only the top face of a block places it. The chair spawns on that block, `(x + 0.5, y + 1, z + 0.5)`, and settles from there, turned to face the player: the player's yaw plus 180 degrees, snapped to 45 degrees (`CHAIR_SPEC.yawStep`). It is refused, leaving the item unconsumed, in this order:
  - the clicked block is one of this add-on's blocks (a camper's room blocks), or the cell above it is vehicle space;
  - the two blocks above the clicked one (`CHAIR_SPEC.clearance`) are not both air, so a seated player's head fits;
  - a chair already stands in that cell, looked for from up to a block below it, where a chair settles through short grass or a slab's empty half;
  - outside Creative, the slot no longer holds the item.

  Take the item only after the placement checks pass in Survival. A failed spawn refunds any item taken and removes any partially configured entity.

  A click on our blocks or in vehicle space is not cancelled, so a camper's doors and other blocks still work with the chair in hand.
- **Vehicle space.** A cell is vehicle space when a vehicle laid a room block in it or in the block under it (`dockCellOwner`), or when a loaded vehicle's footprint reaches into it: the cell's ground square is less than the kind's `footprint` from the vehicle's center, and the cell is 0 to the placement clearance's `height` blocks above the vehicle's cell. `footprint` is a new per-kind profile value (0050), the farthest any part of the body or a stand-in box reaches from the center, so the circle covers the vehicle at any heading: 2.35 for the SUV (its rear corners reach 2.32 in `suv.geo.json`), 3.89 for the sports boat (greatest horizontal radius 3.8856, ADR 0264), and 4.5 for the camper (its outer bumper stand-in boxes reach 4.46, 0116). `tests/packs/vehicleFootprint.test.ts` checks each footprint against its model. The placement clearance is not used for this: the SUV's one-cell clearance covers 1.5 blocks from its center, short of its 1.85 front and 2.22 rear, so a chair two cells ahead of a parked SUV would have overlapped its bumper.
- **Taking it back.** Ignore dye hits before checking for duplicate swings. Defer the first non-dye hit per player per tick with `system.run`, recording the tick of the swing. Three hits by the same player with gaps of at most 100 ticks (`CHAIR_SPEC.recovery`, set to `GEAR_RECOVERY`) while nobody sits on it fold the chair: it drops one chair item where it stood and disappears, as a vehicle drops its item (0008). Hits while someone sits are not counted. Each hit that does not fold it shows `yasu_ride.hint.low_chair_hits` ("Hit %s more to fold up the Low Chair") on the action bar. The scriptevent `yasu_ride:test_chair_hit <entity id>`, accepted only from the Server source, hits a chair without a player for in-game tests.
- **Staying out of the vehicles' way.** The chair's hits are handled only for `yasu_ride:low_chair`, and the vehicles' handlers only take vehicle and stand-in types. Hints, the fleet, and the drive loop query the vehicle family. The chair is not listed in `tools/camping_gear.json`, so it is never a decor item and the camping gear box does not hold it.
- **Getting one.** The Camping Gear creative group lists the chair item after the gear. Survival players craft it on a crafting table from the shaped recipe `"L  "`, `"SLS"`, `"I I"` (L leather, S stick, I iron ingot), since the gear box, the only other source of camping gear, does not hold it.
- **Model.** `tools/gen_low_chair.py` writes `geometry.yasu_ride.low_chair` and its 16 x 16 texture of 4 x 4 swatches; `pnpm model` runs it and `pnpm model:check` checks it. The model, front at -z (0009), is about 12 px wide: rubber feet, four aluminium legs up to wooden armrests that stick 1 px past the front legs, side rails and cross bars under a brown canvas sling with a darker front binding and seam, a canvas back with darker bindings reclined 12 degrees toward +z on two uprights, an X brace between the front legs below the seat, and a larger X brace across the back legs. The generator keeps it within x +-6.5, y 0..17, and z +-8 px, and checks that the back leans back. `render_preview.py` draws its 128 px preview (`docs/images/items/camping-gear/low_chair.png`) and its 32 px item icon the same way as the gear's.
- The Resource Pack moves to 0.1.101, and the Behavior Pack's dependency on it with it (0015). 0.1.100 is left to the sports boat seat change on `fix/sportsboat-rear-seats`, which bumps it to that number, so the two do not ship different Resource Packs under one version; if this merges first, that branch moves past 0.1.101 instead.

## Consequences

- Players can set chairs around a parked camper, sit on them, and fold them back up with three hits, the same count as a vehicle.
- The camp feature can grow more outdoor gear with the same pattern; anything it needs from the vehicles comes through bootstrap.
- The chair falls if the block under it is broken, like a vehicle. In water it sinks to the bottom.
- The chair does not turn its collision box; at 0.75 wide it fits inside the block whichever way it faces.
- A chair placed before a camper parks next to it may end up inside the camper's room; parking does not check for chairs, and the chair keeps its cell. Placing is refused only in the other order.
- The in-game test `low_chair_seat_and_take_back` summons a chair, checks its one seat and family, hits it once and checks it stays, then hits it twice more and expects it gone and one chair item dropped. `low_chair_settles_through_grass` summons a chair a block above short grass, where a click on the grass places it, and expects it on the ground under the grass with the grass left in place.
- Check in game before this ADR is Accepted: the seat height (0.14) and depth (0.1) look right with a player seated, on PC and on a phone; the mobile Sit button appears on a long press; a placed chair faces the player; placement is refused on a camper's floor and up to two cells from a parked SUV; a chair placed on short grass, a carpet, or a slab rests on it; the chair does not turn when the seated player looks around; and a short tap on the chair from a phone counts as a hit, not a sit.
