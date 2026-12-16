# 0083. Ram targets are a core-only sensor

- Status: Accepted
- Date: 2026-10-20
- Supersedes in part: [0055](0055-kind-neutral-vehicle-core.md): targets() in TickContext

## Context

0055 split the vehicle into a kind-neutral core and a `Drive` per kind. `Drive.step` gets only the sensors, and 0055 listed `TickContext` as `{ tick, location, velocity: Vec3, onGround, solidAt(offset), waterAt(offset), targets() }`. Later ADRs added more sensors to it, but `targets()` stayed as 0055 wrote it. `targets()` returns the entities near the vehicle that the ram may hit (0006). Only the core's `Vehicle.ram` calls it: no kind drive (SUV, camper, sports boat, or the shared transforming drive) does, yet every drive receives it and every drive test has to stub it. The riders and the test input already stay with the core in `VehicleTickInput`; the ram query is the same kind of input.

## Decision

- `TickContext` no longer has `targets()`. The core owns the query as `VehicleTickInput.nearby(): readonly NearbyEntity[]`.
- `Vehicle.tick` removes `riders`, `testInput`, `testHeld`, `deckSeatRiders` and `nearby` before calling `Drive.step`.
- `Vehicle.tick` queries nearby entities on first use and shares the result for the rest of that tick. Only `RamSensor` requests it, and only when `ramsAt` allows a hit (0006).
- A kind that needs nearby entities for its own movement asks for a new, kind-specific sensor in a new ADR instead of reading the core query.
- This replaces the part of 0055's Drive contract that lists `targets()` in `TickContext`. The rest of 0055 stands.

## Consequences

- Drives and their tests no longer see or stub the query. Only tests that call `Vehicle.tick` provide it.
- The original move to the core kept the application and infrastructure interfaces unchanged. The shared contact API now connects `DriveVehicles` to `world.nearbyEntities` and passes each `ContactHit` to `world.damage`.
- The query runs on the same ticks and the same hits follow.
