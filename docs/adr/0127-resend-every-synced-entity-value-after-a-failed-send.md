# 0127. Resend every synced entity value after a failed send

- Status: Accepted
- Extended by: [0132](0132-open-and-close-each-tent-flap-alone.md): resending after a failed property write
- Extended by: [0136](0136-bulldozer.md)
- Extended by: [0156](0156-resend-the-docked-property-after-a-failed-send.md): resend after a failed send
- Date: 2026-10-23
- Extends: [0055](0055-kind-neutral-vehicle-core.md): step command delivery

## Context

Drives latch entity values while building commands, before the application sends them. The bank ([0026](0026-bank-into-turns-in-flight.md)), gear ([0033](0033-lower-the-wheels-before-touchdown.md)), and sports boat trim and roll ([0059](0059-sports-boat-wake-trim-and-roll.md)) therefore stop sending unchanged values even when delivery failed. Camper doors, shower and ceiling lights use the same latch. Form changes also send gravity events, with gravity first ([0021](0021-flight-mode.md)).

Sending step commands first ([0055](0055-kind-neutral-vehicle-core.md)) prevents later world failures from skipping them, but cannot prevent a failure within that run. A run can stop after any command, and `Vehicle.tick` can throw after the drive built its commands. The domain then advances while the entity retains old values, potentially leaving a landed vehicle without gravity indefinitely.

## Decision

- Keep `SyncedValue` as the single latch. `resync()` marks it unsent, so its next `next(value)` sends the current value regardless of the previous value. An optional `{ value }` constructor argument primes a known entity value, including `undefined`.
- Prime the transforming drive's form and the sports boat's icebreaker with the known entity values. A rebuild sends the other properties on their first eligible step. A rebuilt bulldozer also resyncs gravity and form on its first step ([0136](0136-bulldozer.md)).
- Register each drive and camper room latch with its command builder in a `SyncedCommands` group. The group emits commands in registration order within each send pass and resets every registered latch together.
- Require `Drive.resync()` and delegate to it from `Vehicle.resync()`. Reset every synced value, including each storage door and the camper's inherited transforming values.
- Wrap `Vehicle.tick` and the first world `run` together. If either throws, the application calls `Vehicle.resync()` and rethrows the same error for the existing per-vehicle isolation and logging. Later world calls stay outside this catch.
- The next tick sends all current synced values again, preserving command order: gravity before form, then bank and gear. Resend even values delivered before a partial failure: setting a property to the same value and repeating gravity events are idempotent.
- Dock and undock events, door sounds and animations, switch clicks, and final commands remain one-shot. The world orders that move players or change blocks (`clear`, `boardDeckRiders`, `depart`) are owed per vehicle from the moment `Vehicle.tick` returns until their world call returns, and are sent again at their usual place on the following ticks, for at most `SPEC.oneShotRetryTicks` ticks after they were last issued. The separate `docked` property follows the resend rules in [0156](0156-resend-the-docked-property-after-a-failed-send.md).

## Consequences

A successful tick after a failed send brings the entity's synced values up to date even if they no longer change. Repeated failures cause repeated attempts. Successful delivery followed by a later world failure does not resend values.

A partial failure can cause redundant property writes and gravity events on the next tick. This is accepted because delivery acknowledgements per command would complicate the domain and world port. Sounds, animations, dock events and final commands can still be lost, and resync does not roll back motion or seating state. Owed orders can be sent twice when a world call fails after it took effect; each is idempotent. Revisit if a synced command or an owed order becomes non-idempotent.

Properties cover arbitrary resync points, unchanged command behavior, restored forms, each kind's values, and reference-versus-failing entity mirrors. A landing example checks gravity recovery and the single warning. These checks follow the property-based testing strategy (0010).
