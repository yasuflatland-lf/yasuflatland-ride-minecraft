# SUV body and seats

- Scope: The SUV's model contract, size, collision box, body proportions, and seat positions.
- Verified at: fd83ec4e
- Source: [0009](../adr/0009-vehicle-model-conventions.md)
- Source: [0029](../adr/0029-raise-the-seats.md)
- Source: [0117](../adr/0117-move-the-suv-front-seats-back.md)
- Source: [0170](../adr/0170-measure-suv-side-view-proportions.md)
- Source: [0252](../adr/0252-budget-client-entity-texture-memory.md)
- Source: [0192](../adr/0192-suv-detailed-body.md)
- Source: [0194](../adr/0194-enlarge-the-suv-for-seated-head-clearance.md)
- Source: [0196](../adr/0196-raise-the-suv-seats-for-first-person-visibility.md)
- Source: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md)
- Source: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md)
- Source: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md)
- Source: [0219](../adr/0219-remove-the-suv-headlight-bezel-plate.md)
- Source: [0225](../adr/0225-match-the-suv-rear-corner-to-the-rubicon.md)
- Excluded: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md): rotation assemblies, covered by the model-conventions topic
- Excluded: [0176](../adr/0176-move-the-sports-boat-front-seats-back.md): sports boat seat positions, not the SUV

## Rules

### Model orientation and bone contract

- Applies to: SUV model (`geometry.yasu_ride.suv`), all modes.
- Rule: The front of the SUV is the model's -z side. The model has the bones `root`, `body`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `door_fl`, `door_fr`, `door_rl`, `door_rr`, and `seat_0` to `seat_3`. Each wheel bone pivots at the center of its axle and each door bone at its hinge (front edge). The locator `exhaust` marks the exhaust position on `body`.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "The front of the entity is the model's -z side"; [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Standardize the bone names as follows: `root`, `body`, `wheel_fl` / `wheel_fr` / `wheel_rl` / `wheel_rr`, `door_fl` / `door_fr` / `door_rl` / `door_rr`, `seat_0`–`seat_3`"; [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Put each wheel bone's pivot at the center of its axle and each door bone's pivot at its hinge (front edge)"; [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Mark the exhaust position with the locator `exhaust`"
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`; `tools/gen_suv.py`
- Verification: `tests/packs/model.test.ts` "has all the conventional bones", "faces -z: front wheels, front doors and front seats sit at lower z than the rear ones", "has the exhaust locator on body". Not verified: wheel and door pivot positions against the stated pivots (no test reads them), the model in game on any device.

### Seat and door side

- Applies to: SUV model (`geometry.yasu_ride.suv`), all modes.
- Rule: Each `seat_i` and `door_i` bone sits on the same side (sign of x) as the rider `i` in `SUV_PROFILE.seats.positions`. This comes from the implementation's model test, not from an ADR quote.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Standardize the bone names as follows: `root`, `body`, `wheel_fl` / `wheel_fr` / `wheel_rl` / `wheel_rr`, `door_fl` / `door_fr` / `door_rl` / `door_rr`, `seat_0`–`seat_3`" (names only; the same-side pairing is not stated in 0009)
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`; `tests/packs/model.test.ts`
- Verification: `tests/packs/model.test.ts` "puts each seat, its door and the same-side wheels on the side SUV_PROFILE.seats.positions names". Not verified: the model in game on any device.

### Lamp bones

- Applies to: SUV heads, markers, fog lamps and rear lights.
- Rule: `headlights` and `tail_lights` are children of `body`. Snapshot headlight plates and rear emissive regions supply the switched geometry; the unlit lens interiors stay in `body`. The base pass clips clear borders. The lit pass uses `entity_emissive`, so it has no clear texels: every lit texel has alpha 0 with matching maximum-emissive MER, and each round lens is eight solid strips instead of a masked ring.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) Decision.
- Implementation: `tools/suv_bones.py`, `tools/suv_regions.py`, `packs/yasu_ride_rp/render_controllers/yasu_ride/suv.rc.json`.
- Verification: `tests/packs/headlights.test.ts`, `tests/packs/litTextures.test.ts` ("fills each round lens with solid full-bright strips instead of a ring around an unlit centre") and `tests/tools/suvBones.test.ts` ("switches only the emissive headlight plates and keeps the unlit lamp interior in the body"). Client appearance still needs a device check.

