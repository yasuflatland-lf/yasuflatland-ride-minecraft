# 0276. Run terrain operations without a side limit

- Status: Accepted
- Decided in: #3373
- Date: 2026-12-28
- Supersedes in part: [0233](0233-round-shapes-and-terrain-operations.md): Decision 3's side limit and the handling of unreadable cells in Decisions 4 and 5
- Related: [0232](0232-undo-skips-conflicting-cells.md): conflicts when undoing an earlier edit

## Context

The owner clears deserts and mountains with Remove above and fills valleys with Fill below to make roads and flat land. The 32-block limit on each side forces the owner to split a large area into several selections. Today Remove above silently skips unreadable cells. Fill below treats them as walls, so it can miss connected hollows beyond them. Once a job starts, the owner cannot stop it.

Can `dimension.getTopmostBlock` distinguish a loaded all-air column from an unloaded one and find every kind of highest block? If so, Remove above could skip the air above each column without leaving blocks behind. The measurement below answers the first question yes and the second no.

### Rejected alternatives

- Remove only the side limit and report skipped cells. The far side stays unprocessed every time it lies beyond the loaded chunks.
- Force chunks to load with `tickingarea`. A crash can leave ticking areas in the world, the limit is 10 areas, and this approach is unmeasured on a Realm and on iPad.

### Measurement: drops when a block is erased

On 2026-12-30 the #3392 version of the in-game scenario `build_erase_drops` ran five times on Bedrock Dedicated Server 1.26.71.1 in a flat world with no player connected. The test pack declares `@minecraft/server` 2.0.0 and the Behavior Pack declares 2.2.0.

The scenario erased each cell with `BedrockBlockWorld.setState(..., AIR)`, which calls `Block.setPermutation`. For each populated case it placed and filled the block again and erased it with a one-cell `fill ... air`. It recorded entity spawns near the cell for 5 ticks after each write. For `setPermutation`, `dt` is the number of ticks since the write and `d` is the distance in blocks outside the written cell's box along the axis with the greatest overhang. A dash in the `fill` column means the scenario skipped the repeat.

Drop positions are random on every run. The table shows one run, with one drop per case that produced an item. A small `d` in a row does not mean that case has spare margin below the 1-block limit.

| Case                                                   | Filled via     | `setPermutation` count | Max `dt` | Max `d` | `fill` count | What dropped                  |
| ------------------------------------------------------ | -------------- | ---------------------: | -------: | ------: | -----------: | ----------------------------- |
| Chest                                                  | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Double chest, first half                               | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Double chest, second half                              | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (emerald)       |
| Barrel                                                 | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Undyed shulker box                                     | Component      |                      0 |        - |       - |            0 | -                             |
| Furnace                                                | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Hopper                                                 | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Dispenser                                              | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Crafter                                                | `replaceitem`  |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Brewing stand                                          | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (nether wart)   |
| Chiseled bookshelf                                     | `replaceitem`  |                      1 |        0 |  0.0000 |            0 | Contents only (book)          |
| Decorated pot                                          | Could not fill |                      0 |        - |       - |            0 | -                             |
| Copper chest                                           | Component      |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Oak shelf                                              | `replaceitem`  |                      1 |        0 |  0.0000 |            0 | Contents only (diamond)       |
| Jukebox                                                | Component      |                      1 |        0 |  0.6273 |            0 | Contents only (music disc 13) |
| Lectern                                                | Empty          |                      0 |        - |       - |            - | -                             |
| Campfire                                               | Empty          |                      0 |        - |       - |            - | -                             |
| Flower pot                                             | Empty          |                      0 |        - |       - |            - | -                             |
| Item frame                                             | Empty          |                      0 |        - |       - |            - | -                             |
| Standing sign                                          | Empty          |                      0 |        - |       - |            - | -                             |
| Bee nest                                               | Empty          |                      0 |        - |       - |            - | -                             |
| Mob spawner                                            | Empty          |                      0 |        - |       - |            - | -                             |
| Crafting table                                         | Empty          |                      0 |        - |       - |            - | -                             |
| Erase stone behind wall torch                          | -              |                      1 |        1 |  0.4357 |            - | Block item (torch)            |
| Erase stone under white carpet                         | -              |                      1 |        1 |  0.9923 |            - | Block item (white carpet)     |
| Erase stone behind wall sign                           | -              |                      1 |        1 |  0.3884 |            - | Block item (oak sign)         |
| Erase upper half of oak door, lower half loses support | -              |                      1 |        1 |  0.3769 |            - | Block item (wooden door)      |
| Erase bed foot, head loses support                     | -              |                      0 |        - |       - |            - | -                             |
| Erase bed head, foot loses support                     | -              |                      0 |        - |       - |            - | -                             |
| Painting on a wall                                     | -              |                      - |        - |       - |            - | Not measured                  |
| Filled item frame                                      | -              |                      - |        - |       - |            - | Not measured                  |

