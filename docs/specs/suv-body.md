# SUV body and seats

- Scope: The SUV's model contract, size, collision box, body proportions, and seat positions.
- Verified at: e784f54c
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
- Rule: The front of the SUV is the model's -z side. The model has the bones `root`, `body`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `door_fl`, `door_fr`, `door_rl`, `door_rr`, `headlights`, `tail_lights`, and `seat_0` to `seat_3`. Each wheel bone pivots at the center of its axle and each door bone at its hinge (front edge). The locator `exhaust` marks the exhaust position on `body`.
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
- Rule: `headlights` and `tail_lights` are children of `body`. Snapshot headlight plates and rear emissive regions supply the switched geometry. The base pass clips clear borders. The lit pass preserves clear pixels and uses low alpha for legacy emission with matching maximum-emissive MER.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) Decision.
- Implementation: `tools/suv_bones.py`, `tools/suv_regions.py`, `packs/yasu_ride_rp/render_controllers/yasu_ride/suv.rc.json`.
- Verification: `tests/packs/headlights.test.ts` and `tests/packs/litTextures.test.ts`. Client appearance still needs a device check.

### Grille and marks

- Applies to: SUV exterior.
- Rule: The grille has eight slots. The plate is blank. The model and its textures carry no logos, lettering or names.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) and [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md).
- Implementation: `tools/templates/suv_rubicon/`, `tools/gen_suv.py`.
- Verification: `tests/packs/suvRubicon.test.ts` counts slot plates and checks the recorded atlas regions.

### Frozen body and wheels

- Applies to: SUV model, all modes.
- Rule: The stage 1 reduction processes the frozen exterior, road wheels and spare. Wheel pivots are at x = ±16.9, y = 9.17 and z = ±31.55 model pixels. The nominal tyre diameter is 18.34 px. In submarine form the windshield, quarter glass and four door windows are visible. Rear glass is visible in flight and submarine.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md).
- Implementation: `tools/suv_snapshot.py`, `tools/suv_reduce.py`, `tools/suv_bones.py`, `tools/gen_suv.py`.
- Verification: `tests/packs/suvRubicon.test.ts`, `tests/packs/model.test.ts`, and `tests/packs/resourcePack.test.ts`.

### Model units

- Applies to: SUV model export, all modes.
- Rule: The exterior, the interior and the motion assemblies use final model pixels at 16 px per block. The interior comes from the frozen snapshot's `root/body/interior` group in the same units; no authored-coordinate conversion remains.
- Agreement: Proposed
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) and [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md).
- Implementation: `tools/suv_dims.py` and `tools/suv_export.py`.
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
- Rule: The square collision box is 2.88 blocks wide and 2.38 blocks high. Its half width rounds the measured shell upward to two decimals. Its height rounds the measured front upper crown edge downward to two decimals. The derived front hitbox probe is 1.44 blocks, float draft is 1.785 blocks and landing gear probe offset is 1.28 blocks.
- Agreement: Accepted
- Basis: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md) Decision.
- Implementation: `SUV_BODY` and `envelopeOf` in `src/domain/vehicle/kinds/suv/body.ts`; `minecraft:collision_box` in `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`.
- Verification: `tests/packs/suvBody.test.ts` and `tests/packs/behaviorPack.test.ts`.

### Enclosing probes and roof margin

- Applies to: SUV body probes, footprint and tent mount.
- Rule: `bodyFront` is 3.17 blocks, `bodyRear` is 3.30 blocks, and `bodyHalfWidth` is 1.44 blocks. The footprint rounds the farthest folded tyre corner at peak bank reach up to 3.89 blocks and covers the static export, including the glow discs at 3.500325 blocks. The hardtop crown runs from about 38.184 to 39.214 px high, inside the 0.30-block roof allowance. The roof tent uses the nominal 39.5 px host height. Its anchor and rack follow the measured hardtop span and support width, and each rack foot stands on the crown at its own z. The crown rises toward the tail, so the rear feet are about 0.5 px shorter than the front feet.
- Agreement: Accepted
- Basis: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md) Decision.
- Implementation: `src/domain/vehicle/kinds/suv/body.ts`, `tools/suv_dims.py`, and `tools/gen_roof_tent.py`.
- Verification: `tests/packs/suvBody.test.ts`, `tests/packs/suvRubicon.test.ts` and `tests/packs/roofTent.test.ts`.

