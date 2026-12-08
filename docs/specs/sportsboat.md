# Sports boat

- Scope: Sports boat geometry, four-seat layout, collision, liquid motion, attitude, wake, stopped deck and dock.
- Verified at: cc876b15e
- Source: [0051](../adr/0051-sports-boat.md)
- Source: [0053](../adr/0053-estimate-buoyant-boat-water-drag.md)
- Source: [0058](../adr/0058-refine-the-sports-boat-interior.md)
- Source: [0059](../adr/0059-sports-boat-wake-trim-and-roll.md)
- Source: [0061](../adr/0061-lift-the-bow-and-roll-further.md)
- Source: [0063](../adr/0063-walk-on-a-stopped-sports-boat.md)
- Source: [0064](../adr/0064-dock-step.md)
- Source: [0079](../adr/0079-roll-by-signed-speed.md)
- Source: [0080](../adr/0080-beached-sports-boat-can-reverse.md)
- Source: [0085](../adr/0085-halve-the-sports-boat-bow-rise.md)
- Source: [0087](../adr/0087-sports-boat-spec-table.md)
- Source: [0096](../adr/0096-keep-the-dock-blocks-whole.md)
- Source: [0150](../adr/0150-run-the-sports-boat-on-lava.md)
- Source: [0158](../adr/0158-a-slanted-pane-sports-boat-windshield.md)
- Source: [0159](../adr/0159-a-pbr-rear-view-mirror-on-the-sports-boat.md)
- Source: [0161](../adr/0161-smooth-sports-boat-hull-planking.md)
- Source: [0162](../adr/0162-smooth-the-sports-boat-bows-inner-outline.md)
- Source: [0163](../adr/0163-a-glossy-clear-coat-sports-boat-hull.md)
- Source: [0164](../adr/0164-long-sports-boat-bimini-panels.md)
- Source: [0165](../adr/0165-cylindrical-sports-boat-tower-speakers.md)
- Source: [0166](../adr/0166-tilted-two-axis-sports-boat-helm-assemblies.md)
- Source: [0172](../adr/0172-smooth-sports-boat-headlight-lenses.md)
- Source: [0176](../adr/0176-move-the-sports-boat-front-seats-back.md)
- Source: [0177](../adr/0177-drive-text-on-the-sports-boat-driver-deck-seat.md)
- Source: [0256](../adr/0256-cull-buried-faces-at-generation.md)
- Source: [0264](../adr/0264-sports-boat-plate-model.md)
- Excluded: [0009](../adr/0009-vehicle-model-conventions.md): vehicle model conventions; the boat-specific axes and plate assemblies are described below
- Excluded: [0055](../adr/0055-kind-neutral-vehicle-core.md): kind-neutral architecture; this spec covers the sports boat implementation
- Excluded: [0066](../adr/0066-limit-vehicles-per-player-and-kind.md): replaces the world fleet limit in 0051; belongs to vehicle-items-and-fleet
- Excluded: [0068](../adr/0068-park-the-camper-with-room-blocks.md): camper room docking; only the shared dock mechanism affects this boat
- Excluded: [0089](../adr/0089-per-kind-control-mapping.md): replaces the handbrakeGrip part of 0087; per-kind control mapping belongs to driving
- Excluded: [0093](../adr/0093-decorate-the-parked-camper.md): camper decor, not sports boat interior geometry
- Excluded: [0095](../adr/0095-sit-on-the-camper-toilet-while-parked.md): camper compact toilet seat; the boat uses only the shared driver-prompt extension
- Excluded: [0101](../adr/0101-give-invisible-blocks-a-hidden-cube.md): shared invisible-block rendering; the current deck asset is cited below
- Excluded: [0120](../adr/0120-choose-a-sports-boat-seat-by-aiming-at-it.md): replaces lower-seat boarding on departure in 0063; covered by Seats and driver selection
- Excluded: [0147](../adr/0147-light-the-lamps-with-a-pbr-emissive-layer.md): shared lamp emissive rendering; this spec covers the boat headlamps and hull passes
- Excluded: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md): replaces the one-assembly limit in 0166 with a vehicle-neutral registry; its boat-specific membership is surfaced under Plate model and render passes
- Excluded: [0171](../adr/0171-sports-boat-equipment-and-icebreaker-mode.md): sports boat equipment and icebreaker switch; belongs to sportsboat-equipment
- Excluded: [0174](../adr/0174-show-only-the-icebreaker-switch-in-the-equipment-group.md): sports boat equipment creative group; belongs to sportsboat-equipment
- Excluded: [0175](../adr/0175-keep-the-icebreaker-cut-above-the-hull-floor.md): replaces the no-vertical-impulse part of 0051; icebreaker cut and surfacing belong to sportsboat-equipment
- Excluded: [0193](../adr/0193-shared-texture-tooling.md): shared generator tooling, not the boat appearance; boat-specific paint is covered below

