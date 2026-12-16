# SUV body and seats

- Scope: The SUV's model contract, size, collision box, body proportions, seat positions and parked rain shelter.
- Verified at: 03527836c
- Source: [0009](../adr/0009-vehicle-model-conventions.md)
- Source: [0029](../adr/0029-raise-the-seats.md)
- Source: [0117](../adr/0117-move-the-suv-front-seats-back.md)
- Source: [0170](../adr/0170-measure-suv-side-view-proportions.md)
- Source: [0192](../adr/0192-suv-detailed-body.md)
- Source: [0194](../adr/0194-enlarge-the-suv-for-seated-head-clearance.md)
- Source: [0196](../adr/0196-raise-the-suv-seats-for-first-person-visibility.md)
- Source: [0214](../adr/0214-replace-the-suv-with-the-rubicon-shape.md)
- Source: [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md)
- Source: [0217](../adr/0217-derive-the-suv-spec-from-the-rubicon-body.md)
- Source: [0219](../adr/0219-remove-the-suv-headlight-bezel-plate.md)
- Source: [0225](../adr/0225-match-the-suv-rear-corner-to-the-rubicon.md)
- Source: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md)
- Source: [0267](../adr/0267-derive-the-suv-envelope-from-plates.md)
- Source: [0270](../adr/0270-shelter-a-parked-occupied-suv.md)
- Excluded: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md): rotation assemblies, covered by the model-conventions topic
- Excluded: [0176](../adr/0176-move-the-sports-boat-front-seats-back.md): sports boat seat positions, not the SUV

## Rules

### Model orientation and bone contract

