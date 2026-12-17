# Ride Toolbox

- Scope: Opening the toolbox, choosing stock, receiving items and putting items away.
- Verified at: 2eed8900
- Source: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md)

## Rules

### Opening and menus

- Applies to: Players holding `yasu_ride:toolbox` in any game mode.
- Rule: The hidden, single-stack item comes from `/give`. Item use in air or interaction with a block opens the menu. Interacting with an entity opens it only while mounted. For iPad gestures, see the [item guide](../items/ride-toolbox.md). A per-player guard suppresses repeats within five ticks and during the flow. Leaving clears the press history. The first form lists Vehicles, Building Tools, Warp, Vehicle Equipment and Put away in order. Choosing a group opens a second form with translated item names and icons, with Take all first only for Building Tools. Vehicles warns that each player can have one Bulldozer, one Camper and one Sports Boat and that replacement removes the old vehicle and any Camper decorations. Cancelling either form ends the flow.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decisions 1, 3 and 4.
- Implementation: `src/infrastructure/toolbox/install.ts`, `src/infrastructure/toolbox/menus.ts`, `src/infrastructure/toolbox/itemEntry.ts`, `src/infrastructure/shared/choiceForm.ts`, `src/domain/toolbox/spec.ts`.
- Verification: `tests/infrastructure/toolbox/install.test.ts` checks press routing, menu buttons and group titles. `tests/infrastructure/shared/choiceForm.test.ts` checks icon forwarding. `tests/packs/toolbox.test.ts` checks the item, translations, icons and fleet limits.

### Stock and delivery

- Applies to: The 19 choices in the [item list](../items/ride-toolbox.md).
- Rule: Bootstrap passes vehicle, build and warp IDs to the stock builder. Groups must be nonempty and IDs unique. Vehicle items and Warp Blocks are always available. For everything else, check all inventory slots including the hotbar and the offhand after selection. Give one of each missing selection in menu order for free, keeping the toolbox. Drop overflow at the player. If nothing is missing, show an action bar message. Stop silently if the player leaves.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decision 2 and 3.
- Implementation: `src/infrastructure/bootstrap.ts`, `src/infrastructure/toolbox/stock.ts`, `src/domain/toolbox/stock.ts`, `src/application/toolbox/openToolbox.ts`, `src/infrastructure/toolbox/inventory.ts`, `src/infrastructure/shared/players.ts`.
- Verification: `tests/domain/toolbox/stock.test.ts` checks stock validation and ordered filtering. `tests/application/toolbox/openToolbox.test.ts` checks cancellation, delivery and changes while the form is open. `tests/infrastructure/toolbox/install.test.ts` checks carried items in the hotbar, inventory and offhand, Take all order and overflow. `tests/packs/toolbox.test.ts` checks coverage against the vehicle registry and creative catalog.

### Put away

- Applies to: The first menu's Put away button.
- Rule: After the choice, read, plan and clear in the same tick. Clear whole stacks of all stock items from the hotbar, inventory and offhand, regardless of how they were obtained. Keep the toolbox in the selected slot if present, or the first toolbox found in inventory order followed by the offhand. Clear any extra toolboxes. Show the total number of stock items removed in the action bar, excluding extra toolboxes. If the count is zero, show the nothing-to-put-away message. Stop silently if the player leaves. The action runs without a confirmation form and leaves camping gear, resort furniture, vanilla items, chests and placed vehicles alone.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decision 4.
- Implementation: `src/domain/toolbox/putAway.ts`, `src/application/toolbox/putToolsAway.ts`, `src/application/toolbox/openToolbox.ts`, `src/infrastructure/toolbox/inventory.ts`, `src/infrastructure/toolbox/install.ts`.
- Verification: `tests/domain/toolbox/putAway.test.ts` checks which stacks survive and the total removed. `tests/application/toolbox/openToolbox.test.ts` checks menu routing, whole stacks, zero-count feedback and player departure. `tests/infrastructure/toolbox/install.test.ts` checks the summed stack amounts, the nothing-to-put-away message, offhand removal and held-toolbox retention.

## Open issues

- [PC and iPad checks](../manual-test.md#ride-toolbox) remain pending.
