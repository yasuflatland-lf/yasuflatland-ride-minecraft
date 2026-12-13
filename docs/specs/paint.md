# Paint

- Scope: Paint order, dyes, repaint cost and hit routing, variant textures, and plain returned items for the SUV, camper, sports boat, scooter, bulldozer, ground tent, roof tent, and beach parasol.
- Verified at: 5ed1f579
- Source: [0266](../adr/0266-tint-the-scooter-paint-with-the-engine-dye-colour.md)
- Source: [0031](../adr/0031-repaint-with-all-sixteen-dyes.md)
- Source: [0036](../adr/0036-paint-by-hitting-with-a-dye.md)
- Source: [0037](../adr/0037-one-dye-per-repaint-within-a-tick.md)
- Source: [0076](../adr/0076-per-kind-default-paint.md)
- Source: [0190](../adr/0190-ribbed-camper-shell-atlas.md)
- Source: [0135](../adr/0135-repaint-the-tent-with-dyes.md)
- Source: [0236](../adr/0236-a-beach-parasol-in-a-new-resort-gear-group.md)
- Source: [0200](../adr/0200-roof-tent-as-a-host-bound-camp-entity.md)
- Source: [0193](../adr/0193-shared-texture-tooling.md)
- Source: [0264](../adr/0264-sports-boat-plate-model.md)
- Excluded: [0197](../adr/0197-emit-camper-hover-particles-below-the-discs.md): hover particles belong to the flight topic.
- Excluded: [0199](../adr/0199-square-the-camper-front-and-fold-the-grille.md): front geometry belongs to the camper body topic.
- Excluded: [0192](../adr/0192-suv-detailed-body.md): supersedes in part 0031's texture size and paint-dependent regions for SUV body detail, covered by the SUV body topic
- Excluded: [0136](../adr/0136-bulldozer.md): extends 0031 and 0076 for the bulldozer, covered by the bulldozer topic
- Excluded: [0207](../adr/0207-lay-a-rain-ceiling-over-an-occupied-roof-tent.md): temporary occupied roof tent rain ceilings belong to the camping gear topic.

## Rules

### Paint order and variant