### Grille and marks

- Applies to: SUV exterior.
- Rule: The grille has eight slots. The plate is blank. The model and its textures carry no logos, lettering or names.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) and [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md).
- Implementation: `tools/templates/suv_rubicon/`, `tools/gen_suv.py`.
- Verification: `tests/packs/suvRubicon.test.ts` counts slot plates and checks the recorded atlas regions.

### Frozen body and wheels

- Applies to: SUV model, all modes.
- Rule: Before the stage 1 reduction, every alpha-cut panel of the frozen exterior made only of straight bars (the windshield and rear window frames and the A-pillar plates) becomes one tilted cube per bar, so slanted pillars do not stair-step at the atlas texel size. A bar is at most 2.5 px wide, within 0.4 px of a rectangle, and at least one bar is 9 px or longer and turned by 3 degrees or more. Before the reduction, the 120 raised tread blocks of each road tyre and the spare are deleted and the tread is painted onto the outward face of each of the 24 crown cubes with one shared 32 by 16 texel fixed-pass bitmap (`tools/suv_tread.py`); the step fails unless every tyre has exactly 120 blocks, and the 48 sidewall ribs per tyre stay. The tread edge stays a 24-gon with a sag of about 0.08 px, and the tyre's vertical extent shrinks by about 0.03 px. The stage 1 reduction processes the frozen exterior, road wheels and spare. Wheel pivots are at x = ±16.9, y = 9.17 and z = ±31.55 model pixels. The nominal tyre diameter is 18.34 px. In submarine form the windshield, quarter glass and four door windows are visible. Rear glass is visible in flight and submarine.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md).
- Implementation: `tools/suv_snapshot.py`, `tools/suv_bars.py`, `tools/suv_tread.py`, `tools/suv_reduce.py`, `tools/suv_bones.py`, `tools/gen_suv.py`.
- Verification: `tests/tools/suvBars.test.ts`, `tests/tools/suvTread.test.ts`, `tests/packs/suvRubicon.test.ts`, `tests/packs/model.test.ts`, and `tests/packs/resourcePack.test.ts`.

### Model units

- Applies to: SUV model export, all modes.
- Rule: The exterior and motion assemblies use final model pixels at 16 px per block. The retained seat and dashboard assemblies convert from their authored coordinates before packing.
- Agreement: Proposed
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) and [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md).
- Implementation: `tools/suv_dims.py`, `tools/suv_export.py`, and `tools/suv_interior_dims.py`.
- Verification: `tests/tools/suvDimensions.test.ts` and `tests/packs/model.test.ts`.

### Side-view proportion targets

- Applies to: SUV model, unanimated pose.
- Rule: The recorded side-view rows measure wheelbase, overhangs at the bumpers, ground clearance at the rock rails, roof height, belt and window height, hood height and length, bumper lengths and height, and windshield rake. The first twelve use tyre diameters and the rake uses degrees. All rows are required.
- Agreement: Proposed
- Basis: [0170](../adr/0170-measure-suv-side-view-proportions.md) and [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md).
- Implementation: `tools/suv_proportions.py` (`measure`, `TARGETS`).
- Verification: `tests/tools/suvProportions.test.ts`.

### Collision box and values derived from it

- Applies to: SUV, all modes.
- Rule: The square collision box is 2.88 blocks wide and 2.40 blocks high. Its half width rounds the measured shell upward to two decimals. Its height rounds the hardtop reference downward to two decimals. The derived front hitbox probe is 1.44 blocks, float draft is 1.80 blocks and landing gear probe offset is 1.28 blocks.
- Agreement: Accepted
- Basis: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md) Decision.
- Implementation: `SUV_BODY` and `envelopeOf` in `src/domain/vehicle/kinds/suv/body.ts`; `minecraft:collision_box` in `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`.
- Verification: `tests/packs/suvBody.test.ts` and `tests/packs/behaviorPack.test.ts`.