### Placement clearance

- Applies to: SUV placement on the top face of a block.
- Rule: SUV placement clearance is `halfX` 1 and `halfZ` 1 cells, with a height of `ceil(carHeight)` cells, so the 3 by 3 by 3 cells hold the collision box. The visible body, wheels, and folded assemblies may extend outside those cells; the promise covers the collision box only.
- Agreement: Accepted
- Basis: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md) Decision, "The 1.44-block collision half width leaves 0.06 blocks in each direction within the 1.5-block placement boundary."
- Implementation: `src/domain/vehicle/kinds/suv/profile.ts` (`SUV_PROFILE.placement.clearance`); `src/domain/vehicle/placement/placement.ts` (`clearanceHeight`)
- Verification: `tests/packs/placementClearance.test.ts` "fits every %s collision box inside its placement clearance"; `tests/tools/suvDimensions.test.ts` "keeps body dimensions with the snapshot seat positions (ADR 0215)" (asserts the clearance). Not verified: nearby walls and doors on any client (0194 Decision).

### Seat horizontal positions

- Applies to: SUV, all four seats, ground and flight.
- Rule: The four rideable places are the snapshot's `seat_0` to `seat_3` pivots in blocks (spike px / 16, entity x = model x, entity z = -model z): (-0.45625, 0.15), (+0.45625, 0.15), (-0.6125, -1.1125), (+0.6125, -1.1125), in driver/front passenger/behind driver/behind passenger order. `SUV_SEATS` is the only source; the rideable component, the profile and the cow seat probe agree with it.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Place the four riders at the snapshot's seat pivots".
- Implementation: `src/domain/vehicle/kinds/suv/seats.ts` (`SUV_SEATS`); `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`; `src/domain/vehicle/kinds/suv/profile.ts`; `packs/yasu_ride_test_bp/entities/yasu_ride_test/seat_probe.se.json`
- Verification: `tests/packs/suvSeats.test.ts` and `tests/domain/vehicle/kinds/suvSeats.test.ts`; `tests/packs/entityContract.test.ts` checks the SUV seat positions and driver slot; `tests/packs/behaviorPack.test.ts` "the seat probe copies the SUV's rideable, but seats cows instead of players"; `tests/packs/model.test.ts` "keeps every seated torso clear of the body and doors except seat upholstery". Not verified: rider poses and legroom in game.

### Seat height

- Applies to: SUV, all four seats, ground and flight.
- Rule: Every rideable y is 0.74 blocks (11.84 px), retained from the previous interior so the rider height and first-person eye height do not change; it is not derived from the roof. The grown head top is 35.90875 entity px, 1.945 px under the 37.854 px roof underside (the roof rule alone would allow up to 0.83 blocks). The snapshot's cushions sit higher (tops at 20.6 px in front and 22.0 px in the rear), so `tools/suv_seat_fit.py` lowers the seat cubes, including the front seat fittings (4441 and 4464), by 4.34 px in front and 5.74 px in the rear to fit the grown head tests against the interior cubes, and stops the rear bench pedestal at the skid plate top (10.45 px). Every cushion top, and every `seat_i` bone pivot y, is then 16.26 px, 4.42 px above the rider's seat position. The roof stays at 38.4 px.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Keep the seat height and lower the cushions".
- Implementation: `tools/suv_seat_fit.py`; `tools/gen_suv.py`; SUV and seat probe rideable components
- Verification: `tests/tools/suvSeatFit.test.ts`; `tests/packs/model.test.ts` "keeps every seated player's head beneath the SUV roof and behind the raked windshield with half a pixel to spare". Not verified: animated players, armor, arbitrary skins and comfort on PC and touch clients.

### Head clearance regression guard

