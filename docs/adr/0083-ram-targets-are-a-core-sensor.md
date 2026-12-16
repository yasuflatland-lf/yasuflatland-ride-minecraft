# 0083. Ram targets are a core-only sensor

- Status: Accepted
- Extended by: [0269](0269-repel-hostile-mobs.md): shared nearby query for hostile mobs
- Date: 2026-10-20
- Supersedes in part: [0055](0055-kind-neutral-vehicle-core.md): nearby entity query in TickContext

## Context

The original drive contract in 0055 exposed the nearby entity query to every kind. Only the core needs it for ramming (0006), yet each drive test had to stub it. The core already keeps riders and test input in `VehicleTickInput`.

## Decision

- `TickContext` excludes the nearby entity query. The core owns the query as `VehicleTickInput.nearby(): readonly NearbyEntity[]`.
- `Vehicle.tick` removes `riders`, `testInput`, `testHeld`, `deckSeatRiders` and `nearby` before calling `Drive.step`.
- `Vehicle.tick` queries nearby entities on first use and shares the result for the rest of that tick. `RamSensor` requests it when `ramsAt` allows a hit (0006). The core also requests it on repel ticks for occupied vehicles whose profile enables repelling (0269).
- A kind that needs nearby entities for its own movement asks for a new, kind-specific sensor in a new ADR instead of reading the core query.
- This supersedes the original placement of the nearby entity query in the drive contract (0055).

## Consequences

- Drives and their tests no longer see or stub the query. Only tests that call `Vehicle.tick` provide it.
- The original move to the core kept the application and infrastructure interfaces unchanged. `DriveVehicles` supplies the query as `() => this.world.nearbyEntities(snap.id)` and passes each `ContactHit` in `out.hits` to `world.damage` with `out.driverId`.
- Ramming and repelling share one query even when both run on the same tick. Sharing the query does not change which entities the ram hits.
