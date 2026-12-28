# Architecture Decision Records

This directory records design decisions and the reasons behind them, using Michael Nygard's Context, Decision, and Consequences sections. Structured metadata records agreement and outgoing relations; `pnpm run docs` writes the inverse relations into each older ADR's metadata and lists whole supersessions in the index. Status states agreement only. Update existing ADR text, including Accepted Decisions, to reflect the current specification; Git preserves earlier revisions. When a distinct decision warrants a separate ADR, record any supersession or extension as an outgoing relation on the newer ADR. Never edit the index by hand; run `pnpm run docs`.

<!-- biome-ignore format: Generated ADR index uses unpadded columns. -->
<!-- adr-index:start -->
| No. | Decision | Status |
| --- | --- | --- |
| [0001](0001-bedrock-addon-with-stable-script-api.md) | Build a Bedrock add-on and use only the stable Script API | Accepted |
| [0002](0002-script-driven-vehicle-movement.md) | Drive vehicles by setting their velocity from the script | Accepted |
| [0003](0003-friction-compensation-and-axis-wall-detection.md) | Estimate and compensate for ground friction, and detect wall collisions per axis | Accepted |
| [0004](0004-two-block-step-up-by-look-ahead.md) | Climb two-block steps by looking ahead in the script | Accepted |
| [0005](0005-touch-throttle-compensation.md) | Compensate the throttle from the mobile joystick | Accepted; superseded by [0018](0018-sideways-stick-creeps-forward.md) |
| [0006](0006-ram-damage-and-occupant-protection.md) | Ram damage detection, and always protecting occupants | Accepted |
| [0007](0007-seats-and-driver.md) | Seats and choosing the driver | Accepted; superseded by [0019](0019-passengers-move-up-to-the-driver-seat.md) |
| [0008](0008-vehicle-item-and-breaking.md) | Placing and picking up vehicles | Accepted |
| [0009](0009-vehicle-model-conventions.md) | Vehicle model conventions, and accepting a square collision box | Accepted |
| [0010](0010-testing-strategy.md) | Testing strategy | Accepted |
| [0011](0011-dev-server-docker-raknet.md) | Run the development server as BDS in Docker with raknet | Accepted; superseded by [0015](0015-dev-server-docker-nethernet.md) |
| [0012](0012-ddd-layered-architecture.md) | Split the code into domain, application, and infrastructure layers | Accepted |
| [0013](0013-dependency-updates-with-renovate.md) | Keep dependencies up to date with Renovate | Accepted |
| [0014](0014-opt-in-nethernet-dev-server.md) | Offer NetherNet on the dev server as an opt-in transport | Accepted; superseded by [0015](0015-dev-server-docker-nethernet.md) |
| [0015](0015-dev-server-docker-nethernet.md) | Run the development server as BDS in Docker with NetherNet | Accepted |
| [0016](0016-readme-preview-rendered-from-model.md) | Render the README preview from the model files | Accepted; superseded by [0027](0027-readme-previews-in-three-poses.md) |
| [0017](0017-repaint-vehicles-with-dye.md) | Repaint vehicles with dye | Accepted; superseded by [0031](0031-repaint-with-all-sixteen-dyes.md) |
| [0018](0018-sideways-stick-creeps-forward.md) | Treat a sideways stick as a slow forward turn | Accepted |
| [0019](0019-passengers-move-up-to-the-driver-seat.md) | Passengers move up to the driver seat | Accepted |
| [0020](0020-headlights.md) | Headlights that light up the road | Accepted |
| [0021](0021-flight-mode.md) | Flight mode: toggle with a double tap, climb with the view pitch, and switch gravity with a component group | Accepted |
| [0022](0022-fold-wheels-and-glow-in-flight.md) | Fold the wheels and light their undersides in flight | Accepted |
| [0023](0023-starter-vehicle-on-first-join.md) | Give each player a vehicle item on their first join | Accepted; superseded by [0271](0271-hand-out-rides-and-tools-from-a-toolbox.md) |
| [0024](0024-item-use-on-mobile-and-longer-headlights.md) | Make the vehicle item and the headlight switch work on mobile, and light the road three times farther | Accepted |
| [0025](0025-jump-on-touch-and-a-sticky-driver.md) | Keep a touch rider's Jump from dismounting them, and keep the driver while they ride | Accepted |
| [0026](0026-bank-into-turns-in-flight.md) | Bank into turns in flight | Accepted |
| [0027](0027-readme-previews-in-three-poses.md) | Render the README previews in three poses | Accepted |
| [0028](0028-third-person-camera-in-flight.md) | Switch riders to the third-person camera in flight | Accepted |
| [0029](0029-raise-the-seats.md) | Raise the seats so riders' legs stay inside the body | Accepted |
| [0030](0030-engine-and-hover-sounds.md) | Engine and hover sounds from client animations, stepped by speed | Accepted |
| [0031](0031-repaint-with-all-sixteen-dyes.md) | Repaint vehicles with all sixteen dyes | Accepted |
| [0032](0032-climb-with-jump-and-sink-with-the-stick.md) | Climb with held Jump and sink with the stick pulled back | Accepted |
| [0033](0033-lower-the-wheels-before-touchdown.md) | Lower the wheels before touchdown | Accepted |
| [0034](0034-touch-down-from-flight.md) | Return to the ground when a flying vehicle sinks onto it | Accepted |
| [0035](0035-jump-one-block-steps-in-the-script.md) | Jump one-block steps in the script, and skip blocks without a collision box | Accepted |
| [0036](0036-paint-by-hitting-with-a-dye.md) | Paint by hitting with a dye, and get in by interacting | Accepted |
| [0037](0037-one-dye-per-repaint-within-a-tick.md) | Use one dye per repaint within a tick | Accepted |
| [0038](0038-keep-at-most-ten-vehicles-in-a-world.md) | Keep at most ten vehicles in a world | Accepted; superseded by [0066](0066-limit-vehicles-per-player-and-kind.md) |
| [0039](0039-vehicle-forms.md) | Vehicle forms | Accepted |
| [0040](0040-submarine.md) | Submarine form | Accepted |
| [0041](0041-sonar-sound-under-water.md) | Sonar sound under water | Accepted |
| [0042](0042-bronze-four-blade-propellers.md) | Bronze four-blade propellers | Accepted |
| [0043](0043-wheel-arms.md) | Wheel arms in flight and under water | Accepted |
| [0044](0044-bank-under-water.md) | Bank into turns under water | Accepted |
| [0045](0045-submarine-preview.md) | Add a submarine pose to the README previews | Accepted |
| [0046](0046-organize-each-layer-by-feature.md) | Organize each layer by feature | Accepted |
| [0047](0047-rename-to-yasuflatland-ride.md) | Rename to Yasuflatland Ride | Accepted |
| [0048](0048-mutation-testing-and-unused-code-checks.md) | Mutation testing with Stryker, and unused code checks with knip | Accepted |
| [0049](0049-pack-icons-rendered-from-model.md) | Render pack icons from the hovering SUV model | Accepted |
| [0050](0050-vehicle-kinds-and-per-kind-profiles.md) | Vehicle kinds and per-kind profiles | Accepted |
| [0051](0051-sports-boat.md) | Sports boat | Accepted |
| [0052](0052-retry-camera-switches-and-break-seat-ties-low.md) | Retry camera switches in both directions, and break seat ties toward the lower index | Accepted |
| [0053](0053-estimate-buoyant-boat-water-drag.md) | Estimate the buoyant boat's water drag | Accepted |
| [0054](0054-shard-in-game-tests-in-ci.md) | Shard the in-game tests across four CI jobs and run model:check beside the unit tests | Accepted |
| [0055](0055-kind-neutral-vehicle-core.md) | Kind-neutral vehicle core | Accepted |
| [0056](0056-sports-boat-previews.md) | Render README previews of the sports boat | Accepted |
| [0057](0057-skip-model-check-when-inputs-unchanged.md) | Skip model:check on pull requests that leave the renderer's files alone | Accepted |
| [0058](0058-refine-the-sports-boat-interior.md) | Refine the sports boat interior from reference photos | Accepted |
| [0059](0059-sports-boat-wake-trim-and-roll.md) | Sports boat wake, bow rise, and roll | Accepted |
| [0060](0060-sports-boat-engine-sound.md) | Sports boat engine sound | Accepted |
| [0061](0061-lift-the-bow-and-roll-further.md) | Lift the sports boat bow the right way and roll it further | Accepted |
| [0062](0062-fresh-dev-pack-version-on-every-start.md) | Serve the dev BDS's packs under a fresh dev-only version on every start | Accepted |
| [0063](0063-walk-on-a-stopped-sports-boat.md) | Walk on a stopped sports boat | Accepted |
| [0064](0064-dock-step.md) | Group the hold, floor, and deck seats into an optional dock | Accepted |
| [0065](0065-check-import-rules-with-dependency-cruiser.md) | Check the import rules with dependency-cruiser | Accepted |
| [0066](0066-limit-vehicles-per-player-and-kind.md) | Limit vehicles per player and per kind | Accepted |
| [0067](0067-camper.md) | Camper | Accepted |
| [0068](0068-park-the-camper-with-room-blocks.md) | Park the camper with room blocks | Accepted |
| [0069](0069-camper-right-hand-drive.md) | Seat the camper's driver on the right like the SUV | Accepted |
| [0070](0070-raise-the-camper-front-seats.md) | Raise the camper's front seats | Accepted |
| [0071](0071-pull-the-camper-chase-camera-back.md) | Pull the camper's chase camera back | Accepted |
| [0072](0072-keep-motion-behind-the-kinds.md) | Keep motion/ behind the kinds | Accepted |
| [0073](0073-hover-sound-on-a-riderless-vehicle.md) | Keep the hover sound on a riderless vehicle until its wheels come down | Accepted |
| [0074](0074-light-braking-at-least-coasting.md) | Light braking is never weaker than coasting | Accepted |
| [0075](0075-name-the-medium-step-after-the-medium.md) | Name the shared medium step after the medium | Accepted |
| [0076](0076-per-kind-default-paint.md) | Each kind names its default paint; a dye matching it does nothing | Accepted |
| [0077](0077-never-reverse-the-internal-speed-on-a-wall-hit.md) | Never reverse the internal speed on a wall hit | Accepted |
| [0078](0078-wait-for-a-passenger-before-landing.md) | Wait for a passenger to move up before landing a driverless flying vehicle | Accepted |
| [0079](0079-roll-by-signed-speed.md) | Roll the sports boat by its signed speed | Accepted |
| [0080](0080-beached-sports-boat-can-reverse.md) | A beached sports boat can only reverse | Accepted |
| [0081](0081-slide-along-walls.md) | Slide along walls | Accepted |
| [0082](0082-learn-strongly-slowing-surfaces.md) | Learn strongly slowing surfaces | Accepted |
| [0083](0083-ram-targets-are-a-core-sensor.md) | Ram targets are a core-only sensor | Accepted |
| [0084](0084-camper-hitbox-spans-the-bumper.md) | The camper hitbox spans the whole front bumper | Accepted |
| [0085](0085-halve-the-sports-boat-bow-rise.md) | Halve the sports boat bow rise | Accepted |
| [0086](0086-camper-hints-near-the-bumper-and-the-parked-driver-seat.md) | Show camper hints near the bumper and the parked driver's seat | Accepted |
| [0087](0087-sports-boat-spec-table.md) | Keep the sports boat tuning in one spec table | Accepted |
| [0088](0088-keep-the-in-game-test-fixtures-out-of-mutation.md) | Keep the in-game test fixtures out of mutation testing | Accepted |
| [0089](0089-per-kind-control-mapping.md) | Each kind maps the stick to handbrake and creep | Accepted |
| [0090](0090-group-the-vehicle-core-by-subcontext.md) | Group the vehicle core by subcontext | Accepted |
| [0091](0091-alpha-blend-only-the-camper-glass.md) | Alpha-blend only the camper glass | Accepted |
| [0092](0092-a-bed-in-the-parked-camper.md) | A bed in the parked camper | Accepted |
| [0093](0093-decorate-the-parked-camper.md) | Decorate the parked camper | Accepted |
| [0094](0094-the-camper-shower-toilet-door-and-shower.md) | The camper's shower-toilet door and shower | Accepted |
| [0095](0095-sit-on-the-camper-toilet-while-parked.md) | Sit on the camper toilet while parked | Accepted |
| [0096](0096-keep-the-dock-blocks-whole.md) | Keep a parked vehicle's dock blocks whole | Accepted |
| [0097](0097-press-the-camper-furniture-to-place-decor.md) | Press the camper furniture to place decor | Accepted |
| [0098](0098-a-block-for-the-camper-shower-toilet.md) | A block for the camper's shower-toilet | Accepted |
| [0099](0099-hang-the-camper-planter-inside-its-cell.md) | Hang the camper planter inside its cell | Accepted |
| [0100](0100-swap-the-camper-stove-and-sink.md) | Swap the camper stove and sink | Accepted |
| [0101](0101-give-invisible-blocks-a-hidden-cube.md) | Give invisible blocks a hidden cube | Accepted |
| [0102](0102-lift-the-hanging-planter-from-its-cell-bottom.md) | Lift the hanging planter from its cell bottom | Accepted |
| [0103](0103-raise-the-camper-wall-cabinet-to-the-ceiling.md) | Raise the camper wall cabinet to the ceiling | Accepted |
| [0104](0104-refuse-a-press-on-a-taken-seat.md) | Refuse a press on a taken seat | Accepted |
| [0105](0105-toggle-a-camper-door-once-per-swing.md) | Toggle a camper door once per swing | Accepted |
| [0106](0106-raise-the-camper-dashboard-to-the-windshield.md) | Raise the camper dashboard to the windshield | Accepted |
| [0107](0107-stand-stove-gear-on-a-burner.md) | Stand stove gear on a burner, and widen the standing decor box | Accepted |
| [0108](0108-two-items-on-each-shelf-board-and-the-table.md) | Two items on each shelf board and on the table | Accepted |
| [0109](0109-stand-up-inside-the-parked-camper.md) | Stand up inside the parked camper | Accepted |
| [0110](0110-pick-decor-slots-along-the-line-of-sight.md) | Pick decor slots along the line of sight | Accepted |
| [0111](0111-correct-the-inverted-face-location-height.md) | Correct the inverted face location height | Accepted |
| [0112](0112-one-burner-on-the-camper-stove.md) | One burner on the camper stove | Accepted |
| [0113](0113-a-window-over-the-camper-counter.md) | A window over the camper counter | Accepted |
| [0114](0114-open-the-camper-wall-cabinet.md) | Open the camper wall cabinet | Accepted |
| [0115](0115-camper-ceiling-lights.md) | Ceiling lights in the parked camper | Accepted |
| [0116](0116-a-bumper-stand-in-takes-the-camper-hits.md) | A bumper stand-in takes the camper's hits | Proposed |
| [0117](0117-move-the-suv-front-seats-back.md) | Move the SUV's front seats back | Accepted |
| [0118](0118-close-the-camper-shower-door-from-either-side.md) | Close the camper shower door from either side | Accepted |
| [0119](0119-park-the-camper-over-natural-ground.md) | Park the camper over natural ground, and lift its bumper stand-in out of it | Proposed |
| [0120](0120-choose-a-sports-boat-seat-by-aiming-at-it.md) | Choose a sports boat seat by aiming at it | Proposed |
| [0121](0121-doored-storage-in-the-camper.md) | Doored storage in the camper | Accepted |
| [0122](0122-a-low-chair-to-sit-on-outside-the-vehicles.md) | A low chair to sit on outside the vehicles | Proposed |
| [0123](0123-a-fridge-in-place-of-the-camper-shelf.md) | A fridge in place of the camper shelf | Proposed |
| [0124](0124-take-back-an-eviction-when-a-slot-frees.md) | Take back an eviction when a slot frees | Accepted |
| [0125](0125-forget-a-vehicle-removed-from-a-loaded-chunk.md) | Forget a vehicle removed from a loaded chunk | Accepted |
| [0126](0126-choose-a-new-driver-with-one-tick-of-motion.md) | Choose a new driver with one tick of motion | Accepted; superseded by [0223](0223-require-a-rider-list-slot-on-every-rider.md) |
| [0127](0127-resend-every-synced-entity-value-after-a-failed-send.md) | Resend every synced entity value after a failed send | Accepted |
| [0128](0128-settle-every-crews-seats-by-rider-list.md) | Settle every crew's seats by the rider list | Accepted |
| [0129](0129-share-room-primitives-between-features.md) | Share room primitives between features | Accepted |
| [0130](0130-a-tent-entity-whose-hits-land-on-its-blocks.md) | A tent entity whose hits land on its blocks | Proposed |
| [0131](0131-pitch-a-tent-in-the-camp.md) | Pitch a tent in the camp | Proposed |
| [0132](0132-open-and-close-each-tent-flap-alone.md) | Open and close each tent flap alone | Proposed |
| [0133](0133-sleep-on-the-tent-mattresses.md) | Sleep on the tent mattresses | Proposed |
| [0134](0134-switch-the-tent-lantern-with-the-headlight-switch.md) | Switch the tent lantern with the headlight switch | Proposed |
| [0135](0135-repaint-the-tent-with-dyes.md) | Repaint the tent with dyes | Proposed |
| [0136](0136-bulldozer.md) | Add the bulldozer kind | Proposed |
| [0137](0137-clear-block-columns-with-the-blade.md) | Clear block columns with the blade, keeping liquids, containers, and laid blocks | Proposed |
| [0138](0138-raise-and-lower-the-bulldozer-blade.md) | Raise and lower the bulldozer blade with a switch item | Proposed |
| [0139](0139-show-the-held-tool-on-the-cab-monitor.md) | Show the driver's held tool on the cab monitor | Proposed |
| [0140](0140-bulldozer-sounds.md) | Give the bulldozer its own engine, track, and blade hydraulic sounds | Proposed |
| [0141](0141-put-a-bulldozer-driver-out-beside-the-left-door.md) | Put a bulldozer driver out beside the left door | Proposed |
| [0142](0142-place-the-bulldozer-in-the-suvs-space.md) | Place the bulldozer in the SUV's space | Proposed |
| [0143](0143-place-the-camper-in-the-suvs-space.md) | Place the camper in the SUV's space | Proposed |
| [0144](0144-split-camping-gear-into-inside-and-outside-groups.md) | Split camping gear into inside and outside groups | Proposed |
| [0145](0145-move-camper-side-lamp-and-door-handle.md) | Move the camper's side lamp and door handle | Proposed |
| [0146](0146-wire-mesh-bulldozer-steps-and-a-camper-vent-cover.md) | Wire mesh bulldozer steps and a camper vent cover | Proposed |
| [0147](0147-light-the-lamps-with-a-pbr-emissive-layer.md) | Light the lamps with a PBR emissive layer | Accepted |
| [0148](0148-smooth-bulldozer-side-bevel.md) | Smooth the bulldozer side bevel | Proposed |
| [0149](0149-route-the-parked-camper-wheel-seat-to-headlights.md) | Route the parked camper's wheel seat to the headlights | Accepted |
| [0150](0150-run-the-sports-boat-on-lava.md) | Run the sports boat on lava | Proposed |
| [0151](0151-enclose-the-bulldozer-blade-supports.md) | Enclose the bulldozer blade supports | Proposed |
| [0152](0152-a-two-seat-folding-camp-table.md) | A two-seat folding camp table | Proposed |
| [0153](0153-a-polished-folding-fire-pit.md) | A polished folding fire pit | Proposed |
| [0154](0154-keep-camper-passengers-in-their-seats-on-departure.md) | Keep camper passengers in their seats on departure | Proposed |
| [0155](0155-cut-under-water-and-dig-a-shaft-when-rising.md) | Cut under water and dig a wide shaft when rising | Proposed |
| [0156](0156-resend-the-docked-property-after-a-failed-send.md) | Resend the docked property after a failed send | Proposed |
| [0157](0157-an-aluminium-rimmed-louvred-camper-vent-lid.md) | An aluminium-rimmed louvred camper vent lid | Proposed |
| [0158](0158-a-slanted-pane-sports-boat-windshield.md) | A slanted-pane sports boat windshield | Proposed |
| [0159](0159-a-pbr-rear-view-mirror-on-the-sports-boat.md) | A PBR rear-view mirror on the sports boat | Proposed |
| [0161](0161-smooth-sports-boat-hull-planking.md) | Sports boat hull shell | Proposed |
| [0162](0162-smooth-the-sports-boat-bows-inner-outline.md) | Smooth the sports boat bow's inner outline | Proposed |
| [0163](0163-a-glossy-clear-coat-sports-boat-hull.md) | A glossy clear-coat sports boat hull | Proposed |
| [0164](0164-long-sports-boat-bimini-panels.md) | Sports boat canopy | Proposed |
| [0165](0165-cylindrical-sports-boat-tower-speakers.md) | Sports boat tower speakers | Proposed |
| [0166](0166-tilted-two-axis-sports-boat-helm-assemblies.md) | Tilted two-axis assemblies on the sports boat helm | Proposed |
| [0167](0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) | Compound-rotation assemblies as a vehicle-neutral rule | Proposed |
| [0168](0168-a-dutch-oven-and-a-grill-for-the-fire-pit.md) | A Dutch oven and a grill for the fire pit | Proposed |
| [0169](0169-a-lantern-for-the-oil-lamp-and-a-noga-chair.md) | A Lantern for the Oil Lamp, no Lava Lamp, and a Noga Chair | Proposed |
| [0170](0170-measure-suv-side-view-proportions.md) | Measure SUV side-view proportions against a fixed wheel diameter | Proposed |
| [0171](0171-sports-boat-equipment-and-icebreaker-mode.md) | Sports Boat Equipment and icebreaker mode | Proposed |
| [0172](0172-smooth-sports-boat-headlight-lenses.md) | Smooth sports boat headlight lenses | Proposed |
| [0173](0173-remove-the-inside-lantern-and-add-the-gas-lantern.md) | Remove the inside Lantern and add the Gas Lantern | Proposed |
| [0174](0174-show-only-the-icebreaker-switch-in-the-equipment-group.md) | Show only the Icebreaker Switch in the equipment group | Proposed |
| [0175](0175-keep-the-icebreaker-cut-above-the-hull-floor.md) | Keep the icebreaker cut above the hull floor | Proposed |
| [0176](0176-move-the-sports-boat-front-seats-back.md) | Move the sports boat's front seats back | Accepted |
| [0177](0177-drive-text-on-the-sports-boat-driver-deck-seat.md) | Drive text on the sports boat driver deck seat | Accepted |
| [0178](0178-bulldozer-build-tools-in-a-separate-namespace.md) | Bulldozer build tools in a separate namespace | Proposed |
| [0179](0179-support-realms-as-a-second-play-environment.md) | Support Realms as a second play environment | Proposed |
| [0180](0180-a-wide-bulldozer-blade.md) | A wide bulldozer blade switched from the cab | Proposed |
| [0181](0181-a-road-paver-on-the-bulldozer.md) | Lay a road behind the bulldozer from the driver's held block | Proposed |
| [0182](0182-a-bunk-bed-in-the-parked-camper.md) | A bunk bed in the parked camper | Proposed |
| [0183](0183-mark-a-lone-selection-corner.md) | Mark a lone selection corner | Proposed |
| [0184](0184-light-the-camper-roof-and-tail-lamps.md) | Light the camper's roof and tail lamps with the headlights | Accepted |
| [0185](0185-put-things-on-the-camp-table-instead-of-sitting-at-it.md) | Put things on the camp table instead of sitting at it | Proposed |
| [0186](0186-stream-in-game-results-and-bound-runs-by-progress.md) | Stream in-game results and bound runs by progress | Proposed |
| [0187](0187-run-in-game-scenarios-in-concurrent-lanes.md) | Run in-game scenarios in concurrent lanes | Proposed |
| [0188](0188-fuse-in-game-scenarios-and-keep-only-engine-facts-in-game.md) | Fuse in-game scenarios and keep only engine facts in game | Proposed |
| [0189](0189-run-only-impacted-in-game-scenarios-locally.md) | Run only impacted in-game scenarios locally | Proposed |
| [0190](0190-ribbed-camper-shell-atlas.md) | A ribbed camper shell atlas and trim | Proposed |
| [0191](0191-press-camp-gear-without-the-light-tool.md) | Press camp gear without the light tool | Proposed |
| [0192](0192-suv-detailed-body.md) | Detail the SUV body, dashboard and lamps | Proposed |
| [0193](0193-shared-texture-tooling.md) | Share texture tooling between generators | Proposed |
| [0194](0194-enlarge-the-suv-for-seated-head-clearance.md) | Enlarge the SUV for seated head clearance | Proposed |
| [0195](0195-cut-the-body-height-ahead-of-a-grounded-blade.md) | Cut the body height ahead of a grounded blade | Proposed |
| [0196](0196-raise-the-suv-seats-for-first-person-visibility.md) | Raise the SUV seats for first-person visibility | Proposed |
| [0197](0197-emit-camper-hover-particles-below-the-discs.md) | Emit camper hover particles below the discs | Proposed |
| [0198](0198-one-build-wand-without-a-bulldozer.md) | One Build Wand without a bulldozer | Proposed |
| [0199](0199-square-the-camper-front-and-fold-the-grille.md) | Square the camper front and fold the grille | Proposed |
| [0200](0200-roof-tent-as-a-host-bound-camp-entity.md) | Roof tent as a host-bound camp entity | Proposed |
| [0201](0201-build-wand-cylinder-and-cube.md) | Build Wand cylinder and cube | Accepted |
| [0202](0202-build-wand-copy-and-continuous-paste.md) | Build Wand Copy and continuous Paste | Accepted |
| [0203](0203-build-wand-paste-aiming.md) | Build Wand paste aiming | Proposed |
| [0204](0204-shard-unit-tests-across-ci-jobs.md) | Shard unit tests across CI jobs | Accepted |
| [0205](0205-structured-adr-metadata-and-current-specs.md) | Structured ADR metadata and current specs | Proposed |
| [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md) | Seat the roof tent occupant on a rideable seat | Proposed |
| [0207](0207-lay-a-rain-ceiling-over-an-occupied-roof-tent.md) | Lay a rain ceiling over an occupied roof tent | Proposed |
| [0208](0208-fold-tents-with-older-layouts-on-load.md) | Fold tents with older layouts on load | Proposed |
| [0209](0209-lay-the-ground-tent-as-a-trapezoid-of-stepped-cells.md) | Lay the ground tent as a trapezoid of stepped cells | Proposed |
| [0210](0210-defer-legacy-tent-folding-in-unloaded-chunks.md) | Defer legacy tent folding in unloaded chunks | Proposed |
| [0211](0211-derive-the-ground-tent-lean-from-the-reference-photos.md) | Derive the ground tent lean from the reference photos | Proposed |
| [0212](0212-close-a-tent-flap-beside-a-neighbouring-body.md) | Close a tent flap beside a neighbouring body | Accepted |
| [0213](0213-smooth-suv-bank-easing.md) | Smooth SUV bank easing | Accepted |
| [0214](0214-replace-the-suv-with-the-rubicon-shape.md) | Replace the SUV with the Rubicon shape | Accepted |
| [0215](0215-fit-the-suv-interior-to-the-rubicon-cabin.md) | Fit the SUV interior to the Rubicon cabin | Proposed |
| [0217](0217-derive-the-suv-spec-from-the-rubicon-body.md) | Derive the SUV spec from the Rubicon body | Accepted |
| [0218](0218-extend-the-wheel-axle-straight-out-in-flight.md) | Extend the wheel axle straight out in flight | Accepted |
| [0219](0219-remove-the-suv-headlight-bezel-plate.md) | Remove the SUV headlight bezel plate | Accepted |
| [0220](0220-separate-room-capability-from-drive.md) | Separate room capability from Drive | Accepted |
| [0221](0221-organize-infrastructure-vehicle-code-by-kind.md) | Organize infrastructure vehicle code by kind | Accepted |
| [0222](0222-split-the-drive-world-port-by-role.md) | Split the DriveWorld port by role | Accepted |
| [0223](0223-require-a-rider-list-slot-on-every-rider.md) | Require a rider-list slot on every rider | Accepted |
| [0224](0224-third-person-switch-feedback-and-bulldozer-camera.md) | Show third-person switch feedback and bring the bulldozer camera closer | Accepted |
| [0225](0225-match-the-suv-rear-corner-to-the-rubicon.md) | Match the SUV rear corner to the Rubicon | Accepted |
| [0226](0226-lean-and-fold-the-camper-front-panels.md) | Lean and fold the camper front panels | Proposed |
| [0227](0227-camper-door-trim-and-thin-panel-step.md) | Camper door trim, a thin-panel step, and a storage hatch | Proposed |
| [0228](0228-dense-horizontal-edges-in-the-height-step-outline.md) | Dense horizontal edges in the height-step outline | Proposed |
| [0229](0229-open-build-utilities-with-a-plain-air-press.md) | Open Build Wand utilities with a plain air press | Proposed |
| [0230](0230-cut-a-selection-with-the-build-wand.md) | Cut a selection with the Build Wand | Proposed |
| [0231](0231-release-every-roof-tent-spawn-setter.md) | Release every roof tent spawn setter | Proposed |
| [0232](0232-undo-skips-conflicting-cells.md) | Undo skips conflicting cells | Accepted |
| [0233](0233-round-shapes-and-terrain-operations.md) | Add round shapes and terrain operations to the Build Wand | Accepted |
| [0234](0234-plated-camper-mirrors-and-a-simpler-camper-exterior.md) | Plated camper mirrors and a simpler camper exterior | Proposed |
| [0235](0235-share-convex-rain-ceiling-geometry-and-placement.md) | Share convex rain ceiling geometry and placement | Proposed |
| [0236](0236-a-beach-parasol-in-a-new-resort-gear-group.md) | A beach parasol in a new Resort Gear group | Proposed |
| [0237](0237-register-tabletop-hosts-across-features.md) | Register tabletop hosts across features | Proposed |
| [0238](0238-lounge-pose-by-overriding-the-player-client-entity.md) | Lounge pose by overriding the player client entity | Accepted |
| [0239](0239-a-beach-chair-that-folds-into-a-table.md) | A beach chair that folds into a table | Proposed |
| [0240](0240-resort-furniture-family.md) | Resort furniture family | Proposed |
| [0241](0241-dining-table-top-blocks.md) | Dining Table top blocks | Proposed |
| [0242](0242-dining-table-top-interactions.md) | Dining Table top interactions | Proposed |
| [0243](0243-copy-the-build-wand-box-as-an-engine-structure.md) | Copy the Build Wand box as an engine structure | Accepted |
| [0244](0244-gate-structure-decor-checks-on-a-player.md) | Gate structure decor checks on a player | Accepted |
| [0245](0245-rotate-build-wand-boxes-with-the-engine-structure.md) | Rotate Build Wand boxes with the engine structure | Accepted |
| [0246](0246-toilet-and-washstand-shows-and-cutouts.md) | Toilet and Washstand: interact shows, cut-out textures, baked chrome, and recorded sounds | Accepted |
| [0247](0247-precise-camping-gear-rotations-textures-and-cube-budget.md) | Precise camping gear: rotations, texture tiles, cube budget, and glass | Proposed |
| [0248](0248-treat-generated-pack-files-as-build-outputs.md) | Treat generated pack files as build outputs | Proposed |
| [0249](0249-shared-warp-points-with-a-block-and-a-tool.md) | Shared warp points with a block and a tool | Proposed |
| [0250](0250-scooter-rider-grip-pose-and-stepped-lean.md) | Scooter rider grip pose and stepped lean | Proposed |
| [0251](0251-add-the-scooter-kind.md) | Add the scooter kind | Accepted |
| [0252](0252-budget-client-entity-texture-memory.md) | Budget client entity texture memory | Accepted |
| [0253](0253-persistent-build-selection-and-tool-swapping.md) | Persistent build selection and tool swapping | Proposed |
| [0254](0254-build-wand-stairs-and-terrace.md) | Build Wand stairs and terrace from a row and a gaze goal | Proposed |
| [0255](0255-forbid-visible-coplanar-faces-with-a-ratcheted-model-test.md) | Forbid visible coplanar faces with a ratcheted model test | Accepted |
| [0256](0256-cull-buried-faces-at-generation.md) | Cull buried faces at generation | Proposed |
| [0257](0257-tap-the-build-wand-virtual-block-through-an-invisible-target-entity.md) | Tap the Build Wand virtual block through an invisible target entity | Proposed |
| [0258](0258-build-undo-steps-back-fresh-selection.md) | Build Undo steps back a fresh selection | Proposed |
| [0259](0259-bedrock-draws-east-on-the-minimum-x-side.md) | Bedrock draws east on the minimum x side | Accepted |
| [0260](0260-toggle-flight-boost-with-a-booster.md) | Toggle flight boost with a booster | Accepted |
| [0261](0261-navigation-by-explorer-maps-and-a-mob-radar.md) | Navigation by explorer maps and a mob radar | Proposed |
| [0262](0262-tap-to-place-the-build-wand-paste-box-and-stair-goal.md) | Tap to place the Build Wand paste box and stair goal | Proposed |
| [0263](0263-player-wardrobe-as-wearable-attachables.md) | Remove the player wardrobe | Accepted |
| [0264](0264-sports-boat-plate-model.md) | Build the sports boat from painted plates | Accepted |
| [0265](0265-build-vehicle-models-from-plates-and-textures.md) | Build vehicle models from plates and textures | Accepted |
| [0266](0266-tint-the-scooter-paint-with-the-engine-dye-colour.md) | Tint the scooter paint with the engine dye colour | Accepted |
| [0267](0267-derive-the-suv-envelope-from-plates.md) | Derive the SUV gameplay envelope from the plate model | Proposed |
| [0268](0268-give-seated-riders-resistance.md) | Give seated riders Resistance V | Accepted |
| [0269](0269-repel-hostile-mobs.md) | Repel hostile mobs around occupied vehicles | Proposed |
| [0270](0270-shelter-a-parked-occupied-suv.md) | Shelter a parked, occupied SUV | Proposed |
| [0271](0271-hand-out-rides-and-tools-from-a-toolbox.md) | Hand out rides and tools from a toolbox | Proposed |
| [0272](0272-place-loaded-structures-centered-in-front-of-the-player.md) | Place loaded structures centered in front of the player | Proposed |
| [0273](0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) | Keep the Structure Pack Maker page in site/ apart from the add-on | Proposed |
| [0274](0274-structure-packs-announce-their-structures-by-script-event.md) | Structure packs announce their structures by script event | Proposed |
| [0275](0275-preview-structures-with-one-entity-per-block.md) | Preview structures with one entity per block | Proposed |
| [0276](0276-run-terrain-operations-without-a-side-limit.md) | Run terrain operations without a side limit | Accepted |
<!-- adr-index:end -->

