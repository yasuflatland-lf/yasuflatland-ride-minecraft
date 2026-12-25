# 0050. Vehicle kinds and per-kind profiles

- Status: Accepted
- Superseded in part by: [0055](0055-kind-neutral-vehicle-core.md): the flat layout, SUV-only tuning in SPEC, motion limits in VehicleProfile, and aggregate-owned motion state
- Extended by: [0120](0120-choose-a-sports-boat-seat-by-aiming-at-it.md)
- Extended by: [0136](0136-bulldozer.md)
- Extended by: [0139](0139-show-the-held-tool-on-the-cab-monitor.md)
- Extended by: [0154](0154-keep-camper-passengers-in-their-seats-on-departure.md)
- Extended by: [0180](0180-a-wide-bulldozer-blade.md): per-kind parameters
- Extended by: [0200](0200-roof-tent-as-a-host-bound-camp-entity.md): per-kind roof tent mount
- Extended by: [0240](0240-resort-furniture-family.md): per-kind parameters for resort furniture
- Extended by: [0251](0251-add-the-scooter-kind.md): per-kind profiles and tuning
- Date: 2026-10-12
- Extends: [0046](0046-organize-each-layer-by-feature.md)

## Context

All driven entities belong to the vehicle feature, but 0046 left its internal layout open until a second vehicle arrived. The [sports boat spike](../spikes/sportsboat.md) found SUV assumptions in motion limits, body sizes, seats, lights, placement, entity filters, and item drops. A family query found both kinds and passed all 24 SUV in-game tests, but branching inside the aggregate and reusing SUV forms for afloat and beached states would couple the boat to the SUV.

## Decision

- Define `VehicleKind` in `src/domain/vehicle/kind.ts`, starting with `"suv"`; `"sportsboat"` follows in 6/8
- Keep core-facing values such as ram body, seat layout, and headlight beams in each kind's `VehicleProfile`. Keep shared core tuning in `SPEC` and each kind's motion and form tuning in `kinds/<kind>/spec.ts`. The shared pickers in `motion/` build frozen motion limits, tyre limits, and transforming specs from the fields they need. Each transforming kind supplies its boost rule and water policy. A value that only one capability reads (diving, banking) is declared on that capability's part of the spec, and a kind without the capability omits the part.
- Each supported kind declares its roof tent shell and entrance ladder independently in its mount profile. Bounds, ceiling dimensions, and rideable seat height follow the shell
- Build the SUV profile from its own tuning and seat layout so the SUV behaves as before
- Keep seats, driver, ram, headlight switch, and motion state in the `Vehicle` aggregate. Delegate the rest of a tick to a `Drive` chosen by kind. `SuvDrive` holds the forms, gear, and bank (0039, 0040); the boat gets its own drive in 6/8
- Map kind to entity ID and item ID in one infrastructure table. Find vehicles by the family `yasu_ride_vehicle`; queries and event filters never compare with a single vehicle type
- Keep `src/domain/vehicle` flat (0046). The new files are `kind.ts`, `profile.ts`, `drive.ts`, and `suvDrive.ts`, and later `boatDrive.ts`

## Consequences

A new kind needs a new profile, a new drive, and a new row in the identifier table. Shared logic never branches on the kind. The profile and the drive interface arrive before the second kind ships, so the SUV refactor can be reviewed on its own against unchanged SUV behavior. Revisit the flat layout when more drives make it hard to navigate.

Note (0055, 0075): `suvDrive.ts` and `boatDrive.ts` are now `kinds/suv/drive.ts` (`SuvDrive`) and `kinds/sportsboat/drive.ts` (`SportsboatDrive`), and `MotionLimits` lives in `motion/limits.ts`.
