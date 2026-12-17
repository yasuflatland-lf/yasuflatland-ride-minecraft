# 0271. Hand out rides and tools from a toolbox

- Status: Proposed
- Acceptance condition: The owner confirms opening, item delivery and Put away on PC and iPad, on foot and while driving.
- Date: 2026-12-17
- Related: [0046](0046-organize-each-layer-by-feature.md)
- Related: [0181](0181-a-road-paver-on-the-bulldozer.md)
- Related: [0198](0198-one-build-wand-without-a-bulldozer.md)
- Related: [0243](0243-copy-the-build-wand-box-as-an-engine-structure.md)

## Context

Survival players want to drive and build as soon as they start. Almost free recipes still require gathering ingredients. Giving a few items directly takes up several slots and leaves other tools out. A single unstackable tool fills a vanilla bundle. A menu lets one reusable item offer all 19 choices.

## Decision

1. Obtain the hidden Ride Toolbox with `/give @s yasu_ride:toolbox`. Use it in any mode to open the first menu. Choose Vehicles, Building Tools, Warp or Vehicle Equipment to open an item menu, or choose **Put away** (Decision 4). Only Building Tools offers **Take all**. Closing either form ends the interaction. The toolbox stays in its slot. Claim entity interaction events only while riding. On iPad, long press the vehicle or use its interact button while riding.
2. Give one vehicle item or Warp Block on every choice (`each`). Give each other item only if absent from the inventory and offhand after selection (`single`). Give missing items in menu order for **Take all**. Report an empty result and drop overflow at the player's feet. Charge nothing. Explain the three one-per-player limits and the loss of Camper decorations before the player chooses a vehicle.
3. Each supplying feature exports its own IDs. Pass them through `bootstrap.ts` to the toolbox stock builder. Keep the supply policy and menu flow in the toolbox feature and reuse the shared form guard and item opener with a five-tick press window.
4. Add **Put away** as the last button in the first menu. Clear entire stacks of every stock ID from the inventory and offhand, regardless of how the player got them. Keep the toolbox in the selected slot if present, or the first toolbox found, and clear any extras. The action bar counts individual stock items removed and reports nothing to put away if that count is zero. Read, plan and clear in the same tick so an item moved into a slot is safe. The action needs no confirmation because every stock item is free to take again and vehicle items hold no data. Other items, chests and placed vehicles are outside its scope.

## Consequences

The build tools and Road Paver consume no blocks in Survival. Access to them makes block duplication possible from the start. The owner accepts this consequence on the home LAN server (0181, 0198, 0243). Revisit free access if the server needs a resource economy. Existing recipes and fleet limits still apply. Repeated choices can leave items on the ground when the inventory is full.