- Applies to: Dyeable SUV, sports boat, scooter, bulldozer, tent, roof tent, and beach parasol.
- Rule: `PAINTS` defines the sixteen paints and their saved `minecraft:variant` indices: khaki, green, red, white, light_gray, gray, black, orange, yellow, lime, cyan, light_blue, blue, purple, magenta, pink. Preserve this order, including the early khaki, green, and red indices; append new paints.
- Agreement: Proposed
- Basis: [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Decision, "`PAINTS` in the domain holds this order, and the dye map and the variant numbers used by the tests are derived from it."; [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Decision, "New paints go at the end"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "The `PAINTS` order now also binds the tent"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "New paints still go at the end."
- Implementation: `src/domain/shared/paint.ts` (`PAINTS`); `src/test-pack/scenarios/support/paintContract.ts` (`PAINT_VARIANT`); the five painted entity definitions in `packs/yasu_ride_bp/entities/yasu_ride/`.
- Verification: `tests/domain/shared/paint.test.ts` "preserves the saved variant order"; `tests/packs/paint.test.ts` "khaki, green, and red keep the variants ADR 0017 gave them" and the paintable entity table cover all paint event variants.

### Dye to paint

- Applies to: Dyeable SUV, sports boat, scooter, bulldozer, tent, roof tent, and beach parasol.
- Rule: `PAINT_BY_DYE`, derived through `dyeOf`, accepts only the sixteen vanilla `minecraft:<color>_dye` items. Brown maps to `PAINTS[0]`; every other dye maps to its named paint. Ink sacs, bone meal, cocoa beans, and lapis lazuli do not repaint. `heldDye` reads the selected hotbar slot.
- Agreement: Proposed
- Basis: [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Decision, "Every vanilla dye can repaint a dyeable vehicle. Brown dye restores its starting color; each of the other 15 dyes paints the color of its name."; [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Consequences, "The legacy dye items (ink sac, bone meal, cocoa beans, lapis lazuli) do not repaint."; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "so brown dye restores it, as it restores khaki on the vehicles (0076)."
- Implementation: `src/infrastructure/shared/dyes.ts` (`dyeOf`, `PAINT_BY_DYE`, `heldDye`); `src/infrastructure/shared/heldItem.ts`.
- Verification: `tests/infrastructure/shared/dyes.test.ts` "maps every paint to a distinct dye and back", "reads any dye from the selected slot", and "rejects a held item that is not a dye"; `tests/infrastructure/shared/heldItem.test.ts` "returns undefined for an empty slot or missing inventory"; `tests/packs/paint.test.ts` "each of the 16 vanilla dyes maps to its own paint, and brown dye restores khaki" checks the complete accepted key set. Not verified: individual legacy-item hit gestures in game; manual-test row 15 has no owner result recorded.

### Dye hit routing

- Applies to: SUV, camper, sports boat, scooter, and bulldozer, including a stand-in that receives a vehicle's hits.
- Rule: The `entityHitEntity` after-event resolves the vehicle through `vehicleOfTarget` and the selected-slot dye through `heldDye`. A dye hit executes `PaintVehicle` immediately in the handler and returns without calling `HitVehicle`, including when repainting does nothing. Interacting never repaints, whatever the player holds; boarding remains in the boarding handler.
- Agreement: Accepted
- Basis: [0036](../adr/0036-paint-by-hitting-with-a-dye.md) Decision, "the hit repaints the vehicle by the rules of 0031 and does not count toward breaking it"; [0036](../adr/0036-paint-by-hitting-with-a-dye.md) Decision, "Interacting with a vehicle (the ride button or a long press on touch, right-click on PC) no longer repaints it, whatever the player holds."; [0036](../adr/0036-paint-by-hitting-with-a-dye.md) Decision, "`entityHitEntity` is an after-event, which may change the world, so the repaint runs in the handler without `system.run`"
- Implementation: `src/infrastructure/vehicle/bedrock/handlers/hits.ts`; `src/infrastructure/vehicle/bedrock/handlers/boarding.ts`; `src/infrastructure/vehicle/bedrock/standIns.ts`.
- Verification: `tests/infrastructure/vehicle/bedrock/subscriptions.test.ts` "paints a hit vehicle with a held dye and otherwise damages it, ignoring other hits" and "passes a hit or a dye on the stand-in to its camper, and drops one whose camper is gone". Not verified: that interaction never repaints (no test); manual-test rows 27, 28, and camper C10 (dye ignored) have no owner result recorded.

### Cost and no-op

- Applies to: Dyeable SUV, sports boat, scooter, bulldozer, tent, roof tent, and beach parasol.
- Rule: `Repaint.execute` consumes one selected-slot dye outside Creative when the shown color changes. It consumes none in Creative. Compare both requested and current paint through `effectivePaint`: `PAINTS[0]` means the entity's `defaultPaint`, and every other paint means itself. Equal effective paints change nothing and keep the dye. Dyeable vehicle policies supply `defaultPaint`; the tent uses `TENT_SPEC.defaultPaint`. If the current paint or default paint cannot be read, including a removed entity or an unknown vehicle kind, do nothing and keep the dye, even after a repaint earlier in that tick. The camper uses `fixed("khaki")`: every dye is ignored, in Survival and Creative, without paint changes, dye consumption, sound, or a message. A variant-0 SUV uses `dyeable("khaki")`, so brown dye also does nothing there. No dye is named khaki.
- Agreement: Proposed
- Basis: [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Decision, "Using a dye consumes one, except in creative mode."; [0076](../adr/0076-per-kind-default-paint.md) Decision, "A dye whose effective paint equals the vehicle's current effective paint does nothing and keeps the dye."; [0076](../adr/0076-per-kind-default-paint.md) Decision, "A vehicle whose kind cannot be read, because it is gone or is not a vehicle, is not painted and keeps the dye, even if it was painted earlier in the same tick (0037)"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Consequences, "Repainting a tent costs one dye outside Creative"
- Implementation: `src/application/shared/repaint.ts`; `src/domain/shared/paint.ts` (`effectivePaint`); `src/domain/vehicle/profile.ts` and each `src/domain/vehicle/kinds/<kind>/profile.ts` (`paintPolicy`); `src/application/vehicle/paintVehicle.ts`; `src/infrastructure/vehicle/bedrock/bedrockPaintWorld.ts`; `src/infrastructure/vehicle/bedrock/bedrockInventory.ts`; `src/infrastructure/shared/dyes.ts`; `src/infrastructure/shared/players.ts` (`consumeHeld`, using `dyeOf(paint)`).
- Verification: `tests/application/shared/repaint.test.ts` "repaints a different shown color and consumes dye only outside Creative", "does nothing when either paint or default paint is missing", and "stops painting a removed entity in the same tick or later"; `tests/application/vehicle/paintVehicle.test.ts` "repaints exactly when the shown color changes, per kind (ADR 0076)", "black or brown dye on a new or black sports boat keeps the dye (ADR 0076)", and "does nothing when the vehicle's kind is unknown". Not verified: actual player inventory consumption in game; manual-test rows 15, 27, camper C10, sports boat SB5, and T28-T33 have no owner result recorded.

### Fixed camper paint on load

- Applies to: Camper entities loaded or re-adopted through `entityLoad` or `entitySpawn` with cause `Loaded`.
- Rule: `NormalizePaint.normalizeFixedPaint` resets a fixed-policy vehicle with a stored nonzero paint to `PAINTS[0]`. It returns true only when it requests that change. Variant 0, missing vehicles, and dyeable vehicles are untouched. Normalization consumes no dye and plays no sound. The camper retains `minecraft:variant` for saved entities but removes its paint events and groups. `BedrockPaintWorld.paint` selects `yasu_ride:normalize_paint` for a fixed policy; it adds `yasu_ride:normalized_paint` with variant 0. The base pass always uses `Texture.default` and the single khaki `camper.png`; lit, glow, and mirror passes are unchanged.
- Agreement: Proposed
- Basis: [0076](../adr/0076-per-kind-default-paint.md) Decision; [0190](../adr/0190-ribbed-camper-shell-atlas.md) Decision, the single khaki colour atlas.
- Implementation: `src/application/vehicle/normalizePaint.ts`; `src/infrastructure/vehicle/kinds/camper/handlers/normalizePaint.ts`.
- Verification: `tests/application/vehicle/normalizePaint.test.ts` covers nonzero camper paints, variant 0, dyeable kinds, and missing vehicles. `tests/application/vehicle/paintVehicle.test.ts` covers all sixteen dyes in both game modes. `tests/infrastructure/vehicle/bedrock/subscriptions.test.ts` routes a camper stand-in dye hit through the real `PaintVehicle` and verifies no paint, consumption, sound, or damage. `tests/infrastructure/vehicle/kinds/camper/normalizePaint.test.ts` verifies normalization for valid camper `entityLoad` and `entitySpawn` with cause `Loaded`, and no change for non-campers, invalid entities, or `Spawned`/`Born` causes. Client load recovery remains unverified.

### One dye per repaint within a tick

- Applies to: Shared repaint logic for vehicles, tents, roof tents, and parasols. Gear hits also use the swing gate described below.
- Rule: One `Repaint` instance remembers applied paints by entity in a `TickScopedMap`. A second request with the same effective paint in that tick does nothing and keeps the dye despite delayed engine variants. A different effective paint still repaints and consumes its dye outside Creative; the last applied paint wins. The map clears when a different tick arrives, including a later tick, and the world paint is read again. `PaintVehicleCommand` has no tick: `PaintVehicle` reads `Clock.now()`. The tent, roof tent, and parasol handlers pass the original hit tick to `Repaint.execute`.
- Agreement: Proposed
- Basis: [0037](../adr/0037-one-dye-per-repaint-within-a-tick.md) Decision, "A second hit with the same dye in that tick does nothing and keeps the dye"; [0037](../adr/0037-one-dye-per-repaint-within-a-tick.md) Decision, "A different dye in the same tick still repaints and uses its dye; the last one applied wins"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Context, "same-tick, and Creative rules."
- Implementation: `src/application/shared/repaint.ts` (`painted`); `src/domain/shared/tickScoped.ts`; `src/application/vehicle/paintVehicle.ts`.
- Verification: `tests/application/shared/repaint.test.ts` "uses one dye for two same-tick hits despite engine lag (ADR 0037)", "reads the world's paint again once the painting tick has passed", and "repaints twice for different shown colors in the same tick". Not verified: same-tick player hits during a delayed variant update on the current server.

### Applying and displaying paint

- Applies to: Dyeable SUV, sports boat, scooter, bulldozer, tent, roof tent, and beach parasol.
- Rule: For tents, roof tents, and parasols, each install passes the entity type and its default paint to `BedrockVariantPaintWorld`. The Bedrock paint adapters trigger `yasu_ride:paint_<paint>` using `paintEvent` and `paintEventName`. `Repaint` then consumes the dye and only afterwards calls `world.playPaintSound`, which plays `dye.use` at the entity and logs a warning instead of throwing, so a failing sound cannot block the dye. Each event sets `minecraft:variant` to the paint's `PAINTS` index and removes the other paint groups. Per-paint texture arrays select `Array.paints[query.variant]` in saved variant order. The SUV selects both texture and material by variant. Slot 0 uses baked khaki with plain alpha testing. The fifteen dye groups set `minecraft:color` to tint one shaded atlas with `entity_alphatest_change_color`. Both finishes use uniform MER [0, 0, 16]. The scooter paint controller binds one ivory atlas with uniform MER [0, 0, 90]. Each scooter group sets the matching vanilla dye index in `minecraft:color`. The scooter declares white as `defaultPaint` because the base entity and the variant-0 (khaki) group both set `minecraft:color` to the white dye index (0). The base pass binds `scooter_fixed`. Fixed and paint faces partition the model into disjoint alpha-test passes. A kind using per-paint textures whose variant-0 texture is byte-identical to another paint's texture declares that paint as `defaultPaint`; otherwise it declares `PAINTS[0]`. Paint textures are written by the shared variant writer, which stores each distinct (colour, MER) pair once under the first paint's name: the sports boat's `black` key binds `sportsboat` and the bulldozer's `yellow` key binds `bulldozer`, while the slot order and variant indices stay unchanged. Every SUV paint texture set names the one `suv_mer.png`. The boat paint controller selects the 512 x 256 dye atlas on the paint geometry. The sixteen boat slots bind fifteen colour PNGs, with the default and black slots sharing one. Each boat paint texture set stores the uniform MER value [0, 0, 16]. Fixed art and lit headlamps use their own geometry and textures.
- Agreement: Proposed
- Basis: [0266](../adr/0266-tint-the-scooter-paint-with-the-engine-dye-colour.md) Decision; [0264](../adr/0264-sports-boat-plate-model.md) Decision.
- Basis: [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Decision, "the render controller picks the texture by `query.variant`"; [0076](../adr/0076-per-kind-default-paint.md) Decision, "It checks that a kind whose variant-0 texture is byte-identical to another paint's texture declares that paint as its default, and that a kind with no identical texture shows `PAINTS[0]`"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "`tent.rc.json` picks `Array.paints[query.variant]` from 16 textures in that order."; [0193](../adr/0193-shared-texture-tooling.md) Decision, "A stored colour is identified by the pair of colour and MER bytes, because the client resolves a texture set by the colour path."
- Implementation: `src/infrastructure/vehicle/bedrock/bedrockPaintWorld.ts`; `src/infrastructure/shared/dyes.ts`; `src/domain/shared/paint.ts`; `packs/yasu_ride_bp/entities/yasu_ride/{suv,sportsboat,scooter,bulldozer,tent}.se.json`; corresponding `.rc.json` files in `packs/yasu_ride_rp/render_controllers/yasu_ride/` and `.ce.json` files in `packs/yasu_ride_rp/entity/yasu_ride/`; `tools/texture_variants.py`, called by `tools/suv_plate_export.py`, `tools/sportsboat_export.py` and `tools/gen_bulldozer.py`.
- Verification: `tests/packs/paint.test.ts` checks event variants and component group removal for every paintable entity. `tests/packs/suvPlateTextures.test.ts` checks both SUV arrays and the dye indices. For the tinted scooter, the paint test checks that both the base and variant-0 `minecraft:color` values equal the default paint's dye index. `tests/tools/scooterTint.test.ts` checks every scooter paint group's dye index against the Bedrock dye palette. The pack test also covers "the render controller picks each paint's texture by its variant, and the texture exists" (SUV), and "each painted entity's default paint matches the texture its variant-0 slot shows (ADR 0076)" (every dyeable vehicle and tent). `tests/packs/bulldozer.test.ts` "maps each paint and the cab monitor to its texture" checks texture slots. `tests/packs/camper/glass.test.ts` "uses the single khaki texture" checks the fixed camper separately; `tests/packs/camper/paints.test.ts` checks that paint events and groups are absent and the normalization event sets variant 0. Scenario `paint_events` (`src/test-pack/scenarios/suv.ts`, `paintEvents`) and `tent_paint_events` (`src/test-pack/scenarios/tent.ts`, `tentPaintEvents`) check variants after each event. Both passed on the dev BDS. Not verified: player gestures, visible client rendering, or the sound in game. `tests/packs/references.test.ts` checks that every bound texture exists and that no two bound paths share colour and MER content.

### A painted vehicle returns its plain item

- Applies to: SUV, camper, sports boat, scooter, and bulldozer when broken back into an item.
- Rule: Paint does not create a colored vehicle item. `HitVehicle` asks the world to drop the vehicle item; the adapter creates a fresh stack of `ITEM_TYPE[kind]` without reading or copying paint. Each kind therefore returns its same plain item regardless of paint.
- Agreement: Accepted
- Basis: [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Decision, "The vehicle item has one color. Breaking a painted vehicle drops the same item"; [0031](../adr/0031-repaint-with-all-sixteen-dyes.md) Consequences, "The color is still lost when a vehicle is picked up, as in 0017"
- Implementation: `src/application/vehicle/hitVehicle.ts`; `src/infrastructure/vehicle/bedrock/bedrockFleetWorld.ts` (`dropVehicleItem`); `src/infrastructure/vehicle/bedrock/identifiers.ts` (`ITEM_TYPE`); corresponding item definitions in `packs/yasu_ride_bp/items/yasu_ride/`.
- Verification: Inspected the drop path and per-kind item identifiers. Not verified: no test identified that repaints a vehicle and checks the returned stack for lost paint.

### Tent paint and fly textures

- Applies to: Pitched tent.
- Rule: The tent follows `PAINTS` through its sixteen `yasu_ride:paint_<paint>` groups and events and `tent.rc.json`. Its starting look is `TENT_SPEC.defaultPaint`; brown restores it. The shared dye mapping, cost, no-op, and tick-memory rules apply. Only bones `fly`, `flap_front`, `flap_left`, and `flap_right` use recolored texture slots 0, 1, and 16 (`fly`, `fly_dark`, and `seam`). `FLY_PAINTS` supplies base colors and `FLY_SHADES` supplies their shades; `texture_path` keeps the base texture for khaki and names the other paint textures. The 19-slot atlas uses a grey-mauve taupe khaki fly (154, 132, 120), with `fly_dark` at 136/176 brightness and `seam` at 0.6 brightness. Tarp slots 17 and 18 (`tarp_top`, caramel tan (176, 135, 90), and `tarp_under`, lighter tan (198, 164, 122)) retain their colors in all sixteen paints. All other slots retain their colors, and generator validation rejects any cube outside the fly group that uses any fly slot.
- Agreement: Proposed
- Basis: [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "The tent's variant 0 shows the tan-brown fly (`TENT_SPEC.defaultPaint` is `khaki`),"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "Only the fly group is recolored"; [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, "the bones `fly`, `flap_front`, `flap_left`, and `flap_right`, which alone use texture slots 0 and 1"
- Implementation: `src/domain/camp/spec.ts`; `tools/gen_tent.py` (`FLY_PAINTS`, `FLY_SHADES`, `paint_palette`, `texture_path`, validation); `packs/yasu_ride_bp/entities/yasu_ride/tent.se.json`; `packs/yasu_ride_rp/render_controllers/yasu_ride/tent.rc.json`; tent textures in `packs/yasu_ride_rp/textures/entity/yasu_ride/`.
- Verification: `tests/packs/tent.test.ts` "uses the fly slots 0, 1, and 16 only in the fly group" and "recolors only slots 0, 1, and 16 for each paint after khaki"; `tests/packs/paint.test.ts`, describe "tent paints (ADR 0031, 0135)", includes "the render controller picks 16 textures in PAINTS order by the variant". Not verified: in-game fly-only recoloring, persistence through reload/restart, or lantern appearance after painting; manual-test rows T28-T33 have no owner result recorded.

### Tent dye hit routing and returned item

- Applies to: Tent block hits, Creative block breaks, and tent entity hits.
- Rule: All three paths use `subscribeGearHits` to read the swung dye, deduplicate repaint and take-down requests separately per player per tick, and defer the accepted command with `system.run` using the original tick. Dye hits never count toward taking down the tent and can repaint while someone is inside, without the occupied message. All three paths use the same session-long `Repaint<TentId>`. Taking down a painted tent returns a fresh plain `yasu_ride:tent_item`; its paint is lost.
- Agreement: Proposed
- Basis: [0135](../adr/0135-repaint-the-tent-with-dyes.md) Decision, shared hit routing, occupied tents, and the plain returned item.
- Implementation: `src/infrastructure/camp/bedrock/handlers/tentHits.ts`; `src/domain/shared/tickScoped.ts`; `src/infrastructure/camp/tent/install.ts`; `src/application/camp/takeDownTent.ts`; `src/infrastructure/camp/bedrock/bedrockTentWorld.ts` (`returnTentItem`); `src/infrastructure/camp/identifiers.ts` (`TENT_ITEM`).
- Verification: `tests/infrastructure/camp/handlers.test.ts` "repaints on a dye hit on a tent block, never taking it down (ADR 0036)", "repaints on a dye hit on the tent entity", "repaints on a Creative dye break only inside the deferred callback", "paints the dye swung at a Creative break, not the one held a tick later", and "paints once for a Creative dye break and a block hit in the same tick". `tests/application/shared/repaint.test.ts` "keeps the dye when the shown colors are equal, including variant zero"; `tests/packs/tent.test.ts` "keeps the item single-color: no variant and one item file". Scenario `tent_paint_events` also verified one plain returned tent item on the dev BDS. Not verified: repainting with someone inside has no dedicated test identified; manual-test rows T28-T33, including occupied repaint T30 and plain return T31, have no owner result recorded.

### Roof tent paint event contract and routing

- Applies to: Roof tent entity hits and returned roof tent items.
- Rule: `roof_tent.se.json` exposes the sixteen `yasu_ride:paint_<paint>` events in `PAINTS` order through `minecraft:variant`; `roof_tent.rc.json` selects the corresponding fabric texture. Variant 0 is `ROOF_TENT_SPEC.defaultPaint` (khaki), restored by brown dye. The roof tent entity hit handler routes a held dye to `Repaint.execute` first. It deduplicates paint and fold requests separately per player per tick, then defers the accepted command. Painting never counts as a fold hit. One session-long `Repaint` preserves same-color and same-tick behavior, with no dye consumed in Creative. The Bedrock adapter triggers the shared paint event; `playPaintSound` plays `dye.use`. Folding and host removal return a fresh plain `yasu_ride:roof_tent_item`, losing the paint.
- Agreement: Proposed
- Basis: [0200](../adr/0200-roof-tent-as-a-host-bound-camp-entity.md) Decision, "Roof tent paint follows the shared palette and dye behavior of 0135"
- Implementation: `src/infrastructure/camp/roofTent/install.ts`; `src/infrastructure/shared/dyes.ts`; `src/infrastructure/camp/bedrock/handlers/roofTentHits.ts`; `packs/yasu_ride_bp/entities/yasu_ride/roof_tent.se.json`; `packs/yasu_ride_rp/render_controllers/yasu_ride/roof_tent.rc.json`.
- Verification: `tests/infrastructure/camp/roofTent.test.ts` checks dye-first hit routing; `tests/infrastructure/shared/dyes.test.ts` checks variant and dye mapping; `tests/packs/roofTent.test.ts` checks entity/render contracts. Client recoloring remains unverified.

### Beach parasol paint

- Applies to: Beach parasol entity hits and returned items.
- Rule: The shared hit handler routes dye to canopy paint before deduplicating and deferring the action. A dye hit leaves same-tick recovery available and never counts toward recovery, even when the color is unchanged. The shared dye mapping, Creative exemption, no-op, and tick memory apply. Variant 0 shows white; white dye restores the default. Taking back a painted parasol returns a plain item.
- Agreement: Proposed
- Basis: [0236](../adr/0236-a-beach-parasol-in-a-new-resort-gear-group.md) Decision and beach parasol design Paint.
- Implementation: `src/infrastructure/resort/install.ts`; `src/infrastructure/shared/dyes.ts`; `src/infrastructure/resort/bedrock/handlers/hits.ts`; `src/domain/resort/spec.ts`.
- Verification: `tests/application/shared/repaint.test.ts` and `tests/infrastructure/resort/hits.test.ts` check repaint and hit routing. Scenario `parasol_paint` verified each paint event on the dev BDS.

## Open issues

Where an ADR and the implementation differ, this spec states the implementation and lists the difference here.

- ADR 0135 says only texture slots 0 and 1 are recolored; the implementation also recolors slot 16 (`seam`, the fly base at 0.6 brightness) so the ground tent's panel frames stay darker in every paint (`tools/gen_tent.py`, `FLY_SHADES`); the ADR needs an edit or a superseding ADR.
- ADR 0031, ADR 0037 (Context: "right after `triggerEvent(mycar:paint_<paint>)`"), and fully superseded ADR 0017 name `mycar:paint_<paint>`; the implementation uses `yasu_ride:paint_<paint>` (`src/infrastructure/shared/dyes.ts`, `paintEvent`); the ADRs need an edit or a superseding ADR. ADR 0036 describes the old interaction path in Context but does not itself name the old paint-event namespace.
- ADR 0031 describes baked paint swatches. The plate SUV now keeps only its custom khaki baked and uses dye indices for the other variants.
- ADR 0037 says `PaintVehicle` remembers paints and the tick comes in the command; the implementation stores the memory in shared `Repaint` (`src/application/shared/repaint.ts`), and `PaintVehicleCommand` has no tick because `PaintVehicle` reads `Clock.now()` (`src/application/vehicle/paintVehicle.ts`); the ADR needs an edit or a superseding ADR.
- ADR 0031 says the next vehicle placed from the returned item is khaki again; the implementation uses variant 0's per-kind default, including black for the sports boat and yellow for the bulldozer (`src/domain/vehicle/kinds/sportsboat/profile.ts`, `src/domain/vehicle/kinds/bulldozer/profile.ts`, corresponding `.se.json` and `.rc.json` files); the ADR needs an edit or a superseding ADR consistent with 0076.
- ADR 0031 says the pack JSON is kept in order by hand and `tests/packs/paint.test.ts` checks it against `PAINTS`; the implementation checks events in a shared table that includes every paintable entity and generates part of the pack JSON; the ADR needs an edit or a superseding ADR.
- ADR 0036 says hit/interaction wiring is covered by the manual test only because in-game tests cannot simulate a player; the implementation also has mocked hit-routing tests (`tests/infrastructure/vehicle/bedrock/subscriptions.test.ts`, `tests/infrastructure/camp/handlers.test.ts`), while actual player gestures remain unverified here; the ADR needs an edit or a superseding ADR. Manual-test rows 15, 27, 28, camper C10, sports boat SB5, and T28-T33 have empty result cells, so no owner result is recorded (`docs/manual-test.md`).
- No ADR records the `dye.use` sound played at the entity on each repaint (`src/infrastructure/vehicle/bedrock/bedrockPaintWorld.ts`, `src/infrastructure/shared/dyes.ts`); this behavior needs an ADR.
- ADR 0135 remains Proposed until manual checks T28-T33 pass (#523). Their result cells are empty (`docs/manual-test.md`); every rule citing 0135 remains Proposed. Its routing and vehicle-only paint-hint statements match the implementation; paint hints additionally require a dyeable kind (`src/infrastructure/camp/bedrock/handlers/tentHits.ts`, `src/domain/vehicle/hints.ts`, `src/infrastructure/vehicle/bedrock/bedrockHintWorld.ts`).