The measurements and in-game tests behind these decisions are in [the driving-core spike findings](../spikes/driving-core.md).

## Updating an existing ADR

Update the ADR that covers the changed subject, including its Decision, rationale, and consequences. Keep the affected topic spec, Basis references, and Open issues consistent with the revision. Preserve the ADR's identity, original date, and existing relations unless their scope changes. Do not silently present a new design choice as already accepted; Status still records agreement.

Value, dimension, and threshold tuning, typo fixes, and implementation details that preserve the design approach do not require a new ADR. A change to an Accepted Decision does not by itself require one either. Create a separate ADR when a distinct design decision needs its own context, alternatives, and tradeoffs, such as a new architectural boundary, platform constraint, or design approach. Use supersession and extension relations when that separate record is warranted.

## Writing a new ADR

1. Copy the structure of an existing ADR into `NNNN-short-kebab-title.md`, using the next free number and a title of `# NNNN. Title`.
2. Fill in the metadata in the order below, omitting optional fields with no entries, then write the three sections:
   - **Context**: the forces at play and what was tried, including measured numbers
   - **Decision**: what we will do, as concrete rules with their values
   - **Consequences**: what follows, including the downsides we accept and the conditions under which to revisit the decision
3. Run `pnpm run docs`. Never edit the generated index by hand. Run `pnpm lint:docs` to check the metadata, index, and relative document links.
4. Write in English. Refer to other ADRs by their four-digit number, for example "(0006)".