- Applies to: SUV model (`geometry.yasu_ride.suv`), all modes.
- Rule: The front of the SUV is the model's -z side. The model has the bones `root`, `body`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `door_fl`, `door_fr`, `door_rl`, `door_rr`, and `seat_0` to `seat_3`. All four render passes retain the same hierarchy. Each wheel bone pivots at the center of its axle and each door bone at its hinge (front edge). The locator `exhaust` marks the exhaust position on `body`.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "The front of the entity is the model's -z side"; [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Standardize the bone names as follows: `root`, `body`, `wheel_fl` / `wheel_fr` / `wheel_rl` / `wheel_rr`, `door_fl` / `door_fr` / `door_rl` / `door_rr`, `seat_0`–`seat_3`"; [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Put each wheel bone's pivot at the center of its axle and each door bone's pivot at its hinge (front edge)"; [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Mark the exhaust position with the locator `exhaust`"
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`; `tools/gen_suv_plate.py`
- Verification: `tests/packs/model.test.ts` "has all the conventional bones", "faces -z: front wheels, front doors and front seats sit at lower z than the rear ones", "has the exhaust locator on body". `tests/tools/suvPlateProportions.test.ts` and `tests/tools/suvPlateDoors.test.ts` check pivots.

### Seat and door side

- Applies to: SUV model (`geometry.yasu_ride.suv`), all modes.
- Rule: Each `seat_i` and `door_i` bone sits on the same side (sign of x) as the rider `i` in `SUV_PROFILE.seats.positions`. This comes from the implementation's model test, not from an ADR quote.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Standardize the bone names as follows: `root`, `body`, `wheel_fl` / `wheel_fr` / `wheel_rl` / `wheel_rr`, `door_fl` / `door_fr` / `door_rl` / `door_rr`, `seat_0`–`seat_3`" (names only; the same-side pairing is not stated in 0009)
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`; `tests/packs/model.test.ts`
- Verification: `tests/packs/model.test.ts` "puts each seat, its door and the same-side wheels on the side SUV_PROFILE.seats.positions names". Not verified: the model in game on any device.

### Lamp bones beyond the 0009 list

- Applies to: SUV lamp plates.
- Rule: The fixed and lit passes share the same `headlights` and `tail_lights` plates under `body`. The front projectors and fender lights switch with the rear pods. The fog pods remain fixed.
- Agreement: Proposed
- Basis: [0192](../adr/0192-suv-detailed-body.md) defines the two lamp bones. The [lighting spec](lights.md#suv-lamp-bones-and-detail-regions) describes the plate layout.
- Implementation: `tools/suv_plate_lamp.py`, `tools/suv_plate_export.py`
- Verification: `tests/packs/headlights.test.ts` compares the positions of both lamp assemblies across passes.

### Grille and marks

- Applies to: SUV model, front grille.
- Rule: The grille has eight slots and carries no logo or vehicle name (a seven-slot grille is a Jeep trademark).
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Give the grille eight slots, with no logo or vehicle name."
- Implementation: `tools/suv_plate_front.py`
- Verification: `tests/tools/suvPlateFront.test.ts` counts the eight enclosed slots. Inspect the grille and exterior for marks during the device review.

### Plate body, dimensions and wheels

- Applies to: all four passes of the SUV.
- Rule: Build at final size in pixels, with 16 px per block. Mirror prototype x for Bedrock. The reference outline sets a 39.4 px nominal body width and a 63.1 px wheelbase. The front and rear axles sit at z -31.55 and 31.55. The four 18.34 px tyres pivot at x +/-16.9 and y 9.17. The calibrated photographs set the fender flare contours and tops. The [plate model rules](model-and-previews.md#suv-plate-model) define the surface detail and budgets.
- Agreement: Proposed
- Basis: [0267](../adr/0267-derive-the-suv-envelope-from-plates.md) sets the final coordinate frame and reference dimensions.
- Implementation: `tools/suv_plate_dims.py`, `tools/suv_plate_body.py`, `tools/suv_plate_model.py`, `tools/suv_plate_export.py`
- Verification: `tests/tools/suvPlateProportions.test.ts`, `tests/tools/suvPlateBody.test.ts`, `tests/tools/suvPlateWheels.test.ts` and `tests/packs/suvFold.test.ts` check the outline, wheel centres, road clearance and folds.

### Collision box and placement clearance

- Applies to: placement, steps, landing, buoyancy and ram probes.
- Rule: Measure all rotated plate corners, including transparent margins. Round the greatest absolute x of the body and closed doors up to hundredths of a block. Double that 1.37-block reach for a square box 2.74 blocks wide. Floor the rack contact height to hundredths for a 2.41-block height. Keep the roof within 0.30 block above the box. Placement on a top face requires three cells along each axis. Step lanes stay at +/-0.8. Gear probes use eight ninths of the reach. Draft is three quarters of the height, or 1.8075 blocks.
- Agreement: Proposed
- Basis: [0267](../adr/0267-derive-the-suv-envelope-from-plates.md) defines rounding, probe offsets and draft.
- Implementation: `tools/suv_plate_envelope.py`, `src/domain/vehicle/kinds/suv/spec.ts`, `src/domain/vehicle/kinds/suv/profile.ts`, `packs/yasu_ride_bp/entities/yasu_ride/suv.se.json`
- Verification: `tests/tools/suvPlateDimensions.test.ts` compares the pack and spec with the measured envelope. `tests/packs/placementClearance.test.ts` checks placement.

### Enclosing probes and roof margin

- Applies to: SUV body, ram, space reservation and roof tent.
- Rule: Round the forward extent of the shell and lamps up to 3.17 blocks. Include wheels in the half width of 1.38. The maximum horizontal radius across all bones in the bind pose rounds up to 3.81. Centre the level tent along the sloping crown and align the right edges. The front feet meet the roof at 2.418954439 blocks. In vehicle coordinates the anchor is (1.071125, -0.996875) and the ladder entrance is (3.526625, -1.371875).
- Agreement: Proposed
- Basis: [0267](../adr/0267-derive-the-suv-envelope-from-plates.md) defines the measured bounds and rack contact.
- Implementation: `tools/suv_plate_envelope.py`, `tools/gen_roof_tent.py`, `src/domain/vehicle/kinds/suv/spec.ts`
- Verification: `tests/tools/suvPlateEnvelope.test.ts`, `tests/packs/model.test.ts`, `tests/tools/suvPlateProportions.test.ts` and `tests/packs/roofTent.test.ts` check the corners, rack and ladder.

### Seats and head clearance

- Applies to: the shipped SUV and the seat probe.
- Rule: Use seat order front right, front left, rear right, rear left. Convert the model locators to blocks with x left and z forward. The front seats have x -0.45625 and +0.45625 at z 0.15. Rear seats have x -0.4125 and +0.4125 at z -1.1125. All seats use y 0.8. Keep the seated head at least 0.5 px below the lining and the driver's eye above the instrument cluster. The assumed eye height is (0.8 - 0.4 + 1.62) times 16, or 32.32 px. The [plate model rules](model-and-previews.md#suv-plate-model) give the cockpit layout and level-view check.
- Agreement: Proposed
- Basis: [0267](../adr/0267-derive-the-suv-envelope-from-plates.md) sets the seat coordinates. [0215](../adr/0215-fit-the-suv-interior-to-the-rubicon-cabin.md) describes the seated player assumptions.
- Implementation: `tools/suv_plate_dims.py`, `tools/suv_plate_interior.py`, `tools/suv_plate_seats.py`, `tools/suv_plate_dash.py`, `tools/suv_plate_cluster.py`, `tools/suv_plate_center.py`, `tools/suv_plate_steering.py`, `src/domain/vehicle/kinds/suv/profile.ts`, `packs/yasu_ride_test_bp/entities/yasu_ride_test/seat_probe.se.json`
- Verification: `tests/packs/entityContract.test.ts`, `tests/tools/suvPlateDimensions.test.ts` and `tests/tools/suvPlateInterior.test.ts` check the coordinates, head clearance and sightline. `tests/tools/suvPlateClusterView.test.ts` and `tests/tools/suvPlateCenter.test.ts` check steering rim clearance in front of the gauges and centre controls.

### Rain shelter

- Applies to: A grounded SUV in car form with zero drive speed, no throttle or sideways creep input and no step jump in progress. Observed horizontal speed must be below 0.01 blocks per tick (`MOTION.restMaxSlide`).
- Rule: While a player is aboard or test input is defined, cover every column overlapping the rotated body at `floor(y + SUV_SPEC.roofTentRoofHeight) + 1`. Fill only air outside camp space with `yasu_ride:parasol_ceiling`, even in clear weather. Recheck every 20 ticks. Clear recorded blocks before moving, when the last occupant leaves, on form change, on loss of ground contact and on removal or unload. Preserve replacements and retry inaccessible cells.
- Agreement: Proposed
- Basis: [0270](../adr/0270-shelter-a-parked-occupied-suv.md) defines occupancy, rest and block ownership.
- Implementation: `src/domain/vehicle/shelter.ts`, `src/domain/vehicle/vehicle.ts`, `src/domain/vehicle/motion/transformingDrive.ts`, `src/infrastructure/vehicle/bedrock/shelterBlocks.ts`
- Verification: `tests/domain/vehicle/vehicle.test.ts`, `tests/domain/vehicle/motion/transformingDrive.test.ts`, `tests/infrastructure/vehicle/bedrock/shelterBlocks.test.ts`, in-game scenario `suv_rain_shelter` and [manual rows 67–70](../manual-test.md#suv).

## Open issues

- The owner has not verified on the iPad that the Beach Parasol block stops rain. Check the parasol and the SUV in rain, then check snowfall, roof tent use and re-entry.
- The owner still needs to check all four seats, head clearance, first-person views, door travel and roof tent access on the iPad. The seated player dimensions remain an estimate. Check the lower door cards as they pass the inner sills early in opening. See the [SUV manual checks](../manual-test.md#suv).
- The level comparison view at 70 degrees vertical field of view crops the climate controls and the lower edges of both gauges. The pitched-down view shows them. At 4:3, the level driver view also cuts off the left part of the centre screen (x below -4.0 px). On the iPad, the level driver view shows the screen, both gauges and the climate controls (manual test row 66).
