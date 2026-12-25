# Ride Toolbox

- Scope: Granting, removing and opening the toolbox, choosing stock, receiving items and putting items away.
- Verified at: 9d47474fc
- Source: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md)
- Source: [0272](../adr/0272-place-loaded-structures-centered-in-front-of-the-player.md)

## Rules

### Automatic toolbox grants

- Applies to: All players on join, respawn and game mode change, and nearby players after a toolbox pickup when the engine provides `entityItemPickup`.
- Rule: On both `playerSpawn` and `playerGameModeChange`, defer the check with `system.run`. Skip players who have left. Give one single-stack toolbox only to players currently in Survival or Adventure who carry none in the hotbar, inventory or offhand and have no toolbox item lying within `TOOLBOX_SPEC.atFeetRadius` (2 blocks) of them. Ignore chests. Drop overflow at the player's feet. That dropped toolbox stops further grants while it remains within two blocks. Any toolbox item within the radius counts, whoever it was dropped for, so two players with full inventories who stand together share one dropped toolbox. A Creative player loses every toolbox in the hotbar, inventory and offhand on the same check. Read and clear those slots silently in the same tick. Leave Spectator inventories, other items, chests, drops and the cursor alone. Each trigger checks again without a receipt flag, including after a failed give. Between triggers nothing is granted. Despawning does not trigger a check. If the dropped toolbox despawns or another player takes it, the player can get a new one only when a trigger runs again, such as the next join, respawn or game mode change, and only if they still qualify (accepted, owner decision 2026-12-25). The Creative inventory does not list the toolbox; `/give @s yasu_ride:toolbox` still works. A toolbox obtained in Creative stays until that player's next spawn or game mode change. When the engine provides `entityItemPickup`, defer the check with `system.run` after a player picks up a toolbox from the ground. Give one to each other Survival or Adventure player within `TOOLBOX_SPEC.recheckRadius` (4 blocks) of them who carries none and has none within `atFeetRadius`. This check never removes a toolbox. Each new overflow drop counts for subsequent checks, so three nearby players with full inventories need two pickups to receive three toolboxes. No mode receives a vehicle automatically.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decisions 5 and 6.
- Implementation: `src/domain/toolbox/sync.ts`, `src/domain/toolbox/carried.ts`, `src/domain/toolbox/spec.ts`, `src/application/toolbox/syncToolbox.ts`, `src/application/toolbox/recheckToolboxNearby.ts`, `src/application/toolbox/ports.ts` (`ToolboxDrops`), `src/infrastructure/toolbox/handlers/sync.ts`, `src/infrastructure/toolbox/handlers/pickup.ts`, `src/infrastructure/toolbox/inventory.ts`, `src/infrastructure/toolbox/drops.ts`, `src/infrastructure/toolbox/players.ts`, `src/infrastructure/toolbox/install.ts`, `packs/yasu_ride_bp/items/yasu_ride/toolbox.item.json`.
- Verification: `tests/domain/toolbox/sync.test.ts` checks all modes and both carried and nearby toolbox flags. `tests/domain/toolbox/carried.test.ts` checks the slots that hold an ID and the set of carried IDs. `tests/application/toolbox/syncToolbox.test.ts` checks event sequences with overflow, walking away and pickup, retries and give-only checks. `tests/application/toolbox/recheckToolboxNearby.test.ts` checks nearby grants and shared overflow after pickup. `tests/infrastructure/toolbox/players.test.ts` checks the dimension query, picker exclusion and unavailable areas. `tests/infrastructure/toolbox/drops.test.ts` checks the item query, ID matching and missing or unreadable player areas. `tests/infrastructure/toolbox/install.test.ts` checks deferred grants, Creative removal, Spectator retention and suppression of repeated overflow, filtered player pickups and installation without the pickup event. `tests/infrastructure/vehicle/install.test.ts` checks legacy flags. `tests/packs/itemContract.test.ts` checks the item definition, icon, recipe kind, localized names and preview. `tests/packs/toolbox.test.ts` checks absence from creative catalog groups. With a connected player, `toolbox_creative_switch` checks Creative removal and the single Survival grant, and `toolbox_spectator_keeps` checks every carried slot on entering Spectator with two toolboxes and with none. Returning to Survival must keep the count at two in the first case and grant one in the second.

### Opening and menus

