# 0271. Hand out rides and tools from a toolbox

- Status: Proposed
- Acceptance condition: The owner confirms automatic grants and removals, opening, item delivery and Put away on PC and iPad, on foot and while driving.
- Date: 2026-12-17
- Supersedes: [0023](0023-starter-vehicle-on-first-join.md)
- Supersedes in part: [0136](0136-bulldozer.md): Giving the Bulldozer as a second starter
- Supersedes in part: [0067](0067-camper.md): Keeping the SUV as the starter item
- Related: [0046](0046-organize-each-layer-by-feature.md)
- Related: [0181](0181-a-road-paver-on-the-bulldozer.md)
- Related: [0198](0198-one-build-wand-without-a-bulldozer.md)
- Related: [0243](0243-copy-the-build-wand-box-as-an-engine-structure.md)

## Context

Survival players want to drive and build as soon as they start. Almost free recipes still require gathering ingredients. The first-join SUV and Bulldozer take two slots and leave other rides and tools out. Their receipt flags also prevent replacement after a loss. A single unstackable tool fills a vanilla bundle. A menu lets one reusable item offer all 20 choices. Creative players take rides and tools from the Items tab, so the toolbox adds nothing there.

## Decision

1. Use the single-stack Ride Toolbox in any mode to open the first menu. Choose Vehicles, Building Tools, Warp or Vehicle Equipment to open an item menu, or choose **Put away** (Decision 4). Only Building Tools offers **Take all**. Closing either form ends the interaction. The toolbox stays in its slot. Claim entity interaction events only while riding. On iPad, long press the vehicle or use its interact button while riding.
2. Give one vehicle item or Warp Block on every choice (`each`). Give each other item only if absent from the inventory and offhand after selection (`single`). Give missing items in menu order for **Take all**. Report an empty result and drop overflow at the player's feet. Charge nothing. Explain the three one-per-player limits and the loss of Camper decorations before the player chooses a vehicle.
3. Each supplying feature exports its own IDs. Pass them through `bootstrap.ts` to the toolbox stock builder. Keep the supply policy and menu flow in the toolbox feature and reuse the shared form guard and item opener with a five-tick press window.
4. Add **Put away** as the last button in the first menu. Clear entire stacks of every stock ID from the inventory and offhand, regardless of how the player got them. Keep the toolbox in the selected slot if present, or the first toolbox found, and clear any extras. The action bar counts individual stock items removed and reports nothing to put away if that count is zero. Read, plan and clear in the same tick so an item moved into a slot is safe. The action needs no confirmation because every stock item is free to take again and vehicle items hold no data. Other items, chests and placed vehicles are outside its scope.
5. On every `playerSpawn` (join or respawn) and `playerGameModeChange`, schedule a check with `system.run`. Look up the player by ID and read the current mode and carried items then. Give one toolbox to a Survival or Adventure player who carries none in the inventory, hotbar or offhand, unless a toolbox item already lies within two blocks of them (`TOOLBOX_SPEC.atFeetRadius`), such as the overflow of an earlier grant. Drop overflow at their feet. Skip absent players. Keep no receipt flag. Creative and Spectator receive no automatic toolbox. On the same check, clear every toolbox stack from the hotbar, inventory and offhand of a Creative player. Leave Spectator inventories unchanged. Keep the toolbox out of the Creative inventory and keep `/give @s yasu_ride:toolbox` available. The pickup re-check is expected to stay inactive because the requested `@minecraft/server` 2.2.0 does not declare `entityItemPickup`. When the engine provides the signal, defer a check with `system.run` after a player picks up a toolbox. Apply the same grant rule to each other player within four blocks of the picker in that dimension (`TOOLBOX_SPEC.recheckRadius`). This covers the two-block drop radius plus pickup reach. Each new drop can satisfy the next player's check. Only the player's own spawn or mode change triggers Creative removal.
6. Stop giving vehicle items on join in all modes. Leave other existing items, placed vehicles and the separate roof tent and beach parasol grants intact. Leave the saved player properties `yasu_ride:starter_received` and `yasu_ride:bulldozer_starter_received` unread in old worlds. Never reuse either name.

## Consequences

Returning players qualify on their next join. A failed grant or a lost toolbox can be replaced at the next check. A toolbox in a chest or more than two blocks away on the ground does not prevent another grant, so players can accumulate extras. We accept this to keep recovery simple. A toolbox obtained in Creative stays until the player's next spawn or mode change.

The build tools and Road Paver consume no blocks in Survival. Access to them makes block duplication possible from the start. The owner accepts this consequence on the home LAN server (0181, 0198, 0243). Revisit free access if the server needs a resource economy. Existing recipes and fleet limits still apply. Repeated choices can leave items on the ground when the inventory is full.