- Applies to: SUV, all four seats, model tests.
- Rule: Preserve the standard-player head box grown by 0.5 entity px against the roof slab, sealed glass and every leaning windshield frame part, without relaxing the checks. The estimate uses head top (24 + 8 + 0.5) * 0.9375 and half reach (4 + 0.5) * 0.9375, with the 0.4-block rider drop. The seat is at 0.74 blocks and the guard measures the exported roof underside and windshield geometry. This is a geometry estimate. The generator lowers the seats, after which only the front head boxes meet interior cubes (4435 to 4440 and 4458 to 4463); each is clipped to the part outside the box, so no body cube meets it. The front headrest side panels (4440 and 4463) lose 1.59 px of height (60%) and the other front trims 0.05 to 0.09 px. No rear headrest, quarter trim or roof rail is cut. Separately, the windshield plate clear shortens the dash cubes 4368 to 4371 by 0.1 to 1.19 px (4369 loses 45% of its depth).
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Preserve the existing half-pixel grown-head checks against the roof slab, sealed glass and every leaning windshield frame part without weakening them."; [0029](../adr/0029-raise-the-seats.md) Context, "Bedrock lowers a player 0.4 blocks below the seat position."
- Implementation: `tests/packs/model.test.ts` (`RIDER_HEAD_PX`, `RIDER_HEAD_HALF_PX`); `tools/suv_seat_fit.py`
- Verification: `tests/packs/model.test.ts` "keeps every seated player's head beneath the SUV roof and behind the raked windshield with half a pixel to spare". Not verified: client head clearance beyond this standard-player geometry estimate.

### Eye height and windshield view

- Applies to: SUV, all four seats, ground and flight.
- Rule: Eye y is (SEAT_Y - 0.4 + 1.62) * 16 = 31.36 entity px (1.96 blocks). It stays at least 5 entity px below the roof underside, strictly between the turned windshield glass edges, above the hood, and above every dashboard cube ahead of the riders: the interior cubes ahead of the footwell (z at most -9 px), whose bottom is below the eye and that are not outboard A-pillar trims. The dashboard, gauges, steering wheel and pedals are the snapshot's.
- Agreement: Proposed
- Basis: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) Decision, "Require at least 5 entity pixels below the roof underside and strictly between the turned windshield glass's lower and upper edges".
- Implementation: `tools/gen_suv.py`; `tools/suv_snapshot.py`
- Verification: `tests/packs/model.test.ts` "keeps every rider's eye at least 5 entity pixels below the roof with an unobstructed windshield horizon" and "keeps every seated torso clear of the body and doors except seat upholstery". Not verified: first-person camera and visibility on PC and touch clients.

### Render passes

- Applies to: SUV model export, texture bindings and previews.
- Rule: The fixed pass binds one colour atlas with MER and height companions. The paint pass binds sixteen dyed atlases and uniform MER [0, 0, 90]. The lit pass replaces the unlit lamp layers when the headlights are on. The fixed pass also carries the hover discs, which have a separate material and follow the gear visibility. The committed previews render the shipped passes.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) and [0252](../adr/0252-budget-client-entity-texture-memory.md).
- Implementation: `tools/gen_suv.py`, `tools/suv_regions.py`, and `tools/render_preview.py`.
- Verification: `tests/tools/suvPasses.test.ts`, `tests/tools/suvRegions.test.ts`, `tests/packs/textureMemory.test.ts`, and `pnpm model:check`.

### Frozen snapshot and porting

- Applies to: the SUV prototype export and pack generation.
- Rule: The read-only snapshot in `tools/templates/suv_rubicon/` is the porting format; `tools/suv_snapshot.py` loads `cubes.json.gz` and the region images, and the generator is the sole build path. The frozen export contains 4,553 cubes: 2,055 body, 443 spare, 441 per wheel, 199 interior, doors of 23, 23, 19 and 19, and 8 headlights. The uncompressed `cubes.json` SHA-256 recorded in `FROZEN.md` is `91b80bf58b5a862b7ac83daa2920eb56d9d49fd2fe7ecb5be9f88f6c3bb2f591`. To re-export an approved prototype, run `cd spike/suv-rubicon/shot && node export.mjs ../frozen` in the primary checkout, then update the committed snapshot from the frozen export: gzip `cubes.json` as `cubes.json.gz`, copy the region images, and update `FROZEN.md` with the new hash and export details. The spike is untracked and exists only on the owner's machine.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) Decision.
- Implementation: `tools/templates/suv_rubicon/FROZEN.md`, `tools/suv_snapshot.py`, `tools/gen_suv.py`.
- Verification: `tests/tools/suvSnapshot.test.ts` and `tests/packs/suvRubicon.test.ts`.

