# 0121. Doored storage in the camper

- Status: Accepted
- Extended by: [0123](0123-a-fridge-in-place-of-the-camper-shelf.md): the fridge is the second unit of doored storage
- Extended by: [0132](0132-open-and-close-each-tent-flap-alone.md): restoring a door from its float property
- Date: 2026-10-22
- Extends: [0114](0114-open-the-camper-wall-cabinet.md): the wall cabinet becomes the first unit of doored storage
- Related: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): per-unit parameters
- Related: [0055](0055-kind-neutral-vehicle-core.md): kind code
- Related: [0105](0105-toggle-a-camper-door-once-per-swing.md): one toggle per swing
- Related: [0108](0108-two-items-on-each-shelf-board-and-the-table.md): a pair block per furniture cell

## Context

The owner wants a fridge in the camper (#455). Like the wall cabinet (0114), it has doors that open on a press, and compartments that show, take and give their items only while their door is open. The first attempt added the fridge straight onto the cabinet code. That code had the wall cabinet built into it:

- `furniture.ts` listed the two cabinet doors in `CABINET_DOORS`, and the four cabinet slots as a hand-written furniture row
- `room.ts` checked for the cabinet by name: `pair === "cabinet"`, the block name `cabinet_decor_pair`, `cabinetCells`, and the cabinet door's plate in the ceiling layer
- `drive.ts` kept a map of cabinet door states and its own swing, toggle, restore and departure code for them
- The press went through `pressCabinet` in the core, the application, and the infrastructure

With this structure, every new unit adds a branch on the unit inside shared code, which 0050 forbids. The fridge attempt shows what a second unit needs:

- two doors hinged at the front, with compartments in the shelf cells (-1, 1) at layers 1 and 2, and plates in the aisle at (0, 1) in the same layers
- a compartment block that carries its height, and a plate block with its own type
- plates in the inside layers, which are not cargo, and which take the light cell of the front ceiling light

Issue #461 splits the work in two. This ADR covers the first step: rebuild "storage with doors" as a shared mechanism, with no change in behavior. The fridge comes later, on top of it.

## Decision

### A definition per unit

- A unit of storage with doors is a `DooredStorage` defined in `src/domain/vehicle/kinds/camper/dooredStorage.ts`, with unit data in `furniture.ts`. It has:
  - `pairKind`: the `DecorPairEnd.kind` of its slots. Its compartments lay `<pairKind>_decor_pair`
  - its doors. Each door has an `id`, its `compartment` cell, an `opening: StorageOpening`, and the compartment's `slots` (end 0, then end 1 for the existing pair compartments). An opening is either `hinged`, with a `hinge` (1 at the compartment's front end, -1 at the rear end) and the `plate` cell in the aisle where the swinging door stands, or `sliding`, a drawer with no hinge or plate
  - `compartmentBlock`, which builds the compartment block from a look: face, open, height of the first slot, and the two items
  - `plateBlock`, which builds the open door's plate from a look: its face, and `lit` when the plate stands in a ceiling light's cell while the lights are on, so the plate gives that light (0115)
- The blocks the units lay are the unions `StorageCompartmentBlock` and `StoragePlateBlock` in `furniture.ts`, next to the definitions. A new unit adds its block types there and to `CamperRoomBlock` in `roomBlocks.ts`
- The wall cabinet, `WALL_CABINET`, and the fridge, `FRIDGE` (0123), are the shipped definitions, both with hinged openings. `KITCHEN_DRAWERS` is the shipped sliding definition with one item per drawer and a combined drawer/counter block. For the wall cabinet, its doors, cells, plates, hinges, slots, and blocks are the ones 0114 sets. Its plates are in the ceiling layer, so they are never lit. `CAMPER_STORAGE` lists the units in order, and `STORAGE_DOORS` lists their doors in the same order. The hinged units' furniture rows come last in `CAMPER_FURNITURE`, in `CAMPER_STORAGE` order. The drawers merge their slots into the counter row because their block also renders counter decor. Saved decor that loses its slot fills accepting slots in furniture order, with the drawer clearance allowlist still enforced (0103, 0114)
- `StorageDoorId` is the union of the door ids. Each shipped id needs an entity property in `STORAGE_DOOR_PROPERTY` (`entity.ts`). Both drawer ids map to their matching restored entity properties. The entity contract stays in `entity.ts` (0067)
- Every hinged or sliding opening shares opening progress from 0 to `DOOR_STEPS` in `CAMPER_SPEC.doorSwingTicks` (10 ticks), as in 0105. A unit gets its own timing only when it needs a different value (0050)