### Enclosing probes and roof margin

- Applies to: SUV body probes, footprint and tent mount.
- Rule: `bodyFront` is 3.17 blocks, `bodyHalfWidth` is 1.44 blocks, and the footprint is 3.51 blocks. The shell and lamp extents and every rotated assembly corner determine the probes. The hardtop starts at 38.4 px and reaches 39.5 px, inside the 0.30-block roof allowance. The roof tent uses the 39.5 px host height and the measured hardtop span and support width.
- Agreement: Accepted
- Basis: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md) Decision.
- Implementation: `src/domain/vehicle/kinds/suv/body.ts`, `tools/suv_dims.py`, and `tools/gen_roof_tent.py`.
- Verification: `tests/packs/suvBody.test.ts`, `tests/packs/suvRubicon.test.ts` and `tests/packs/roofTent.test.ts`.

### Placement clearance

- Applies to: SUV placement on the top face of a block.
- Rule: SUV placement clearance is `halfX` 1 and `halfZ` 1 cells, with a height of `ceil(carHeight)` cells, so the 3 by 3 by 3 cells hold the collision box. The visible body, wheels, and folded assemblies may extend outside those cells; the promise covers the collision box only.
- Agreement: Accepted
- Basis: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md) Decision, "Keep placement `halfX=halfZ=1` and `height=ceil(carHeight)=3`: collision half width 1.44 is below the 1.5-block cell boundary."
- Implementation: `src/domain/vehicle/kinds/suv/profile.ts` (`SUV_PROFILE.placement.clearance`); `src/domain/vehicle/placement/placement.ts` (`clearanceHeight`)
- Verification: `tests/packs/placementClearance.test.ts` "fits every %s collision box inside its placement clearance"; `tests/tools/suvDimensions.test.ts` "keeps body dimensions with the retained seat positions (ADR 0215)" (asserts the clearance). Not verified: nearby walls and doors on any client (0194 Decision).

### Seat horizontal positions

- Applies to: SUV, all four seats, ground and flight.
- Rule: The retained interior keeps frozen authoring coordinates in `tools/suv_interior_dims.py`: rider construction x is 5.113829 px (`RIDER_X`), with the front and rear seat z values frozen beside it. Nothing derives them from the hardtop, door or windshield geometry any more. The entity x/z are pinned in `suv.se.json` and `profile.ts`: (-0.463, -0.089), (+0.463, -0.089), (-0.463, -0.974), (+0.463, -0.974), in driver/front passenger/behind driver/behind passenger order. Rideable, profile and cow seat probe agree. The clearance tests in `tests/packs/model.test.ts` are the guard for these positions.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Centre each rider in their half of the usable cabin"; "Put the front rider as far forward as the grown head permits"; "Put the rear rider as far back as the rear arch permits"; "Keep every rider 5.2 construction pixels ahead of the seat back."
- Implementation: `tools/suv_interior_dims.py`; `tools/gen_suv.py`; `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`; `src/domain/vehicle/kinds/suv/profile.ts`; `packs/yasu_ride_test_bp/entities/yasu_ride_test/seat_probe.se.json`
- Verification: `tests/tools/suvDimensions.test.ts` "keeps body dimensions with the retained seat positions (ADR 0215)"; `tests/packs/entityContract.test.ts` checks the SUV seat positions and driver slot; `tests/packs/behaviorPack.test.ts` "the seat probe copies the SUV's rideable, but seats cows instead of players"; `tests/packs/model.test.ts` "keeps every seated torso clear of the body and doors except seat upholstery". Not verified: rider poses and legroom in game.

### Seat height