- Applies to: Players holding `yasu_ride:toolbox` in any game mode.
- Rule: Item use in air or interaction with a block opens the menu. Interacting with an entity opens it only while mounted. For iPad gestures, see the [item guide](../items/ride-toolbox.md). A per-player guard suppresses repeats within five ticks and during the flow. Leaving clears the press history. The first form lists Vehicles, Building Tools, Warp, Vehicle Equipment and Put away in order. Choosing a group opens a second form with translated item names and icons, with Take all first only for Building Tools. Vehicles warns that each player can have one Bulldozer, one Camper and one Sports Boat and that replacement removes the old vehicle and any Camper decorations. Cancelling either form ends the flow.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decisions 1, 3 and 4.
- Implementation: `src/infrastructure/toolbox/install.ts`, `src/infrastructure/toolbox/menus.ts`, `src/infrastructure/toolbox/itemEntry.ts`, `src/infrastructure/shared/choiceForm.ts`, `src/domain/toolbox/spec.ts`, `src/application/toolbox/ports.ts`.
- Verification: `tests/infrastructure/toolbox/install.test.ts` checks press routing, menu buttons and group titles. `tests/infrastructure/shared/choiceForm.test.ts` checks icon forwarding. `tests/packs/toolbox.test.ts` checks the translations and fleet limits. `tests/packs/itemContract.test.ts` checks the item definition, icon, recipe kind, localized names and preview.

### Stock and delivery

- Applies to: The 20 choices in the [item list](../items/ride-toolbox.md).
- Rule: Bootstrap passes vehicle, build and warp IDs to the domain stock rule `stockOf`, which marks vehicle items and Warp Blocks as handed out every time and every other item as handed out once. Groups must be nonempty and IDs unique. Building Tools lists Selection Wand, Paste Rotate, Paste Place, Structure Placer, Build Undo and Spawn Glass in that order. Vehicle items and Warp Blocks are always available. For everything else, check all inventory slots including the hotbar and the offhand after selection. Give one of each missing selection in menu order for free, keeping the toolbox. Drop overflow at the player. If nothing is missing, show an action bar message. Stop silently if the player leaves.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decisions 2 and 3.
- Basis: [0272](../adr/0272-place-loaded-structures-centered-in-front-of-the-player.md) Decision 12.
- Implementation: `src/infrastructure/bootstrap.ts`, `src/domain/toolbox/stock.ts`, `src/domain/toolbox/carried.ts`, `src/application/toolbox/openToolbox.ts`, `src/application/toolbox/ports.ts`, `src/infrastructure/toolbox/inventory.ts`, `src/infrastructure/shared/players.ts`.
- Verification: `tests/domain/toolbox/stock.test.ts` checks stock validation and ordered filtering. `tests/application/toolbox/openToolbox.test.ts` checks cancellation, delivery and changes while the form is open. `tests/infrastructure/toolbox/install.test.ts` checks carried items in the hotbar, inventory and offhand, Take all order and overflow. `tests/packs/toolbox.test.ts` checks coverage against the vehicle registry and creative catalog and menu order. `tests/infrastructure/bootstrap.test.ts` checks the building stock order passed to the installed toolbox.

### Put away

- Applies to: The first menu's Put away button.
- Rule: After the choice, read, plan and clear in the same tick. Clear whole stacks of all stock items from the hotbar, inventory and offhand, regardless of how they were obtained. Keep the toolbox in the selected slot if present, or the first toolbox found in inventory order followed by the offhand. Clear any extra toolboxes. Show the total number of stock items removed in the action bar, excluding extra toolboxes. If the count is zero, show the nothing-to-put-away message. Stop silently if the player leaves. The action runs without a confirmation form and leaves camping gear, resort furniture, vanilla items, chests and placed vehicles alone.
- Agreement: Proposed
- Basis: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md) Decision 4.
- Implementation: `src/domain/toolbox/putAway.ts`, `src/domain/toolbox/carried.ts`, `src/application/toolbox/putToolsAway.ts`, `src/application/toolbox/openToolbox.ts`, `src/application/toolbox/ports.ts`, `src/infrastructure/toolbox/inventory.ts`, `src/infrastructure/toolbox/install.ts`.
- Verification: `tests/domain/toolbox/putAway.test.ts` checks which stacks survive and the total removed. `tests/application/toolbox/openToolbox.test.ts` checks menu routing, whole stacks, zero-count feedback and player departure. `tests/infrastructure/toolbox/install.test.ts` checks the summed stack amounts, the nothing-to-put-away message, offhand removal and held-toolbox retention.

## Open issues

- The Behavior Pack manifest requests `@minecraft/server` 2.2.0, which does not declare `entityItemPickup`. The signal first appears in the 2.6.0 declarations. The pickup re-check in [Automatic toolbox grants](#automatic-toolbox-grants) is therefore expected to stay inactive. The runtime has not been checked on the dev BDS. Raising the module version is an owner decision.
- [PC and iPad checks](../manual-test.md#ride-toolbox) remain pending.