### Shared code

- `dooredStorage.ts` holds the code and no unit data:
  - `StorageDoors` keeps each opening's target, opening progress, tap window and synced value. It also restores opening progress from the saved property, rounded and clamped, only for a docked camper. Its `shown()` query includes every opening above step zero; hinged block contents use it, while entity drawer contents are independent of it. It advances opening progress and sends commands in door order, shuts every opening on departure, and runs a press. A press does nothing within the 10-tick window of that opening's last action. Otherwise, on an open compartment it takes an item out, and if no item comes out it toggles the door
  - pure queries: the door of a compartment cell (optionally selected by normalized pressed height), the open door whose plate is in a cell, and whether a slot can be used given the open doors
- The definitions are constant data, so a test checks them instead of the running code: door ids are unique, the shipped hinged compartments and plates have distinct cells, none is on a furniture block, no plate covers a slot outside storage, every plate is in the ceiling layer or an inside layer, and each compartment holds ends 0 and 1 of its unit's pair kind, behind its door
- Opening progress, the tap window and the restore rule are the shared `Swing` (`src/domain/shared/swing.ts`); `doorSwing.ts` keeps `DOOR_STEPS` and `restoreDoorSwing`, the camper's parked gate, shared by hinged and sliding openings and by the entry and shower doors
- `room.ts` handles everything that depends on the pose:
  - `compartmentCells` (formerly `cabinetCells`)
  - the ceiling cell: no ceiling over a compartment, and an open door's plate under the ceiling
  - Sliding openings have no plate: `openPlateAt`, `storagePlateCells`, `storagePlateChecks` and plate press routing skip them. A sliding compartment still receives presses, and `cargoCells` excludes only actual plate cells
  - `storagePlateCells`: an open hinged door's plate in the inside layers (layers 1 and 2), which the ceiling does not lay. The drive lays it after the compartments
  - `storagePlateChecks`: the plate cells in the inside layers. `parkCheckCells` checks them, `cargoCells` leaves them out, and departure accepts air or a block the dock records as laid by this camper at that cell (0096). Departure shuts the door and removes its plate
  - `storagePressTarget`, which maps a pressed world cell to a door. It matches a plate cell whether or not the door is open. A press reaches it only from a block with the storage component. A shut door's plate cell holds the ceiling, air, or a player's block, except on the tick before the next lay takes its plate away, which falls within the door's swing window (0105)
  - `furnitureCells` leaves compartment cells to their storage unit
  - `decorCells`, which leaves storage pair kinds to `compartmentCells`
- `ceilingLightCells` leaves out a light cell where an open door's plate stands, and that plate gives the light instead
- For the cabinet, all of this lays, checks, and reads nothing new: its plates are in the ceiling layer, which is neither an inside layer, cargo, nor a light cell. Tests check that the park check, the cargo, the lights, and the inside plates come out the same as with no storage at all
- Across the layers, the press is now a storage press: `StoragePress`, `Drive.pressStorage`, `Vehicle.pressStorage`, the `PressStorage` use case, and `registerStorage`. In `faceHeight.ts`, each storage pair kind gives the box of its compartment from a table

### What does not change

- The ids that the packs and saved worlds use stay the same:
  - the dock block types `cabinet` and `cabinetDoor`, which are saved with the laid cells
  - the blocks `yasu_ride:cabinet_decor_pair` and `yasu_ride:camper_cabinet_door`, and the component `yasu_ride:camper_cabinet`, which every unit shares
  - the properties `yasu_ride:cabinet_sink_door` and `yasu_ride:cabinet_stove_door`, and the slot ids `cabinet_*`
- No pack file changes, so the Resource Pack version stays the same (0015)

### The fridge

- The fridge model uses photo-based rounded cream doors, recessed bevelled panels and horizontal chrome levers toward the entry door (0123). Its hinges stay on the cab side, left from the aisle; the model refinement preserves the shared door swing, compartment cells, plates and decor slots

- The fridge (0123) is the second definition, listed after the wall cabinet in `CAMPER_STORAGE`. It brings its own:
  - door ids in `StorageDoorId`, and their entity properties in `STORAGE_DOOR_PROPERTY`
  - compartment and plate block types, added to `CamperRoomBlock`, to the two storage block unions, and to the infrastructure's block mapping, plus a row in `faceHeight.ts`
  - pair kind in `StoragePairKind`, model, and pack files
  - `RENAMED_SLOTS` entries for the shelf slots it replaces
- Its plates in the aisle at layers 1 and 2 are laid, lit, checked on parking, and read on departure by the shared code above, with no change to it

### Kitchen drawers