- The crafter, chiseled bookshelf and oak shelf have no inventory component in this version. The scenario filled them with `replaceitem` and could not read their contents back. Each `setPermutation` drop confirmed the item was there.
- Neither the inventory component nor `replaceitem` could fill the decorated pot, so both writes were measured with the pot empty.
- The populated shulker box dropped nothing with `setPermutation`.
- Erasing the first half of the double chest with `fill` left the second half empty. The scenario refilled it before erasing it. With `setPermutation` the second half kept its emerald.
- Every dependent block, including both bed halves, was air after the erase.
- `build_erase_drops` cannot set up a painting on a wall or a filled item frame. Both require a player. [BT83](../manual-test.md#building-tools-adr-0198) passed on an iPad on a Realm on 2026-12-30, so neither left anything behind there. Their drop distance and delay were not measured.

Across all five runs, the largest observed `d` was 0.9923 for the white carpet in the run shown above.

- For white carpet, `d` ranged from 0.4593 to 0.9923.
- For the wall sign, `d` ranged from 0.3853 to 0.8525.
- For the jukebox, `d` ranged from 0.1540 to 0.7342.
- For the wall torch, `d` ranged from 0.3172 to 0.6523 over four runs. The fixture failed in the first run.
- For the lower half of the oak door, `d` ranged from 0.1773 to 0.3769.

All other item drops had `d` = 0.0000 in every run in which they were measured.

**Erase Rule A** applies. Across all five runs, every observed drop from `setPermutation` appeared on the tick of the write or the next tick (`dt` = 0 or 1) and at most 1 block outside the written cell on any axis (`d` at most 1). For [4/6] (#3395), Remove above only needs to sweep items dropped by the erase within those time and distance limits. This rule is independent of Rule A and Rule B in the `getTopmostBlock` measurement below.

## Decision

1. Accept any x and z side lengths for both operations. Neither has a block count limit. Write only within the selected x and z extents. Fill below alone reserves one visited bit per cell from the dimension floor through the higher tap, inclusive. Refuse the selection as too large if width × depth × layers exceeds 134,217,728 visited marks (16 MiB of bits).
2. Keep unreadable cells pending until they become readable. Never skip them, treat them as walls or force chunks to load. Resume processing when they load. A waiting job spends tick budget only on probes. When nothing is left to do and nothing is pending, end the job and report completion.
3. Run Remove above one column at a time, from the top the adapter reports down to the layer just above the lower tap. Spend no step on air above that reported top. Under Rule B, the adapter reports the dimension's highest block Y as the top of every readable column. This saves no steps, so Remove above still costs one step per cell. If a column becomes unreadable, keep the rest pending.
4. Run Fill below from the higher tap layer through connected air and liquids along six-neighbor paths. When a pending cell becomes readable, check whether it can be filled and continue traversal through it if so. Solids and protected cells remain walls.
5. End a job automatically after 5 minutes (6,000 ticks) of waiting with no block change. Restart the timer on any block change. The owner chose this limit so a forgotten job cannot erase later construction. Keep the idle limit and other tuning values in `BUILD_SPEC`.
6. Let the owner stop any running terrain job from the wand menus, including while it waits. End the job when the owner leaves the server or changes dimension. Keep it running when the owner dies, switches items or leaves build mode. Stopping or ending a job leaves its changes in place. Never report unfinished work as complete. Jobs do not resume after a server restart or `/reload`.
7. Show progress on the action bar only while the owner is in build mode. Announce waiting, completion after waiting and automatic ends in chat. On an idle end, give the processed count and say that work remains.
8. Remove items that Remove above causes to drop. After each successful erase, use the window of [0137](0137-clear-block-columns-with-the-blade.md) to sweep newly spawned items in the same dimension within one block of the cell on each axis on the erase tick or the next tick.

### Measurement and adapter rule

On 2026-12-28, throwaway test pack code that was never merged ran on Bedrock Dedicated Server 1.26.71.1 with `@minecraft/server` 2.0.0. The world was flat and no player was connected. A ticking area held the loaded columns. The script placed each test block at y=64 over stone, substituting grass block at y=63 for two cases. It read back the blocks before calling `getTopmostBlock`. The default call was used except where shown.

| Case                           | Highest position read back                                                                  | `getTopmostBlock` result             |
| ------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------ |
| Flat control                   | `getBlock` returned `minecraft:air` at y=64. The script did not read back the flat surface. | `minecraft:grass_block` at y=-61     |
| Loaded all air, default        | `minecraft:air` throughout y=-64 to 319                                                     | `undefined`                          |
| Loaded all air, `minHeight=64` | `minecraft:air` throughout y=-64 to 319                                                     | `undefined`                          |
| Never generated, unloaded      | The column was unreadable. `getBlock` returned `undefined` at y=64.                         | Threw `LocationInUnloadedChunkError` |
| Generated, then unloaded       | `minecraft:gold_block` at y=64 before unload, `undefined` there after unload                | Threw `LocationInUnloadedChunkError` |
| Water on stone                 | `minecraft:water` at y=64                                                                   | `minecraft:stone` at y=63            |
| Lava on stone                  | `minecraft:lava` at y=64                                                                    | `minecraft:stone` at y=63            |
| Oak leaves on stone            | `minecraft:oak_leaves` at y=64                                                              | `minecraft:stone` at y=63            |
| Short grass on stone           | `minecraft:short_grass` at y=64                                                             | `minecraft:stone` at y=63            |
| Short grass on grass block     | `minecraft:short_grass` at y=64                                                             | `minecraft:grass_block` at y=63      |
| Torch on stone                 | `minecraft:torch` at y=64                                                                   | `minecraft:stone` at y=63            |
| Snow layer on stone            | `minecraft:snow_layer` at y=64                                                              | `minecraft:stone` at y=63            |
| Snow layer on grass block      | `minecraft:snow_layer` at y=64                                                              | `minecraft:grass_block` at y=63      |
| White carpet on stone          | `minecraft:white_carpet` at y=64                                                            | `minecraft:stone` at y=63            |
| Glass on stone                 | `minecraft:glass` at y=64                                                                   | `minecraft:glass` at y=64            |
| Bottom oak slab on stone       | `minecraft:oak_slab` at y=64                                                                | `minecraft:oak_slab` at y=64         |

The probe did not measure other blocks, a chunk loaded but not ticking, a Realm, an iPad or PC client, or natural terrain.

- **Rule A** applies only if loaded all-air and unloaded columns can be distinguished and the call skips none of the listed blocks. Use the returned block as the highest block.
- **Rule B** applies otherwise. Read one cell at the dimension's highest block Y. If the cell is unreadable, report the column as unreadable. For any other result, report that highest Y as the top.

The adapter implements Rule B. A loaded all-air column returns `undefined` and an unloaded column throws `LocationInUnloadedChunkError`, so the two can be told apart. But `getTopmostBlock` skipped water, lava, oak leaves, short grass, torch, snow layer and carpet and returned the block below. Only glass and the bottom slab were returned at y=64.

### Unchanged

- Neither operation can be undone. Keep no history or blocks for Undo. Undo still addresses the previous undoable edit and skips conflicts (0232).
- Both operations skip protected cells (vehicle space, tent space and blocks tagged `yasu_ride:laid`) and keep the original selection available for Copy. Remove above clears even kept types outside protected cells. Fill below still treats kept types as barriers.
- Keep the owner's automatic escape if the edit buries them.
- Refuse falling and support-dependent materials for Fill below.
- Share 4,096 steps per tick across all edit jobs.

## Consequences

Large, tall areas take a long time because Rule B costs Remove above one step per cell, including air. Revisit the adapter if the engine can report the top without skipping any block. Fill below can still refuse a large selection to bound the memory used by visited marks.

The owner may need to walk back to load distant chunks. While a terrain job waits for chunks, the owner's build session still refuses other edits as `busy` until the job ends or the owner stops it. A stop or timeout can leave a partial edit that cannot be undone. To finish it, the owner must select the area and run the operation again.

Issues #3374 to #3380 cover the implementation and its documentation. [Build tools](../specs/build-tools.md) describes the current behavior.