Metadata fields and rules, in field order:

1. `Status: Proposed`, `Status: Accepted`, or `Status: Rejected`: exactly one agreement state. Never put relations, "Superseded", "Extended", or parentheses here.
2. `Acceptance condition: <text>`: optional, only with `Proposed`; records the condition for acceptance.
3. `Decided in: #<number>[, #<number>]`: optional, only with `Accepted` or `Rejected`. Part 2/4 of the documentation work fills this field; for now, add it only where the ADR already names the PR or issue that decided it.
4. `Superseded by`, `Superseded in part by`, `Extended by`: generated by `pnpm run docs` from newer ADRs' outgoing relations, with their scopes. Never write or edit these lines by hand.
5. `Date: YYYY-MM-DD`: required; keep an existing ADR's date unchanged.
6. `Supersedes: [NNNN](file.md)`: the whole older ADR no longer applies. Use one line per target.
7. `Supersedes in part: [NNNN](file.md): <scope>`: use one line per target, with a required short scope naming the replaced rule or section.
8. `Extends: [NNNN](file.md)[: <scope>]`: adds to an older ADR without replacing its rules. Use one line per target.
9. `Related: [NNNN](file.md)[: <scope>]`: a non-normative link, one line per target. Put any scope after `: `, rather than in parentheses.
10. `Pull requests: #N, #N`: optional; retain existing lists.
11. Write only outgoing relations by hand, always on the newer ADR, then run `pnpm run docs` to update the older ADR's inverse fields. Never use `Amended by` or `Amended in part by`. Do not repeat a target with the same relation kind or combine `Supersedes` with another kind for that target.
12. Targets of `Supersedes`, `Supersedes in part`, and `Extends` must have lower numbers than the ADR that names them. `Related` may point either way. Every target link must use the target's actual filename.
