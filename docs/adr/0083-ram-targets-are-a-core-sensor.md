# 0083. Ram targets are a core-only sensor

- Status: Accepted
- Date: 2026-10-20
- Supersedes in part: [0055](0055-kind-neutral-vehicle-core.md): nearby entity query in TickContext

## Context

The original drive contract in 0055 exposed the nearby entity query to every kind. Only the core needs it for ramming (0006), yet each drive test had to stub it. The core already keeps riders and test input in `VehicleTickInput`.

## Decision

- `TickContext` excludes the nearby entity query. The core owns the query as `VehicleTickInput.nearby(): readonly NearbyEntity[]`.
- `Vehicle.tick` removes `riders`, `testInput`, `testHeld`, `deckSeatRiders` and `nearby` before calling `Drive.step`.
- `Vehicle.tick` queries nearby entities on first use and shares the result for the rest of that tick. Only `RamSensor` requests it, and only when `ramsAt` allows a hit (0006).
- A kind that needs nearby entities for its own movement asks for a new, kind-specific sensor in a new ADR instead of reading the core query.
- This supersedes the original placement of the nearby entity query in the drive contract (0055).

## Consequences

- Drives and their tests no longer see or stub the query. Only tests that call `Vehicle.tick` provide it.
- `DriveVehicles` supplies the query as `() => this.world.nearbyEntities(snap.id)` and passes each `ContactHit` in `out.hits` to `world.damage` with `out.driverId`.
- Sharing the query does not change which ticks query the world or which entities the ram hits.