### Model and texture budgets

- Applies to: the SUV's fixed, paint and lit passes and decoded entity textures.
- Rule: The proposed ceilings are 2,600 cubes and 14,000 faces, with decoded SUV texture bytes no greater than the previous shipped SUV's 735,744 bytes. The shared `ENTITY_TEXTURE_BUDGET_BYTES` remains 152 MiB. Measured before the detail moves, the swapped SUV has 4,698 cubes (3,653 fixed, 1,034 paint and 11 lit), 18,688 faces and 555,648 decoded texture bytes. The owner sets the final cube ceiling.
- Agreement: Accepted
- Basis: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md) and [0252](../adr/0252-budget-client-entity-texture-memory.md).
- Implementation: `tools/gen_suv.py`, `tools/suv_regions.py`, `tests/packs/textureMemory.test.ts`.
- Verification: `tests/packs/suvRubicon.test.ts`, `tests/packs/textureMemory.test.ts`; client performance remains unverified.

## Open issues

- Before the detail moves in part 14, the swapped model exceeds the proposed cube and face ceilings; the owner has not set the final cube ceiling. The moves await owner approval.
- The snapshot interior and seat places from part 13 are generated and covered by geometry tests only; head clearance, rider poses, legroom, the dashboard view and the rear seats against the front backrests have not been checked in game (manual tests SR2, SR3, SR11 and SR12).
- PC and iPad checks of frame rate, seating, visibility, painting, doors, lights, flight, submarine and roof tent fit remain pending; see [manual tests](../manual-test.md).

- Accepted 0029 Decision says all four seats are at y = 0.4 blocks, and the code is 0.74: `docs/adr/0029-raise-the-seats.md`, `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`. The chain 0170 (0.3, then 0.52), 0194 (0.58), 0196 (0.73), 0215 (0.74) is all Proposed.
- Accepted 0117 Decision says the front riders are at z = 0.2 blocks and the rear seats at z = -0.8, and the code has the snapshot's z (0.15 and -1.1125 blocks): `docs/adr/0117-move-the-suv-front-seats-back.md`, `src/domain/vehicle/kinds/suv/seats.ts`. The superseding ADRs (0170, 0194, 0215) are Proposed.
- 0215 replaces 0196's observed seat y 0.73 with roof-derived 0.74 and 0194's horizontal values with the snapshot's x +/-0.45625 (front) and +/-0.6125 (rear), z 0.15 and -1.1125: `docs/adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md`. These remain Proposed and need client checks.
- 0192 Decision point 9 says merging its PR is the owner's approval of the `tail_lights` bone, and its Status is still Proposed while the bone exists in the model and in tests: `docs/adr/0192-suv-detailed-body.md`, `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`, `tests/packs/headlights.test.ts`.
- 0194 acceptance condition asks the owner to confirm head clearance, first-person visibility, and wall and door clearance at the 1.45 scale, and 0196 records only a dev BDS check of the horizon and head under the roof at the new seat height: `docs/adr/0194-enlarge-the-suv-for-seated-head-clearance.md`, `docs/adr/0196-raise-the-suv-seats-for-first-person-visibility.md`. Whether that check satisfies 0194 is not stated.
- 0029 Decision names the test entity `mycar_test:seat_probe`, and the entity is `yasu_ride_test:seat_probe`: `docs/adr/0029-raise-the-seats.md`, `packs/yasu_ride_test_bp/entities/yasu_ride_test/seat_probe.se.json`.
- 0215 lowers the snapshot seat cushions to 16.26 px (4.34 px in front, 5.74 px in the rear) against the fixed 0.74-block rider height, so the rider sits 4.42 px below the cushion top; rider poses, legroom and the first-person view need PC and touch inspection: `docs/adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md`.
