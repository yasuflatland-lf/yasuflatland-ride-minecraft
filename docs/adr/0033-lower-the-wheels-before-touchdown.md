# 0033. Lower the wheels before touchdown

- Status: Accepted
- Extended by: [0040](0040-submarine.md): gear
- Extended by: [0181](0181-a-road-paver-on-the-bulldozer.md): gear probe
- Date: 2026-10-11
- Supersedes in part: [0022](0022-fold-wheels-and-glow-in-flight.md): when the wheels unfold

## Context

In 0022 the animation controller unfolds the wheels when `mycar:flight` returns to `ground`, so the SUV lands on its folded wheels and only then turns them back over 1 second. The wheels should be in the driving pose when the vehicle touches the ground, the way an airplane lowers its gear on approach.

The client cannot see how far the ground is below the vehicle. The script can: it already reads blocks around the vehicle for steps (0004). Landing sinks at 0.15 blocks/tick (0021), so the 1-second unfold covers 3 blocks of descent.

## Decision

- The `Vehicle` aggregate keeps a landing gear flag. It is down on the ground and up in takeoff and flight. While landing it comes down once a solid block lies within `SPEC.gearDownHeight` (4) blocks below the center or one of four corners `SPEC.gearProbeOffset` (0.8 blocks) out along the vehicle's axes, and then it stays down until the mode changes, so a dip under the vehicle does not fold the wheels again. The blocks are probed only while landing with the gear up
- The flag goes to the client through the bool entity property `mycar:gear_down` (default `true`, `client_sync`), written on the first tick of an aggregate and after that only on the ticks it changes, as the bank is (0026)
- The animation controller moves from `ground` to `deploy` when the gear goes up and from `hover` to `retract` when it comes down. The render controller shows the `glow_*` discs only while the gear is up, so they do not hang under the unfolding wheels. The rear glass still follows `mycar:flight` (0026)

## Consequences

- A landing starting at least 4 blocks above ground begins lowering just under 4 blocks up: `touchdownNear` in `src/domain/vehicle/motion/transformingDrive.ts` probes offsets 1 through `SUV_SPEC.gearDownHeight` (4). The 20-tick `wheels_retract` animation (`animation_length` 1.0 s in `packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json`) covers 20 × `SUV_SPEC.landingSink` (0.15 blocks/tick, `src/domain/vehicle/kinds/suv/spec.ts`) = 3 blocks of descent, finishing about a block above ground before touchdown. From lower, lowering starts at once and may still be running at touchdown; this is visual only. From the 1.5-block cruise height after takeoff, about 12 of the 20 unfold ticks have passed at touchdown
- The hover sound and glow stop when the wheels start to unfold, a moment before touchdown
- Water and lava do not count as ground. With gravity off the vehicle keeps sinking through them, so the wheels come down once the bed is within 4 blocks, or only at touchdown if it is deeper. This holds for `submerge` kinds. A `surface` kind (0040, 0251) touches down on the water, so water within `gearDownHeight` lowers its wheels as ground does.
