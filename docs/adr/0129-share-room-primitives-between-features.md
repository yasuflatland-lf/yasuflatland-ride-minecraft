# 0129. Share room primitives between features

- Status: Accepted
- Extended by: [0131](0131-pitch-a-tent-in-the-camp.md): camp space checked by the vehicles
- Extended by: [0134](0134-switch-the-tent-lantern-with-the-headlight-switch.md): the shared switch router
- Extended by: [0200](0200-roof-tent-as-a-host-bound-camp-entity.md): host-state port next to SpaceCheck
- Date: 2026-10-23
- Extends: [0024](0024-item-use-on-mobile-and-longer-headlights.md): the switch cooldown is shared
- Extends: [0046](0046-organize-each-layer-by-feature.md)
- Extends: [0090](0090-group-the-vehicle-core-by-subcontext.md): syncedValue.ts left the vehicle core for shared
- Extends: [0092](0092-a-bed-in-the-parked-camper.md): the bed rule is shared
- Extends: [0105](0105-toggle-a-camper-door-once-per-swing.md): TapToggle takes its window from the caller
- Extends: [0122](0122-a-low-chair-to-sit-on-outside-the-vehicles.md): camp space checked by the vehicles

## Context

The tent needs the room-block layer, the bed, the paint palette, the switch router and the tap toggle that the camper already has. Every folder under a layer other than `shared` counts as a feature (`tests/architecture.test.ts`), so there is no neutral room feature. Copying about 500 lines of workarounds, including the lost-cell recheck (0096), lights counted as air (0115) and the Creative break guard, would let the two copies drift apart. The tent cannot be a vehicle kind because it must stay out of the fleet and the ram query (0122).

Two risks need explicit boundaries. A light block counts as air for vehicle placement and room laying, so vehicles could overwrite a tent's spawn guards. A single shared owner registry would make tent cells vehicle space, which would block chairs on the tent floor.

## Decision

- `shared/` holds kind-neutral primitives and parameterized engines only. These are `domain/shared/cells.ts`, `laidCells.ts` (`relayCells`), `sleep.ts`, `paint.ts`, `debounce.ts` and `tapToggle.ts`/`swing.ts`/`syncedValue.ts`; `application/shared/sleepInBed.ts`, `repaint.ts` and `ports/`; and `infrastructure/shared/identifiers.ts` (`AIR_BLOCK`, `messageKey`, `HEADLIGHT_SWITCH_TYPE`), `lightBlocks.ts`, `laidCells.ts` (`CellLayer`), `laidBlockGuard.ts`, `bedrockBedWorld.ts`, `dyes.ts` (later also `paintEvent`) and `switchRouter.ts`. Block descriptors, feature-specific block IDs, saved property keys, and policies (camper doors swinging together, headlight driver rules, `PaintVehicle`) stay in their feature. A block ID that several features lay may live in shared code. For example, `infrastructure/shared/identifiers.ts` provides `OPEN_RAIN_BLOCK` for reuse. The vehicle dock defines `DockBlockBase`, the generic `Dock<B>` and `DockCell<B>`, and the shared `deck` and `light` descriptors. The camper kind defines `CamperRoomBlock` and its decor vocabulary. The dock's `sameBlock` compares descriptors shallowly by their own keys and values. Camp keeps its own `TentBlock` union.
- For hosted items, the owning feature assigns branded kind IDs and supplies its fixed-spot host types and legacy spot mapping to the shared marker decoder. Other features can look up registered kinds by name (see [0237](0237-register-tabletop-hosts-across-features.md)).
- Each feature keeps its own owner registry, a `CellLayer` instance per feature: `DockBlocks` for vehicles, and `tentBlocks.ts` for camp from 9/13 of the tent stack.
- Features see each other's space only as a `SpaceCheck` passed through `bootstrap.ts`, in both directions. Bootstrap installs vehicles first with a check that reads a late-bound camp reference, then assigns that reference to the result of installing camp. Vehicle placement, room laying and headlights refuse camp space. Room laying keeps cells the vehicle already owns if a later camp answer claims them. Camp placement (the chair now, the tent later) refuses vehicle space. The low chair claims no space.
- `PAINTS` order is the saved `minecraft:variant` of every painted entity, the tent included, so its order never changes.

## Consequences

Camp space is asked once per clearance cell when placing a vehicle, and once per wanted room or headlight cell on every lay, which runs each tick. Room laying reads the cells the vehicle holds, from memory or from the saved property after a /reload, only when camp claims a wanted cell, so a held cell stays laid across a /reload too. Before `installCamp` returns, the check answers false, which is safe because no event or tick runs until bootstrap returns. Camp claims no space until the tent is implemented, so existing vehicle and chair behavior stays the same.

A third feature adds one more edge in bootstrap. Revisit if a feature needs another feature's live objects rather than a yes/no space check.