- Applies to: SUV, all four seats, ground and flight.
- Rule: Seat y is the pinned 0.74 blocks, a literal in `suv.se.json` asserted by `tests/packs/model.test.ts`; it was originally fitted as the roof underside minus 1 exported px clearance and the standard head top above the seat, rounded down to 0.01 block, but no generator computes it now. The cushion and backrest constants are frozen in `tools/suv_interior_dims.py`: cushions start at `FLOOR_Y` (10.116279 construction px), top out at 10.517241, and backrests at 18.768966. Seat bone pivots follow rider x and cushion top with the existing z relationship to their backs. Rear straight legs cross the front backrests; thigh undersides clear the high floor by only 0.100962 construction px.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Set seat y by rounding downward to 0.01 block after reserving 1 exported pixel beneath the roof"; "Put cushion bottoms on FLOOR_Y."
- Implementation: `tools/suv_interior_dims.py`; `tools/suv_cabin.py`; `tools/gen_suv.py`; SUV and seat probe rideable components
- Verification: `tests/tools/suvDimensions.test.ts` "keeps body dimensions with the retained seat positions (ADR 0215)"; `tests/packs/model.test.ts` "keeps every seated player's head beneath the SUV roof and behind the raked windshield with half a pixel to spare". Not verified: animated players, armor, arbitrary skins and comfort on PC and touch clients.

### Head clearance regression guard

- Applies to: SUV, all four seats, model tests.
- Rule: Preserve the standard-player head box grown by 0.5 entity px against the roof slab, sealed glass and every leaning windshield frame part, without relaxing the checks. The estimate uses head top (24 + 8 + 0.5) * 0.9375 and half reach (4 + 0.5) * 0.9375, with the 0.4-block rider drop. The seat is at 0.74 blocks and the guard measures the exported roof underside and windshield geometry. This is a geometry estimate.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Preserve the existing half-pixel grown-head checks against the roof slab, sealed glass and every leaning windshield frame part without weakening them."; [0029](../adr/0029-raise-the-seats.md) Context, "Bedrock lowers a player 0.4 blocks below the seat position."
- Implementation: `tests/packs/model.test.ts` (`RIDER_HEAD_PX`, `RIDER_HEAD_HALF_PX`)
- Verification: `tests/packs/model.test.ts` "keeps every seated player's head beneath the SUV roof and behind the raked windshield with half a pixel to spare". Not verified: client head clearance beyond this standard-player geometry estimate.

### Eye height and windshield view

- Applies to: SUV, all four seats, ground and flight.
- Rule: Eye y is (0.74 - 0.4 + 1.62) * 16 = 31.36 entity px (1.96 blocks, 21.627586 construction px), computed from the pinned seat y. It stays at least 5 entity px below the roof underside, strictly between the turned windshield glass edges, and above the hood and every dashboard/gauge cube ahead of the riders. Refit the dash to the door inner faces, map passenger fittings into that width, centre wheel/gauges/pedals on the driver, lift pedals above the floor, and replace the solid belt slab with side and tail strips to clear rider torsos.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Require at least 5 entity pixels below the roof underside and strictly between the turned windshield glass's lower and upper edges"; "Make the belt shell hollow."; "Refit interior x to the cabin."
- Implementation: `tools/suv_interior_dims.py`; `tools/suv_dash.py`; `tools/suv_gauges.py`; `tools/suv_cabin.py`
- Verification: `tests/packs/model.test.ts` "keeps every rider's eye at least 5 entity pixels below the roof with an unobstructed windshield horizon" and "keeps every seated torso clear of the body and doors except seat upholstery". Not verified: first-person camera and visibility on PC and touch clients.

### Render passes

