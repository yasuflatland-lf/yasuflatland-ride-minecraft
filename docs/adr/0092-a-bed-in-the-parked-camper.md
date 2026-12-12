# 0092. A bed in the parked camper

- Status: Accepted
- Superseded in part by: [0182](0182-a-bunk-bed-in-the-parked-camper.md): the spawn point is no longer the pressed bed cell, and the cells above the lower bed are no longer interior cargo cells
- Extended by: [0093](0093-decorate-the-parked-camper.md): the bed rule is shared
- Extended by: [0129](0129-share-room-primitives-between-features.md): the bed rule is shared
- Extended by: [0133](0133-sleep-on-the-tent-mattresses.md): the 9 px bed block and the shared sleep rule
- Extended by: [0182](0182-a-bunk-bed-in-the-parked-camper.md): the parked camper's bed
- Date: 2026-10-21
- Extends: [0068](0068-park-the-camper-with-room-blocks.md)

## Context

The owner long-pressed the bed in a parked camper at night and could not sleep. The bed is drawn only by the camper model (`tools/gen_camper.py`). The parked room of 0068 lays no block in its cells, so the tap reaches the floor block below, which does nothing. 0067 left the bed to a later ADR.

The [camper spike](../spikes/camper.md) found on a phone that a custom bed block 9 px high with an `onPlayerInteract` custom component could set the spawn point, fade the camera, and skip the night (time 12542 to 23459). An entity with `minecraft:interact` never showed a sleep button, and a vanilla bed set by a script was invalid.

## Decision

- The parked room lays `yasu_ride:camper_bed` in the two cells under the model's bed: local x 1 (left), z -2 and -3, one layer above the floor. The block draws nothing (the model draws the bed) and cannot be broken. Its collision and selection boxes cover the whole cell up to 9 px, the height of the model's mattress. The room grows from 103 to 105 cells
- The bed cells belong to the room, not to the interior. Parking still checks 168 cells: the room's 105, the 40 interior cells at layers 1 and 2 outside the bed, the 21 roof cells, and the 2 exit cells. Departure reads 61 cargo cells (40 interior, 21 roof) and the 2 exit cells. A block placed on top of the bed is in an interior cell, so it keeps the camper parked like any other block
- Long-pressing or using a bed cell in the overworld sets the player's spawn point to that cell. From time of day 12542 to 23459, the player's screen also fades to black over 0.5 s, stays black for 1 s, and fades back over 0.5 s, and the time of day becomes 0 when the screen is fully black (10 ticks). At any other time, the player sees "You can sleep only at night". Outside the overworld the bed does nothing
- One player's sleep skips the night for everyone. The `playersSleepingPercentage` game rule is not read, because a player in a camper bed is not sleeping as far as the engine knows

- The lower bed model uses fixed olive looped tweed, chamfered cushions, olive welt piping and a striped olive/khaki/cream pillow. Its 30 cubes include the three wooden base pieces left by wheel-arch carving. The main cover still reaches y 25 (9 px above the floor), the folded sheet y 25.4 and the pillow y 26; neither the bed block nor the furniture cells change. A 0.3 px foot cover uses a slab and two transverse welts instead of the study's negative-depth chamfers. Cushion radii are bounded by width, height and depth.

## Consequences

- Players can stand on the bed but cannot walk through its cells
- After the camper departs, a player whose spawn point is in its bed respawns where it was parked, one block above the ground
- Unlike a vanilla bed, sleeping does not clear the weather, and a daytime thunderstorm does not allow sleeping
- Check on a phone that a player respawns standing on the bed, not stuck inside its 9 px box. If they get stuck, move the spawn point one cell up