## Rules

### Spec table and profile

- Applies to: Sports boat, driven entity `yasu_ride:sportsboat`.
- Rule: The import-free frozen `SPORTSBOAT_SPEC` owns the boat driving limits, hull dimensions, icebreaker tuning, drag estimator, attitude, seat height and deck tuning. The frozen `SPORTSBOAT_SPEC.hull` supplies the profile body and footprint and the icebreaker probes and cut. `motionLimitsOf` builds `SPORTSBOAT_MOTION` from the table. The attitude functions and entity property ranges share `SPORTSBOAT_SPEC.attitude`. The profile body, `SPORTSBOAT_DRAG`, `SPORTSBOAT_WATER`, and the deck read the table for their tuning. The profile separately defines seats, chosen boarding, headlight beam reaches and lanes, placement clearance and surfaces, and black default paint. The boat has no transforming forms; its drive requests neither an underwater rider effect nor a form camera switch. Chosen boarding uses `SPORTSBOAT_SPEC.seatHeight` for the aim height and `halfSmallestSeatGap` of the seat layout for the aim radius. Seat order and driver choice are covered by [Seats and driver selection](seats-and-driver.md).
- Agreement: Accepted
- Basis: [0087](../adr/0087-sports-boat-spec-table.md) Decision, "It is frozen and imports nothing"; [0051](../adr/0051-sports-boat.md) Decision
- Implementation: `src/domain/vehicle/kinds/sportsboat/spec.ts` (`SPORTSBOAT_SPEC`), `src/domain/vehicle/kinds/sportsboat/profile.ts` (`SPORTSBOAT_PROFILE`, `SPORTSBOAT_MOTION`), `src/domain/vehicle/kinds/sportsboat/drive.ts`, `src/domain/vehicle/kinds/sportsboat/attitude.ts`, `src/domain/vehicle/kinds/sportsboat/deck.ts`, `src/domain/vehicle/kinds/sportsboat/entity.ts`
- Verification: `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "is the sports boat's drive and keeps no form, gear, or bank whatever form it is given". Tests were read, not run for this spec.

### Hull collision, paints, ram and beams

- Applies to: Sports boat, moving or stopped.
- Rule: The server entity defines one square `minecraft:collision_box` matching `SPORTSBOAT_SPEC.hull.collisionWidth` and `SPORTSBOAT_SPEC.hull.collisionHeight`. The collision box is 2.4 blocks wide and 1.2 high. Four overlapping hit boxes are each 2.4 wide and 1.4 high at z = -2.55, -0.85, 0.85 and 2.55 blocks. Its damage sensor rejects every damage cause. The profile body uses `ramFront` and `ramHalfWidth` from `SPORTSBOAT_SPEC.hull`; shared ram selection uses the resulting 3.8-block forward reach and 1.17-block half width. The footprint radius is 3.89 blocks and the stern reach is 3.8 blocks. `SPORTSBOAT_PROFILE.beams.reach` and `.lanes` define the two headlight beams. Paint events select variants; the render controller indexes the matching paint atlas, with the default atlas black. The model has no doors or `seat_*` bones.
- Agreement: Proposed
- Basis: [0264](../adr/0264-sports-boat-plate-model.md) Decision.
- Implementation: `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `src/domain/vehicle/kinds/sportsboat/profile.ts`, `src/domain/vehicle/vehicle.ts`, `packs/yasu_ride_rp/render_controllers/yasu_ride/sportsboat.rc.json`, `packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json`
- Verification: `tests/packs/sportsboat.test.ts` checks the collision dimensions, overlapping boxes and ram coverage. `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` checks forward ram reach. In `boat_ram` (dev BDS, flat world, 2026-12-08 (#2631)), the hit at tick 29 took the cow from 10 to 0 HP while the boat held at 20 HP. Not verified: yaw-dependent hit registration, rider protection and beam appearance in game.

### Buoyancy and horizontal liquid drive

- Applies to: Undocked sports boat, afloat.
- Rule: `minecraft:buoyant` supplies flotation with gravity enabled and waves disabled. `waterDepthAt` bounds the depth query by `SPORTSBOAT_PROFILE.body.height`; `isAfloat` accepts a positive depth or `waterBelowAt` when the depth query is dry. The latter uses the below-feet offset defined in `waterBelowAt`. While afloat, `stepMediumMotion` drives horizontal velocity with the boat limits and drag compensation; `SPORTSBOAT_WATER.maxSpeed` and the normal forward target come from `SPORTSBOAT_SPEC.maxSpeed`. Reverse uses `maxReverse` and `reverseAccel`. At normal depth the drive has zero vertical impulse; deep-liquid surfacing is the 0175 exception, outside this spec's equipment scope.
- Agreement: Accepted
- Basis: [0051](../adr/0051-sports-boat.md) Decision.
- Implementation: `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `src/domain/vehicle/kinds/sportsboat/drive.ts` (`isAfloat`, `SPORTSBOAT_WATER`, `stepHull`), `src/domain/vehicle/motion/water.ts`
- Verification: `tests/packs/sportsboat.test.ts` "floats with minecraft:buoyant, gravity on and no waves"; `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "afloat at full throttle, rises to the boat's top speed above the SUV's and never exceeds it", "queries below the boat only when its depth query is dry". In both runs (dev BDS, flat world, 2026-12-08 (#2631)), all 28 scenarios tagged `vehicle:sportsboat` passed, including `boat_float` and `boat_cruise`. With centered input keeping the boat undocked, the draft probe settled for 40 ticks and sampled surface height minus feet y over 240 ticks. Draft averaged 0.457 blocks (range 0.363-0.531, standard deviation 0.050). `boat_float` measured 0.167 blocks of bob and a draft of 0.364-0.531 blocks. The mean is 0.007 blocks above `deckDraft = 0.45`, within the 0.02-block tolerance, so the 0.45-block hold draft and 7.2-pixel preview water line stay in use. Not verified: owner driving feel (manual B4).

### Water drag estimate and speed checks

- Applies to: Undocked afloat sports boat; estimate retained when beached.
- Rule: `estimateWaterDrag` starts from `SPORTSBOAT_DRAG.initial` or the bounded stored estimate. It projects observed horizontal velocity onto `MotionState.mediumExpected`, skips samples at or below `SPORTSBOAT_DRAG.minGiven` and on a per-axis wall hit, clamps each sample to `.min` and `.max`, and averages with `.smoothing`. The updated estimate divides horizontal motion on the same tick; `Medium.wallDrag` keeps the pre-update estimate for the shared wall decision. A beached tick keeps the estimate. `boat_cruise` checks steady speed relative to `SPORTSBOAT_MOTION.maxSpeed` and turn-speed retention; these assertions are acceptance checks, not a current measurement.
- Agreement: Accepted
- Basis: [0053](../adr/0053-estimate-buoyant-boat-water-drag.md) Decision, "Each sample is clamped to the bounds before it is averaged."; [0053](../adr/0053-estimate-buoyant-boat-water-drag.md) Decision, "So a tick is a drag sample or a wall hit, never both, and a collision is not taken for drag"
- Implementation: `src/domain/vehicle/kinds/sportsboat/drive.ts` (`estimateWaterDrag`, `currentWaterDrag`, `SPORTSBOAT_DRAG`), `src/domain/vehicle/motion/motion.ts`, `src/test-pack/scenarios/sportsboat.ts` (`boatDrag`, `boatCruise`)
- Verification: `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "clamps the sample before averaging rather than only clamping the result", "makes one wall decision per tick: a tick taken as a drag sample never lowers the speed, and a skipped one does", "carries the water estimate afloat and beached, and a higher estimate gives less velocity for the same target". `boat_drag` and `boat_cruise` passed (dev BDS, flat world, 2026-12-08 (#2631)). Not verified: reproducing the historical 0053 measurements on this revision.

### Water and lava surfaces

- Applies to: Sports boat placement, afloat sensing and dock height.
- Rule: The buoyant liquid list includes still and flowing water and lava. `SPORTSBOAT_PROFILE.placement.surfaces` accepts water, lava and a dry top face, with profile clearance. Block interactions resolve the bed or adjacent shore liquid to its top cell; the item-use view ray includes liquids, accepts lava only for the sports boat, and uses `WATER_RAY_DISTANCE`. The drive combines `ctx.waterAt` with optional `ctx.lavaAt` for depth, below-feet sensing and `holdHeight`, using the same motion limits on both liquids.
- Agreement: Proposed
- Basis: [0150](../adr/0150-run-the-sports-boat-on-lava.md) Decision, "Add lava and flowing lava to the sports boat's buoyant liquids. Sense either water or lava for its afloat drive and dock hold height, using the existing water motion settings."
- Implementation: `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `src/domain/vehicle/kinds/sportsboat/profile.ts`, `src/domain/vehicle/kinds/sportsboat/drive.ts`, `src/domain/vehicle/kinds/sportsboat/deck.ts`, `src/infrastructure/vehicle/bedrock/handlers/placement.ts` (`WATER_RAY_DISTANCE`), `src/application/vehicle/placeVehicle.ts`
- Verification: `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "drives and docks on lava with the same surface sensing as water"; `tests/packs/sportsboat.test.ts` "floats with minecraft:buoyant, gravity on and no waves" checks the liquid list. `src/test-pack/scenarios/sportsboat.ts` `boat_lava` checks hull validity, displacement and draft, not real seated riders or lava docking. Not verified: manual B1-B2 and B22-B24; their result cells are empty.

### Seated rider fire protection

- Applies to: Sports boat riders and occupied boat deck seats, on any surface.
- Rule: The hull and shared deck-seat entity have `minecraft:fire_immune`. Every successful sports boat tick collects seated boat players and occupied deck-seat players for `RiderEffects.protectFromFire`. The Bedrock adapter gives each player fire resistance for two ticks without particles and calls `extinguishFire(false)`. Leaving the seat stops refreshes; a standing deck player receives no protection from this mechanism.
- Agreement: Proposed
- Basis: [0150](../adr/0150-run-the-sports-boat-on-lava.md) Decision, "Make the hull and its dock seats fire immune. Refresh fire resistance and extinguish fire every tick for seated boat and dock-seat players. The effect lasts two ticks, so it ends shortly after dismounting."
- Implementation: `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `packs/yasu_ride_bp/entities/yasu_ride/deck_seat.se.json`, `src/application/vehicle/driveVehicles.ts`, `src/application/vehicle/riderEffects.ts`, `src/infrastructure/vehicle/bedrock/bedrockVehicleWorld.ts` (`protectFromFire`)
- Verification: `tests/application/vehicle/driveVehicles.test.ts` "protects sports boat riders and occupied deck seats from fire each tick" checks requested effects; `tests/packs/entityComponents.test.ts` checks deck-seat fire immunity. Not verified: actual damage, flames, effect expiry after dismount, or all four players on lava; `boat_lava` has no real riders and manual B23-B24 remain empty.

### Beached reverse-only motion

- Applies to: Undocked boat when neither supported liquid sensing path says afloat.
- Rule: `beachedInput` clamps positive throttle to zero, keeps reverse throttle and steering, and disables creep and the handbrake. `stepMotion` uses the boat's `maxReverse` and `reverseAccel`, and an obstacle callback that always returns zero, so the scripted ground motion requests no step-up. Forward drive cannot propel it inland; reversing on flat land has no distance limit. Ground versus air friction follows the actual `onGround` snapshot.
- Agreement: Accepted
- Basis: [0080](../adr/0080-beached-sports-boat-can-reverse.md) Decision, "A sports boat that is not afloat"; [0080](../adr/0080-beached-sports-boat-can-reverse.md) Decision, "It still never steps up a block, so a one-block bank stops it in either direction"
- Implementation: `src/domain/vehicle/kinds/sportsboat/drive.ts` (`beachedInput`, `stepHull`), `src/domain/vehicle/kinds/sportsboat/profile.ts`, `src/domain/vehicle/motion/motion.ts`
- Verification: `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "beached, never gains forward speed and never passes the reverse limit, whatever the input", "beached with the stick pulled back, reverses within the reverse limit and reaches it within 30 ticks at full reverse", "beached and reversing, turns the other way from the stick by the profile's turnRate". Not verified: actual land speed, piston displacement, draining water, or the asset's engine auto-step behavior; manual B2/B4 have no result.

### Bow rise and signed roll

- Applies to: Undocked sports boat attitude; dock entry levels the hull.
- Rule: `stepTrim` targets `SPORTSBOAT_ATTITUDE.maxTrim` times the forward-speed gain divided by the injected acceleration limit, clamped to the unit interval only while afloat. It approaches the target with `trimRiseRate` and `trimSettleRate`; slowing, reversing, holding speed and being beached target level. `stepRoll` targets `maxRoll` times clamped heading change over turn rate and clamped signed speed over maximum speed. Its sign follows speed times yaw rate, so the same stick leans to the same side forward and in reverse. It approaches by `rollRate`, and targets level aground. Non-finite scale factors target level. Dock entry clears both angles. Synced values send changes and support a resend after failure; the always-on client attitude animation rotates `root` by minus trim on x and minus roll on z, about its generated aft waterline pivot.
- Agreement: Accepted
- Basis: [0059](../adr/0059-sports-boat-wake-trim-and-roll.md) Decision, "The first tick always sends both, so a rebuilt vehicle clears what the entity kept from before `/reload`, as the SUV does with its bank"; [0061](../adr/0061-lift-the-bow-and-roll-further.md) Decision, "The attitude animation turns `root` by minus `trim` on x, so the bow lifts while the boat gains speed."; [0079](../adr/0079-roll-by-signed-speed.md) Decision, "Afloat, the roll target is `clamp(heading change / turnRate, -1, 1) * clamp(speed / maxSpeed, -1, 1) * maxRoll`, with the signed speed."; [0085](../adr/0085-halve-the-sports-boat-bow-rise.md) Decision, "The rates halve with it"
- Implementation: `src/domain/vehicle/kinds/sportsboat/attitude.ts`, `src/domain/vehicle/kinds/sportsboat/spec.ts`, `src/domain/vehicle/kinds/sportsboat/drive.ts`, `src/domain/vehicle/kinds/sportsboat/entity.ts`, `packs/yasu_ride_rp/animations/yasu_ride/sportsboat.anim.json`, `packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json`
- Verification: `tests/domain/vehicle/kinds/sportsboat/attitude.test.ts` "never rises while holding speed, slowing, reversing, or aground", "flipping the sign of the speed flips the roll"; `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "sends trim and roll only when they change", "restores a docked boat at its first location without dock or attitude commands"; `tests/packs/sportsboat.test.ts` "turns the root bone by minus the trim on x and minus the roll on z in one always-on animation". Not verified: current owner assessment of attitude; 0061 records an earlier live sign and roll check, not a new check at this revision.

### Jet wake

- Applies to: Ridden sports boat above the client wake speed gate.
- Rule: The client runs `animation.yasu_ride.sportsboat.wake` when `query.has_rider && query.ground_speed > 2`, with the repeat period defined by its `animation_length`. It emits `jet_bubbles` and `jet_foam` at the `jet_left` and `jet_right` locators behind the stern at the rest water line, aligned laterally with the nozzle centerlines. The world-space particles use the vanilla atlas and their own particle definitions for lifetime, rise, size and fade. The gate tests rider presence and speed only, including when reversing or externally pushed; it does not test water versus lava.
- Agreement: Accepted
- Basis: [0059](../adr/0059-sports-boat-wake-trim-and-roll.md) Decision, "`animation.yasu_ride.sportsboat.wake` runs while `query.has_rider && query.ground_speed > 2`"
- Implementation: `packs/yasu_ride_rp/entity/yasu_ride/sportsboat.ce.json`, `packs/yasu_ride_rp/animations/yasu_ride/sportsboat.anim.json`, `packs/yasu_ride_rp/particles/yasu_ride/jet_bubbles.particle.json`, `packs/yasu_ride_rp/particles/yasu_ride/jet_foam.particle.json`, `packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json`
- Verification: `tests/packs/sportsboatModel.test.ts` checks the wake gate, both particle bindings, and the locator clearance and water line in all three geometry passes. In game-frame pixels the swim platform reaches z = 60.535, aft of the transom at about z = 49.7. The reference nozzle centers are at x = ±4.75, y = 4.8 and z about 48.2-49.2. The former locators at y = 3, z = 58 were under the platform, 4.2 pixels below the rest water line. The new locators retain x = ±4.75, set y = 7.2 (`deckDraft * 16`), and round 60.535 plus the 3.2-pixel foam emitter radius up to z = 64 so the emitter clears the stern. The appearance of the wake still needs a device check.

### Stopped hold and departure

- Applies to: Sports boat with no raw driver input, afloat and sufficiently still.
- Rule: After `DOCK.ticks` consecutive afloat ticks with raw input absent and absolute internal speed below `SPEC.stoppedSpeed`, the drive attempts a hold. `holdHeight` scans `WATER_OFFSETS` from highest to lowest and uses the first matching liquid cell's top minus `SPORTSBOAT_SPEC.deckDraft`; a dry scan postpones docking. Hold x/z and yaw come from the docking pose. The dock event disables collision and gravity; undock restores a full physics component. The adapter holds the same pose and clears velocity every tick. A stick magnitude above `DOCK.stick` on either driver axis undocks, requests deck boarding, and drives in that tick. A restored dock takes its current entity pose and heading. Passenger deck input alone does not depart; driver selection and deck-to-boat seat preservation are in [Seats and driver selection](seats-and-driver.md).
- Agreement: Accepted
- Basis: [0063](../adr/0063-walk-on-a-stopped-sports-boat.md) Decision, "While docked, the boat gets no impulse, and the script teleports it to the hold pose and clears its velocity every tick."; [0064](../adr/0064-dock-step.md) Decision, "A dock is present only while a drive holds its vehicle; a kind that never holds never returns one."
- Implementation: `src/domain/vehicle/kinds/sportsboat/drive.ts` (hold and departure rules), `src/domain/vehicle/kinds/sportsboat/deck.ts` (`holdHeight`), `src/domain/vehicle/motion/dock.ts` (`DOCK`, `Hold`, `heldStep`), `src/domain/vehicle/motion/dockEntity.ts` (`DockedResend`, dock and undock commands), `src/domain/vehicle/dock/dock.ts`, `src/application/vehicle/driveVehicles.ts`, `src/infrastructure/vehicle/bedrock/bedrockVehicleWorld.ts` (`holdAt`), `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`
- Verification: `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "returns a complete dock matching its hold on every tick", "resets the still count for any input, so a driver never docks", "undocks on either axis above the threshold and runs normal motion that same tick", "restores a docked boat at its first location without dock or attitude commands". `boat_dock` passed, and the hold probe measured a draft of 0.450 blocks on every tick for 200 ticks, matching `deckDraft` (dev BDS, flat world, 2026-12-08 (#2631)). Not verified: owner deck playtest B9-B15 or restart behavior on a device.

### Walkable deck cells and deck seats

- Applies to: Docked sports boat.
- Rule: `DECK.parts` is specified once in model pixels through `deckPart`, with values hand-derived and rounded from `tools/sportsboat_deck.py`. The cockpit, walk-through and bow have (half width, minimum z, maximum z, floor) of (17.5, -40, 10, 12), (4.8, 10, 24, 12) and (13, 24, 45, 13) pixels respectively. The swim platform has no walkable rectangle. Each height includes 0.3 pixels of teak, and `tests/packs/sportsboatDeck.test.ts` spot-checks the rectangles against the shipped geometry. `floorCells` rotates cell centers into boat-local coordinates and covers centers inside any `DECK.parts` rectangle grown by `DECK.margin`. The highest overlapping part sets the surface. It floors the world top to a block row and rounds the fractional height to pixels, clamped by `PIXELS_PER_BLOCK`. `Dock<DeckBlock>.cells` requests invisible `deck_floor` permutations at those heights. `DeckBlock` is a shared descriptor in `src/domain/vehicle/dock/floor.ts`. `DockBlocks` places only into air or headlight light, persists the cells in `DECK_CELLS_PROPERTY`, preserves foreign replacements, and clears owned cells on departure or removal with retries for unloaded cells. Deck-seat spots follow the profile seat positions on the ground plane. Their y is the hold y plus `deckSeatRise(SPORTSBOAT_SPEC.seatHeight)`, which subtracts the shared entity's `DECK_SEAT_HEIGHT` in hundredths of a block. The aggregate suppresses spots for occupied boat seats. `DeckSeats` saves seat IDs and ownership for restore, replaces missing seats, and removes seats when no longer wanted. A deck seat whose spawn or teleport fails in an unloaded chunk is skipped for retry on the next tick, and the rest of the vehicle's tick still runs. There is no added safety rim; walking off the cell edge is possible.
- Agreement: Accepted
- Basis: [0063](../adr/0063-walk-on-a-stopped-sports-boat.md) Decision, "A cell is covered when its center lies within a part grown by `DECK.margin = 0.3` blocks on every side"; [0064](../adr/0064-dock-step.md) Decision, "The aggregate still blanks `dock.seats[i]` while seat i has a rider, and still masks that seat's deck input."
- Implementation: `src/domain/vehicle/kinds/sportsboat/deck.ts` (`DECK`, `deckPart`, `floorCells`), `src/domain/shared/units.ts`, `src/domain/vehicle/kinds/sportsboat/drive.ts` (`dockAt`), `src/domain/vehicle/seats.ts` (`deckSeatRise`), `src/domain/vehicle/vehicle.ts`, `src/infrastructure/vehicle/bedrock/dockBlocks.ts`, `src/infrastructure/vehicle/bedrock/deckSeats.ts`, `src/infrastructure/shared/laidCells.ts`, `packs/yasu_ride_bp/blocks/yasu_ride/deck_floor.block.json`
- Verification: `tests/packs/sportsboatDeck.test.ts` "matches sampled deck points to the shipped model geometry" checks sampled points only: a surface within 0.5 pixels, or the point just below the floor inside a model cube, including points inside the walk-through bulkhead; `tests/domain/vehicle/kinds/sportsboat/deck.test.ts` "converts pixel rectangles to block coordinates and adds the teak surface", "covers exactly the cell centers within a deck part grown by the margin", "rounds the highest covering surface to a collision height of 1 to 16 pixels"; `tests/domain/vehicle/kinds/sportsboat/drive.test.ts` "places docked deck seats at the hold height plus the boat's seat rise"; `tests/infrastructure/vehicle/bedrock/dockBlocks.test.ts` "only places in air or light, saves only placed cells and preserves replacement blocks"; `tests/infrastructure/vehicle/bedrock/deckSeats.test.ts` "restores seat ownership, replaces missing seats, moves drifted seats and clears on removal", "skips a deck seat spot in an unloaded chunk without throwing, keeps the other seats, and spawns it once it loads", "keeps a drifted deck seat when teleport fails and moves it on the next tick", "saves a spawned deck seat id when setting its rotation fails". The samples can miss an incorrect walk-through floor or width, a missing walk-through rectangle, a floor set too low over solid hull, or narrowed rectangles. The deck probe (dev BDS, flat world, 2026-12-08 (#2631)) sampled 168 points per yaw at 0 and 37 degrees on a 0.25-block grid across the cockpit, helm aisle and bow. A world-aligned 0.6 x 0.6-block player footprint always overlapped the floor. Maximum support was 0.056 blocks above the teak beside the 1-pixel bow rise, within the 0.1-block limit. Single-point samples missed the floor at 5 edge points at yaw 0 and 13 at yaw 37, all in columns centered outside the rectangles expanded by `DECK.margin`. Armor stands dropped from 1.5 blocks above nine deck points had footing at both yaws and settled 0.006 blocks below the teak, except at the yaw-37 aisle where the adjacent floor held the stand 0.056 blocks above it. An armor stand dropped on the swim platform at local z = -3.3 fell into the water beyond the walkable deck. Not verified: real walking, clicking deck seats through boat hitboxes, and falling from a departing deck (manual B9-B17).

### Deck hit protection and repair

- Applies to: Boat hits from its stopped deck and player breaks of owned dock blocks.
- Rule: `standsOnDeck` tests cells intersecting the player's footprint at feet level and just below it. The hit handler passes that result to the hit use case: hits from a deck do not count toward boat pickup, while dye painting still runs. `registerDockGuard` cancels a player break only when the cell has a dock owner and its live type matches the laid type. `CellLayer` rechecks laid blocks on the first lay after rebuild and every `DOCK_RECHECK_TICKS` lays; air or a headlight light replacing a deck cell is repaired in that lay. Foreign blocks are preserved; unloaded cells wait for a later check.
- Agreement: Accepted
- Basis: [0063](../adr/0063-walk-on-a-stopped-sports-boat.md) Decision, "Painting by hitting with a dye (0036) still works from the deck."; [0096](../adr/0096-keep-the-dock-blocks-whole.md) Decision, "A player's break of a block is cancelled when a vehicle's `DockBlocks` laid the cell and the block's live type is the block it laid there."
- Implementation: `src/infrastructure/vehicle/bedrock/deck.ts` (`standsOnDeck`), `src/infrastructure/vehicle/bedrock/handlers/hits.ts`, `src/application/vehicle/hitVehicle.ts`, `src/infrastructure/vehicle/bedrock/handlers/dockGuard.ts`, `src/infrastructure/shared/laidBlockGuard.ts`, `src/infrastructure/vehicle/bedrock/dockBlocks.ts` (`DOCK_RECHECK_TICKS`), `src/infrastructure/shared/laidCells.ts`
- Verification: `tests/infrastructure/vehicle/bedrock/dockBlocks.test.ts` "lays lost cells again on the check after DOCK_RECHECK_TICKS lays and leaves other blocks alone (ADR 0096)", "reads the saved cells on the first lay after a reload (ADR 0096)", "finds the owner of a laid cell only while the world holds the block it laid (ADR 0096)"; `tests/infrastructure/vehicle/bedrock/deck.test.ts` covers footing. Not verified: cancelled-break client display in Creative on PC/mobile or deck-edge tapping (0096 Consequences and manual B12).

### Four rider positions

- Applies to: Drawn seats, the boat rideable and its seat probe.
- Rule: In rideable coordinates (x, z), the helm and front passenger sit at (-0.6125, 0.0625) and (0.6125, 0.0625). The two rear positions are (-0.6, -1.8) and (0.6, -1.8). All four seats are 0.61 blocks above the entity origin. The profile, boat entity and seat probe use the same layout. See [Seats and driver selection](seats-and-driver.md) for boarding and seat choice.
- Agreement: Proposed
- Basis: [0264](../adr/0264-sports-boat-plate-model.md) Decision.
- Implementation: `tools/sportsboat_seats.py`, `packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json`, `src/domain/vehicle/kinds/sportsboat/profile.ts`, `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `packs/yasu_ride_test_bp/entities/yasu_ride_test/boat_seat_probe.se.json`
- Verification: `tests/packs/sportsboat.test.ts` "matches every boat and probe seat to the domain seat layout and height". Not verified: knee clearance, driver sightline and passenger fit on PC and mobile (#2631).

### Drive prompt on the driver deck seat

- Applies to: New sports boat deck seat at `DRIVER_SEAT`.
- Rule: `dockAt` marks only the driver spot with `driver: true`; `DeckSeats.keep` triggers `yasu_ride:driver` once when spawning a marked seat. The entity event adds a component group containing a complete rideable component that changes only its interaction text to `action.interact.yasu_ride.drive`. Passenger deck seats and camper seats keep `action.interact.yasu_ride.sit`. English and Japanese translations exist. The group stays until the entity is removed. The main boat's own rideable also uses the Drive key.
- Agreement: Accepted
- Basis: [0177](../adr/0177-drive-text-on-the-sports-boat-driver-deck-seat.md) Decision, "Only the sports boat's driver deck seat (index `DRIVER_SEAT`) reads "Drive". The camper, the SUV and the passenger deck seats keep "Sit"."
- Implementation: `src/domain/vehicle/kinds/sportsboat/drive.ts` (`dockAt`), `src/infrastructure/vehicle/bedrock/deckSeats.ts` (`keep`), `packs/yasu_ride_bp/entities/yasu_ride/deck_seat.se.json`, `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `packs/yasu_ride_rp/texts/en_US.lang`, `packs/yasu_ride_rp/texts/ja_JP.lang`
- Verification: `tests/infrastructure/vehicle/bedrock/deckSeats.test.ts` "triggers the driver event once on each newly spawned driver seat only (ADR 0177)"; `tests/packs/deckSeat.test.ts` "gives only the driver seat the Drive text through a group that replaces just interact_text (ADR 0177)". Not verified: Bedrock honoring the component override, translated touch labels, and PC prompt; manual B16 is empty and B54 is unverified.

### Plate model and render passes

- Applies to: The hull, cockpit, bow lounge, swim platform, windshield, tower, canopy, seats, helm and headlamps.
- Rule: The 7.56-block boat uses textured plates with alpha-cut outlines. Fixed art and dyeable faces have separate UV layouts. The fixed pass uses the 944 x 518 atlas and blends glass only on the windshield bone. The paint pass uses a 512 x 256 atlas per stored colour. The sixteen variant slots use fifteen distinct colour PNGs because the default and black share one. Every paint uses uniform MER [0, 0, 16]. The two bow headlamps appear in the fixed pass when off and the emissive pass when on. Only opaque lens texels sampled by the headlamp faces are emissive. All three passes share the root and body hierarchy, lamp and windshield bones and aft jet locators. The monitor follows the fixed helm display. The boat has no rear-view mirror.
- Agreement: Proposed
- Basis: [0264](../adr/0264-sports-boat-plate-model.md) Decision.
- Implementation: `tools/gen_sportsboat.py`, `tools/sportsboat_model.py`, `tools/sportsboat_export.py`, `tools/sportsboat_hull.py`, `tools/sportsboat_deck.py`, `tools/sportsboat_top.py`, `tools/sportsboat_seats.py`, `tools/sportsboat_helm.py`, `packs/yasu_ride_rp/entity/yasu_ride/sportsboat.ce.json`, `packs/yasu_ride_rp/render_controllers/yasu_ride/sportsboat.rc.json`.
- Verification: `tests/packs/sportsboatModel.test.ts` checks controller order, paint bindings, glass, the driver-facing display, named compound assemblies, jet locator clearance at the water line and the 1,600-cube ceiling across the three hull passes. `tests/packs/vehicleMonitors.test.ts` checks the separate monitor overlay. Not verified: hull silhouette at speed, glass transparency, paint and headlamp appearance, monitor readability or alignment with mounted riders on devices.

## Open issues

- ADR 0059 says positive trim rotates root x positively, uses its original attitude limits/rates, and sends both angles on the first tick; the implementation uses negative root x, the later `SPORTSBOAT_ATTITUDE` limits/rates and signed-speed roll, and a restored held boat returns before initial attitude synchronization (`packs/yasu_ride_rp/animations/yasu_ride/sportsboat.anim.json`, `src/domain/vehicle/kinds/sportsboat/attitude.ts`, `src/domain/vehicle/kinds/sportsboat/drive.ts`); the ADR needs an edit or a superseding ADR. 0061, 0079 and 0085 replace the signs and tuning; the restored-held exception remains unstated there.
- ADR 0061 says to retain the original maximum trim and rates; the implementation reads the halved trim values from `SPORTSBOAT_SPEC` (`src/domain/vehicle/kinds/sportsboat/spec.ts`); the ADR needs an edit or a superseding ADR. 0085 already supersedes this part; only the surviving negative-x animation and roll change contribute rules.
- ADR 0080 says the boat never steps up a block; the implementation disables scripted step-up with a zero obstacle callback but also configures a nonzero `minecraft:variable_max_auto_step` in the entity (`src/domain/vehicle/kinds/sportsboat/drive.ts`, `packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`); the ADR needs an edit or a superseding ADR clarifying the engine setting. No device evidence here establishes whether that setting can contradict the intended bank stop.
- ADR 0064 says a `Dock` has `floor: readonly FloorCell[]` and `seats: readonly (Vec3 | undefined)[]` in `src/domain/vehicle/dock.ts`; the implementation has generic `cells: readonly DockCell<B>[]` and `DeckSeatSpot` entries, including the optional driver flag, in `src/domain/vehicle/dock/dock.ts` (`src/domain/vehicle/dock/dock.ts`, `src/domain/vehicle/dock/floor.ts`); the ADR needs an edit or a superseding ADR. The grouping still applies.
- ADR 0177 says the afloat boat Ride button is unchanged; the implementation uses `action.interact.yasu_ride.drive` on the main boat as well as the driver deck seat (`packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json`, `packs/yasu_ride_bp/entities/yasu_ride/deck_seat.se.json`); the ADR needs an edit or a superseding ADR. Whether Bedrock displays the deck-seat override is still unverified.
- Not verified in part 15 (#2631). Dismounting from each seat next to a dock, boarding all four seats by aim, rider fit and helm sightline, and the appearance of the wake still need the owner's device check. Players who step onto the swim platform while boarding a docked boat fall into the water because it is outside the walkable deck plan ([ADR 0063](../adr/0063-walk-on-a-stopped-sports-boat.md)), and the owner's device check will determine whether to add it.
