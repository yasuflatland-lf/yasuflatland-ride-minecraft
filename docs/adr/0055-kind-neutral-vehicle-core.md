# 0055. Kind-neutral vehicle core

- Status: Accepted
- Superseded in part by: [0083](0083-ram-targets-are-a-core-sensor.md): nearby entity query in TickContext
- Superseded in part by: [0087](0087-sports-boat-spec-table.md): the boat keeping its tuning in its profile and drive
- Extended by: [0064](0064-dock-step.md)
- Extended by: [0065](0065-check-import-rules-with-dependency-cruiser.md)
- Extended by: [0072](0072-keep-motion-behind-the-kinds.md)
- Extended by: [0089](0089-per-kind-control-mapping.md)
- Extended by: [0090](0090-group-the-vehicle-core-by-subcontext.md)
- Extended by: [0127](0127-resend-every-synced-entity-value-after-a-failed-send.md): step command delivery
- Extended by: [0128](0128-settle-every-crews-seats-by-rider-list.md): crew ownership
- Extended by: [0136](0136-bulldozer.md)
- Extended by: [0137](0137-clear-block-columns-with-the-blade.md): the DriveStep/TickOutcome contract and the order of the world calls in a tick
- Extended by: [0139](0139-show-the-held-tool-on-the-cab-monitor.md)
- Extended by: [0180](0180-a-wide-bulldozer-blade.md): `DriveStep`
- Extended by: [0181](0181-a-road-paver-on-the-bulldozer.md): `TickContext`, `DriveStep`, `TickOutcome`, world call order
- Extended by: [0221](0221-organize-infrastructure-vehicle-code-by-kind.md): infrastructure kind folders
- Extended by: [0251](0251-add-the-scooter-kind.md): a fifth kind on the kind-neutral core
- Date: 2026-10-12
- Supersedes in part: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): the flat layout, SUV-only tuning in SPEC, motion limits in VehicleProfile, and aggregate-owned motion state
- Extends: [0046](0046-organize-each-layer-by-feature.md)

## Context

0050 split the vehicle into a shared core and a `Drive` per kind, and the sports boat (0051) became the second kind. The core was cut from the SUV by removing what the boat does not use, so SUV assumptions remain in it. Ground, air, water, and rail vehicles are planned. A review of `main` at a83dde0 found these assumptions:

