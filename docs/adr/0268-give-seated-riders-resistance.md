# 0268. Give seated riders Resistance V

- Status: Accepted
- Decided in: #2862
- Date: 2026-12-16
- Supersedes in part: [0006](0006-ram-damage-and-occupant-protection.md): reliance on the engine alone for SUV, camper and bulldozer rider damage immunity
- Related: [0150](0150-run-the-sports-boat-on-lava.md): rider effect refresh and HUD badge timing

## Context

Players seated in an SUV, camper or bulldozer need protection from mob melee attacks, arrows and creeper explosions. The vehicles' damage sensors protect their own entities. Cancelling damage with `world.beforeEvents.entityHurt` requires `@minecraft/server` 2.6.0. The pack declares 2.2.0 and already refreshes rider effects through per-kind profiles.

## Decision

- Add the domain protection `"damage"` to the SUV, camper and bulldozer profiles. The existing per-tick occupant scan includes direct riders and occupied deck seats, including those of a parked camper. Standing and sleeping in the camper confer no protection. The sports boat and scooter retain their existing profiles.
- Grant Resistance V (amplifier 4) without particles for 12 seconds. This duration keeps the refreshed badge above its 10-second blink window (0150). Apply the effect when absent and refresh only a shorter, finite effect at the same amplifier. Preserve other amplifiers and equal, longer or infinite durations.
- Stop refreshing when the rider leaves and let the effect expire.

## Consequences

Resistance V also blocks other damage. Knockback can still move riders, the HUD shows the Resistance badge, and protection can linger for up to 12 seconds after leaving. A ram still pushes a protected deck-seat rider or a rider who left a protected seat within the last 12 seconds, but Resistance V blocks the ram's `EntityDamageCause.entityAttack` damage. A potion or beacon effect with another amplifier can leave a seated rider with less protection.

The `rider_resistance_level` in-game scenario checks the engine's damage response on cows with and without Resistance V. Attacks against seated players, the HUD badge and dismount expiry are covered by the [manual checks](../manual-test.md#seated-rider-resistance-adr-0268).