- Applies to: SUV model export, texture bindings and previews.
- Rule: The fixed pass binds one colour atlas with MER and height companions. The paint pass binds sixteen dyed atlases and uniform MER [0, 0, 90]. The lit pass replaces the unlit lamp layers when the headlights are on. The fixed pass also carries the hover discs, which have a separate material and follow the gear visibility. The committed previews render the shipped passes. The fixed and paint atlases are binary: after packing and before dyeing, `binarize_alpha` turns every texel with alpha 128 or more into alpha 255 and every other partial-alpha texel into clear black (RGB 0), so all sixteen dyes are binary too. The reason is that the discard threshold of `entity_alphatest` is undocumented and a device screenshot (iPad, side view) showed faint decals drawn as roughly 2 px black blotches on the doors, B-pillar area and front fender top. Texels sampled by the glass bones (`rear_glass`, `windows_sealed`, `window_door_*`, drawn with `entity_alphablend`, whose partial alpha is tint) and the `glow_*` bones (`entity_emissive_alpha`) keep their alpha; the lit pass is unchanged because `entity_emissive` reads alpha as emissiveness. Faces and cubes whose texels all became clear are still exported; deleting them is a separate change. The preview renderer skips only alpha 0 for the SUV, so it drew the faint decals before this change and matches a 128 cut after it.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) and [0252](../adr/0252-budget-client-entity-texture-memory.md).
- Implementation: `tools/gen_suv.py`, `tools/suv_regions.py`, and `tools/render_preview.py`.
- Verification: `tests/tools/suvPasses.test.ts`, `tests/tools/suvRegions.test.ts`, `tests/tools/suvBinaryAlpha.test.ts`, `tests/packs/textureMemory.test.ts`, and `pnpm model:check`. Not verified: the device result of binary alpha on the dev BDS (the owner confirms that the blotches are gone), and the Vibrant Visuals path.

## Open issues

- The 0215 seat y, rider x/z and eye-height derivations are no longer computed by the generator; the interior uses the frozen constants in `tools/suv_interior_dims.py` and the pinned values in `suv.se.json`. The clearance tests in `tests/packs/model.test.ts` are the only guard until part 13 of the Rubicon series restores a derivation from the hardtop and cabin geometry: `tools/suv_interior_dims.py`, `docs/adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md`.
- Accepted 0029 Decision says all four seats are at y = 0.4 blocks, and the code is 0.74: `docs/adr/0029-raise-the-seats.md`, `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`. The chain 0170 (0.3, then 0.52), 0194 (0.58), 0196 (0.73), 0215 (0.74) is all Proposed.
- Accepted 0117 Decision says the front riders are at z = 0.2 blocks and the rear seats at z = -0.8, and the code has z derived from the new cabin constraints in 0215 (-0.089 and -0.974): `docs/adr/0117-move-the-suv-front-seats-back.md`, `src/domain/vehicle/kinds/suv/profile.ts`. The superseding ADRs (0170, 0194, 0215) are Proposed.
- 0215 replaces 0196's observed seat y 0.73 with roof-derived 0.74 and 0194's horizontal values with x +/-0.463, front z -0.089 and rear z -0.974: `docs/adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md`. These remain Proposed and need client checks.
- 0192 Decision point 9 says merging its PR is the owner's approval of the `tail_lights` bone, and its Status is still Proposed while the bone exists in the model and in tests: `docs/adr/0192-suv-detailed-body.md`, `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`, `tests/packs/headlights.test.ts`.
- 0194 acceptance condition asks the owner to confirm head clearance, first-person visibility, and wall and door clearance at the 1.45 scale, and 0196 records only a dev BDS check of the horizon and head under the roof at the new seat height: `docs/adr/0194-enlarge-the-suv-for-seated-head-clearance.md`, `docs/adr/0196-raise-the-suv-seats-for-first-person-visibility.md`. Whether that check satisfies 0194 is not stated.
- 0029 Decision names the test entity `mycar_test:seat_probe`, and the entity is `yasu_ride_test:seat_probe`: `docs/adr/0029-raise-the-seats.md`, `packs/yasu_ride_test_bp/entities/yasu_ride_test/seat_probe.se.json`.
- 0215 refits the interior left for later by 0214, including the hollow belt shell, dashboard, gauges, seats, steering and pedals. Rear straight legs still cross the front backrests by their full 1.8 construction px depth and thighs clear the floor by only 0.100962 construction px; these compromises need PC and touch inspection: `docs/adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md`.
