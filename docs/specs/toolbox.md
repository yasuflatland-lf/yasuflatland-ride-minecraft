# Ride Toolbox

- Scope: Granting and opening the toolbox, choosing stock and receiving items.
- Verified at: fcb50ea6
- Source: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md)

## Rules

### Automatic toolbox grants

- Applies to: All players on join, respawn and game mode change.
- Rule: On both `playerSpawn` and `playerGameModeChange`, defer the check with `system.run`. Skip players who have left. Give one single-stack toolbox only to players currently in Survival or Adventure who carry none in the hotbar, inventory or offhand. Ignore chests. Drop overflow at the player's feet. Each trigger checks again without a receipt flag, including after a failed give. Creative players can take it from Items outside any group. No mode receives a vehicle automatically.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decisions 4 and 5.
- Implementation: `src/domain/toolbox/grant.ts`, `src/application/toolbox/grantToolbox.ts`, `src/infrastructure/toolbox/handlers/grant.ts`, `src/infrastructure/toolbox/players.ts`, `src/infrastructure/toolbox/install.ts`.
- Verification: `tests/domain/toolbox/grant.test.ts` covers all eight cases. `tests/application/toolbox/grantToolbox.test.ts` checks event sequences and retries. `tests/infrastructure/toolbox/install.test.ts` checks deferred grants and overflow. `tests/infrastructure/vehicle/install.test.ts` checks legacy flags. `tests/packs/toolbox.test.ts` checks Creative visibility.

### Opening and menus

- Applies to: Players holding `yasu_ride:toolbox` in any game mode.
- Rule: Item use in air or interaction with a block opens the menu. Interacting with an entity opens it only while mounted. For iPad gestures, see the [item guide](../items/ride-toolbox.md). A per-player guard suppresses repeats within five ticks and during the flow. Leaving clears the press history. The first form lists Vehicles, Building Tools, Warp and Vehicle Equipment in order. The second shows translated item names and icons, with Take all first only for Building Tools. Vehicles warns that each player can have one Bulldozer, one Camper and one Sports Boat and that replacement removes the old vehicle and any Camper decorations. Cancelling either form ends the flow.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decision 1 and 3.
- Implementation: `src/infrastructure/toolbox/install.ts`, `src/infrastructure/toolbox/menus.ts`, `src/infrastructure/toolbox/itemEntry.ts`, `src/infrastructure/shared/choiceForm.ts`, `src/domain/toolbox/spec.ts`.
- Verification: `tests/infrastructure/toolbox/install.test.ts` checks press routing and menu contents. `tests/infrastructure/shared/choiceForm.test.ts` checks icon forwarding. `tests/packs/toolbox.test.ts` checks the item, translations, icons and fleet limits.

### Stock and delivery

- Applies to: The 19 choices in the [item list](../items/ride-toolbox.md).
- Rule: Bootstrap passes vehicle, build and warp IDs to the stock builder. Groups must be nonempty and IDs unique. Vehicle items and Warp Blocks are always available. For everything else, check all inventory slots including the hotbar and the offhand after selection. Give one of each missing selection in menu order for free, keeping the toolbox. Drop overflow at the player. If nothing is missing, show an action bar message. Stop silently if the player leaves.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decision 2 and 3.
- Implementation: `src/infrastructure/bootstrap.ts`, `src/infrastructure/toolbox/stock.ts`, `src/domain/toolbox/stock.ts`, `src/application/toolbox/openToolbox.ts`, `src/infrastructure/toolbox/inventory.ts`, `src/infrastructure/shared/players.ts`.
- Verification: `tests/domain/toolbox/stock.test.ts` checks stock validation and ordered filtering. `tests/application/toolbox/openToolbox.test.ts` checks cancellation, delivery and changes while the form is open. `tests/infrastructure/toolbox/install.test.ts` checks the offhand and overflow. `tests/packs/toolbox.test.ts` checks coverage against the vehicle registry and creative catalog.

## Open issues

- [PC and iPad checks](../manual-test.md#ride-toolbox) remain pending.