- `KITCHEN_DRAWERS` holds two sliding openings without plates. Each has one usable slot, `drawer_top_0` or `drawer_bottom_0`, saved in `yasu_ride:decor` without renaming. The drawers have no ends in the pack block. Their slots and pair-end routing exist only in the domain and saved decor slots. The shared `StorageDoors` toggle, opening-window debounce, undocked restore and departure closing apply without a drawer branch; closing keeps contents.
- `DRAWER_GEAR_IDS` in the camper spec is a `ReadonlySet<CampingGearId>` that lists the allowed gear. It contains the subset of standing catalogue gear whose height is at most `DRAWER_INNER_HEIGHT_PX` (4.5). A test derives the expected set from `tools/camping_gear.json`. Drawer slots reuse `DecorSlot.items`, a list of catalog gear ids; rejected and occupied placements use the existing no-slot refusal. A press selects that drawer alone, so refusal cannot send an item into the other drawer or onto the counter.
- Both drawers share `DRAWER_COMPARTMENT`, the counter cell. `drawerAtHeight` remains the legacy no-eye selector, while delivered Up/Down block presses resolve an eye-to-face ray through `drawerHit` and use its explicit drawer id. Room +left follows model +x into the aisle: front bounds are +7..+7.35 px closed and +13.6..+13.95 open, and open content center is +2 + `DRAWER_SLIDE_PX`. Besides fronts, gear and the counter top, each open drawer targets its whole extended body outside the counter (left +8 to +13.95, across the front height and ahead bounds). A front toggles without returning contents; the body returns gear when occupied and closes when empty. Counter surface behavior stays unchanged. `drawerPressCell` permits only the counter, its adjacent aisle cell and that cell's floor to forward block presses. `PressRoom.prepare` queries the camper room synchronously to confirm a drawer hit before infrastructure cancels an empty-hand or allowlisted-gear floor press; mutations stay in `system.run`. Open virtual front targets extend from cell-base y 0 to their original top, leaving closed targets unchanged. Equal-distance overlapping extensions below the top front select bottom. On a ray miss, floor presses may toggle an open drawer inside its horizontal footprint: left +8 through +13.95 px and ahead -7.3 through +6.4 px, expanded by the named 1.5 px margin on all sides. Bottom wins when both are open; a positive ray result retains precedence. This fallback returns the drawer slot point for deferred routing without taking contents or replaying the missed ray; empty-hand and allowlisted-gear fallback presses toggle without placing gear. Counter-cell presses, itemUse and drawerBlockHit keep their existing routing; the front extension applies to ray targets. This addresses the recorded iPad eye height of 8.3 px above the cell base: shallow-angle finger taps land just under the front, whose original bottom leaves a 1.25 px gap. The ray can cross the slid front at only 0.9-1.5 px high. With pose {x:-0.5,y:-60,z:5.5,yaw:0}, counter (-2,-59,4) has its aisle face at world x=-1. Recorded touch floor reports (0.893,0,0.433) and (0.811,0,0.437) in cell (-1,-60,4), from eye (-0.15,-58.48,4.5), correct to world x=-0.893 and -0.811 (left +9.712 and +11.024 px). Both close an open bottom drawer; bottom wins with both open. With only top open they close top through its footprint, and with none open neither selects a drawer. No raw floor-height fallback is allowed. `PressStorage` carries the eye, optional `takeContents` and `openOnly`; held gear opens closed fronts, then places only in the selected drawer. Ordinary removal refuses drawer hits, including debounce echoes.
- On iPad touch with Minecraft 1.26.63, extended-drawer long-presses hit the adjacent aisle floor; mug_pair taps can deliver only stable `afterEvents.itemUse`. That route finds the parked room from the player's feet cell or floor and uses head plus view direction through the same ray targets. It opens a closed front or places in an open free slot with an exact slot assertion. A handled block event suppresses the same player's itemUse in this tick and the next. ItemUse has no tap point, and touch view and tap directions can differ: only on a missed ray, with feet in the counter's adjacent aisle cell and exactly one open drawer with a free accepting slot, placement may use that drawer. Other cells, misses and occupied drawers cannot redirect placement. The caller sets `drawersSideFace` only for a side face of the drawers block itself, never for a floor press rerouted to the compartment cell. The domain also requires the press cell to equal `DRAWER_COMPARTMENT` before applying height routing. Such a drawers-block press picks its drawer from the true face height alone (split at `DRAWER_SPLIT_HEIGHT`), whichever drawers are open, because ray results depend on the unreliable face depth. On iPad touch, Minecraft 1.26.63, side-face y is inverted: measured reports are 4.679 px for top and 10.467 px for bottom, with 6.73 px reported for a 9.07 px true aim. The shared camper `pressedPoint` in `faceHeight.ts` mirrors x for touch and preserves z for every mode (0111). For every input mode it inverts side-face y once and uses room-box bounds on the Up and Down faces of the drawers and floor. The corrected point supplies both the floor ray and the placement fallback. Ray targets serve Up/Down faces, floor presses and itemUse. A tap near the seam resolves by its corrected true height ([spec](../specs/camper-interior.md#sliding-kitchen-drawers)).
- One cell holds one block. The domain `drawers` block carries only face, height and optional counter decor; drawer items stay in saved decor slots and are selected through `drawerItemCommands`. The shipped `yasu_ride:drawers_decor_pair` block renders only counter decor, with `face` x `counter_page` x `counter_item` = 4 x 2 x 10 = 80 permutations. It has no drawer states or item bones. The former 11,520 permutations crashed an iPad running Minecraft 1.26.63; `fridge_decor_pair` at 6,400 is the largest measured working block. The pack-wide `blockStateBudget.test.ts` caps state products at 6,400 alongside the existing bit-budget test ([spec](../specs/camper-interior.md#sliding-kitchen-drawers)).
- Contents render on the camper through client-synced integer properties `drawer_top_item` and `drawer_bottom_item`: 0 empty, 1 through `DRAWER_GEAR_IDS.size` in allowlist order (currently 10). The drive derives these codes from saved decor and emits engine commands on change, initial load and resync, even while undocked. Departure and re-docking preserve the item codes. The camper has 17 properties within the engine limit of 32. `camper.geo.json` adds 2,002 gear cubes in a second geometry with the existing gear atlas's 512 x 512 dimensions and unchanged UVs. Its matching `root`, `body`, `drawer_top` and `drawer_bottom` skeleton receives the same animations as the main geometry. Item bones `drawer_top_item_<gear>` / `drawer_bottom_item_<gear>` are children of the corresponding drawer; the dedicated render controller selects them by property code. Contents sit on the closed box floors, slide throughout opening and closing, and are visible as the physical opening exposes them. There is no 10-tick visibility gate. The main geometry keeps its own atlas. Old saves load closed and empty; docked reloads restore opening progress and decor, while departure and undocked reloads close both drawers and preserve decor. Refuse a placement before consuming its item if the resulting saved decor JSON exceeds the dynamic property string limit. The initial #1681 iPad probe measured closed-front block events on the counter; subsequent 1.26.63 device evidence requires the adjacent-floor and itemUse routes described above. PC remains unmeasured by owner decision. The probe chose this shared cell over a two-cell fallback (one cell per drawer), which would replace only this layout and resolver, preserving both saved slot ids.

The controlled iPad touch 1.26.63 experiment used yellow wool at (-6,-60,0), player (-5.5,-60,-1.6), facing +z (left = +x). Up-face (x,z) reports were t1 (0.083,0.207), t2 (0.974,0.921), t3 (0.089,0.447), t4 (0.954,0.392), t5 (0.540,0.021). t1/t3 were left intents and t2/t4 right intents; the near edge t5 confirms preserved z. East-face x=0 corresponds to true x=1, and Up-face y=0 to true y=1. PC uses the shared height rule pending measurement (#1704, manual test C111). Older raw floor reports (0.146,0,0.125) and (0.138,0,0.120) miss after x correction in their documented pose; the earlier interpretation as lower-drawer rays is not reproduced.

## Consequences

- `tests/infrastructure/vehicle/kinds/camper/faceHeight.test.ts` verifies touch x mirroring, shared height correction, side-face involution and the controlled wool reports. `tests/application/vehicle/room/pressRoom.test.ts` checks the five normalized side heights, recorded floor hits and misses, and itemUse routing against the camper room. The engine subscription tests cover touch and keyboard/mouse translation and duplicate event suppression. Device verification of the correction and PC mouse measurement remain outstanding.
- A new unit is a definition plus what only it can supply: its door ids and entity properties, its block types in the camper kind and its infrastructure, its pair kind, and its pack files. The swing, the toggle, the routing, the plates in any layer, the lit plate, the park check, the departure, and the restore come from the shared code
- A seeded trace of the room cells, slot choices, and drive steps came out byte-identical before and after the change. A reference-model test checks the cabinet doors over any press sequence, and property tests check the shared code with a test-only second unit shaped like the fridge
- The structure costs more code than the cabinet alone needed. If the camper never gets a second unit, this ADR can be revisited, but #455 is already planned