1. `Drive` exposes `form`, `wheelsDown`, and `bankAngle`, so the boat reports `form = "car"` and `wheelsDown = true`. `DriveVehicles` picks the camera and water breathing from `vehicle.form`, and `DriveWorld` has `setForm`, `setBank`, and `setGearDown`
2. `Vehicle.create` and `Vehicle.rebuild` default to `kind = "suv"`, and `updateSpeed`, `steerYaw`, `stepMotion`, `stepFlightMotion`, `selectHits`, and `headlightCells` default to SUV values (`stepFlightMotion` also to the SUV's air). `nearestSeat` and `occupiedSeats` default to `SEAT_POSITIONS`, the SUV's seat layout, which the core's `seats.ts` holds. A missing argument compiles and runs as an SUV
3. `MotionState` mixes the state of the shared motion functions (`friction`, `expected`, `airExpected`, `stepTicks`), which both kinds use, with the boat's `waterDrag`. The next kind with its own state would add another field
4. `src/domain/vehicle` is flat, so nothing shows which files are SUV-only, and `boatDrive.ts` imports the SUV's `Form`. Types form a cycle: `vehicle.ts` → `drive.ts` → `suvDrive.ts` → `vehicle.ts`
5. `MotionLimits` in the shared profile has tyre values (`grip`, `handbrakeGrip`, `creepSpeed`); the boat sets `handbrakeGrip` equal to `grip`
6. `waterDepthFrom` caps the depth at `SPEC.carHeight + 1`, scanning `ceil(SPEC.carHeight) + 1` cells
7. The core turns the vehicle to the driver's yaw on mounting, which assumes a free heading
8. `SeatVacated` and `SeatLayout` carry SUV door bones
9. Each kind adds fields to `TickContext` and `VehicleSnapshot` (`waterDepth`, `waterBelow`, `velocityY`), and they are computed for every vehicle every tick
10. `PlacementRule` is a set of flags, `{ onWater, anyFace }`. `anyFace` only matters with `onWater`
11. `canPlaceAt` checks a fixed 3 × 2 × 3 box. The original SUV and boat fit inside it. The plate boat has a 2.4 × 1.2 collision box (0264). A vehicle wider than 3 blocks would exceed it

Three ways to carry per-kind visual state were compared: a typed state per kind written by a per-kind infrastructure adapter, a bag of property values, and a use case per kind. The adapter needs infrastructure code for every new kind, tested with a mocked `@minecraft/server`. The bag cannot express the gravity event the SUV fires with its form. A use case per kind copies the tick flow. Engine commands returned from the domain need no infrastructure code per kind, and pure unit tests can check them without mocks.

## Decision

### Layout and dependencies

- Keep the core in `src/domain/vehicle`: the aggregate, seats, ram, headlight switch and beams, placement, fleet, paint, input, and the contracts in `drive.ts`
- Put the movement building blocks that kinds pick from in `src/domain/vehicle/motion/`: `stepMotion`, `stepFlightMotion`, step detection, water depth, `alignOnMount`, and their constants
- Put each kind in `src/domain/vehicle/kinds/<kind>/`: its drive, state, profile, tuning, and `entity.ts` contract and command builders. The SUV's form, flight, submarine, body, and door values live there; shared step detection values live in `motion/`
- Each tuning value still lives in one place (0002): `SPEC` for values the core reads, `MOTION` in `motion/constants.ts` for the motion functions, and `SUV_SPEC` in `kinds/suv/spec.ts` for SUV tuning. The boat keeps its profile and motion limits in `kinds/sportsboat/profile.ts` and its water drag and height values in `drive.ts`
- `kinds/index.ts` maps each kind to its profile, entity contract, and drive factory in the frozen `KINDS` record, and exports `createVehicle` and `rebuildVehicle`. `kind.ts` holds the kind names and `isVehicleKind` guard and imports nothing
- `tests/architecture.test.ts` enforces, for `src/domain`, `src/application`, and `src/infrastructure`:
  - `kinds/<a>/` never imports `kinds/<b>/`
  - the core and `motion/` never import `kinds/`
  - the core never imports `motion/`
  - the application and infrastructure layers import only `kinds/index.ts` from `kinds/`
- `src/test-pack/` stays outside these rules, as it stays outside the layers
- The application layer gets no per-kind folders; infrastructure kind folders follow [0221](0221-organize-infrastructure-vehicle-code-by-kind.md). The kind-to-entity and kind-to-item tables in `identifiers.ts` stay

### Contracts

- `Vehicle` takes `(id, profile, drive)` with no defaults. It coordinates the drive with `Crew` for seating, `StandInKeeper` for stand-in placement, `RamSensor` for ramming, and `CabMonitor` for screen synchronization and tool switches. The aggregate keeps the headlight switch and checks occupancy for take-back. `TakeBackByHits` tracks the hits (0008).
- `Drive` exposes `speed` and `yaw`, `onDriverMounted(driverYaw): void`, `onSeatVacated(seat)`, which returns commands, and `step(raw: RawInput | undefined, ctx: TickContext)`, which returns `{ impulse, forward, commands, riders: { thirdPerson, underwater } }`. The drive owns its motion state and limits. The state of the shared motion functions stays a type in `motion/`; state only one kind uses, such as the boat's water drag estimate, lives in that kind's drive
- `Vehicle.tick` keeps the nearby entity query in the core (0083). `Drive.step` receives a `TickContext` with tick, location, velocity, onGround, deckSeatInputs, optional heldBlock and awaitingDriver, lazy solidAt, waterAt and blockTypes queries, and optional lavaAt and ownsLaidBlock queries.
- `VehicleProfile` keeps only what the core reads: kind, seat positions, ram body, beams, and placement
- `VehicleSnapshot` drops `form`, `waterDepth`, `waterBelow`, and `velocityY`, gains `velocity: Vec3`, and reads the restored properties lazily, only when the aggregate is rebuilt

### Engine commands

- Commands are `setProperty`, `triggerEvent`, `playAnimation`, and `playSound` (at the vehicle). The vocabulary grows only when a kind needs an engine operation these four cannot express
- Properties, events, and animations use names local to the entity (`form`, `gravity_off`, `door_fr`). The infrastructure turns them into `yasu_ride:form` and `animation.yasu_ride.<entity>.<name>`, and exports those functions to the test pack. Sounds use full names, since vanilla sounds have no namespace
- Each kind declares an entity contract: properties with their type, enum values, or range; events; animations; and the properties restored after `/reload`. Commands are built by typed functions bound to the contract's keys
- `DriveVehicles` runs the step's commands first, in order, and the seat commands last, through `DriveWorld.run(vehicleId, commands)`. A throw skips the rest of that vehicle's tick, so a failed gravity event never writes the form (0021). The full world-call sequence is documented at `DriveVehicles.tickVehicle`. A missing entity makes a command do nothing
- Kinds cannot declare names the core writes: `headlights` and the paint events

### Placement

- `PlacementRule` becomes `{ surfaces, clearance }`, where `surfaces` lists `"top"` or `"water"` in the order tried. The SUV has `["top"]` and the boat has `["water", "top"]`. Both have `clearance` `{ halfX: 1, halfZ: 1, height: 2 }`

### Verification

- Behavior must not change. Existing unit and in-game tests may move or change how they drive the code, but not their scenarios or expected results, and no check is dropped
- Until its removal (#173), a trace test recorded, per tick, the impulse, yaw, hits, driver, engine writes, and rider state of fixed-seed scenarios: SUV driving, walls, steps, takeoff, hover, landing, diving, surfacing, mounting, doors, rebuilding in flight, and ramming, plus the boat afloat, beached, and rebuilt. It ran at the domain level and through `DriveVehicles` with a fake world that throws at the gravity event. Numbers compared exactly. Only the code that normalized old and new output into one form could change between pull requests; a pull request that changed the trace file was not a refactoring
- Before the refactoring started, Stryker measured how many `src/domain/vehicle` mutants the trace test killed: 66.75% overall and 81.99% of covered mutants, at 4e4deae on #177
- One pack test walks every kind in `kinds/index.ts` and checks that its declared properties, events, and animations exist in the packs with the declared types. It replaces the name and type checks in `behaviorPack.test.ts` and `references.test.ts`; their `client_sync` and event body checks stay as SUV pack tests
- A property-based test per kind checks that every command its drive emits uses a declared name and a value within the declared range

### Order

The refactoring pull requests kept behavior and the trace file unchanged:

1. Trace test
2. `createVehicle` and `rebuildVehicle`, and no SUV defaults (2)
3. Sensors (6, 9)
4. Drive-owned motion, `onDriverMounted`, and the smaller profile (3, 5, 7)
5. Engine commands, entity contracts, restoring, and the pack tests (1, 8)
6. Placement (10, 11)
7. Folders, the registry, the `SPEC` split, and the dependency rules (4). The rules come last because they fail until the kinds are decoupled

## Consequences

A new kind needs its folder under `kinds/`, a row in `kinds/index.ts`, rows in the identifier tables, and its pack files. Shared code changes only when a kind needs a new command, sensor query, or placement surface, and each of those is added to the shared vocabulary for every kind.

The domain knows engine names (properties, events, animations), as it already knows bone names (0009), but it does not import `@minecraft/server` (0012). The compiler cannot catch a name or value that the packs do not define; the pack test and the property-based tests catch it in CI.

The trace test pins exact behavior, which 0010 avoids for lasting tests, so it was removed (#173) once step 7 completed the refactoring.

Two notes on the result. The SUV's seat layout moved out of the core's `seats.ts` into `SUV_PROFILE` in `kinds/suv/profile.ts`, and `nearestSeat` and `occupiedSeats` take the positions without a default (#185). `kinds/index.ts` also exports `KINDS`, so a test can check that its rows are frozen, and `CONTACT_QUERY_RADIUS`, the radius the infrastructure searches for ram targets, computed from every kind's profile.

0055 supersedes 0050's flat layout, SUV-only tuning in `SPEC`, motion limits in `VehicleProfile`, and aggregate-owned motion state, and extends 0046. Step 7 also updated the architecture rules in AGENTS.md. Revisit the command vocabulary if it grows past eight operations, or if the add-on is ported away from Bedrock.

Note (0075): `stepFlightMotion` is now `stepMediumMotion`, and `airExpected` is `mediumExpected`. The sports boat drive in `kinds/sportsboat/drive.ts` (`boatDrive.ts` before step 7) is now the class `SportsboatDrive`. `MotionLimits` (point 5) moved to `motion/limits.ts` with its fields unchanged.
