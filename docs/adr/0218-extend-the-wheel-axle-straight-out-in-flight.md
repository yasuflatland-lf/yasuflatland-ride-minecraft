# 0218. Extend the wheel axle straight out in flight

- Status: Accepted
- Decided in: #1280
- Date: 2026-11-04
- Supersedes in part: [0043](0043-wheel-arms.md): the diagonal flight arm, its root, the fold offsets and manual translation synchronization
- Related: [0022](0022-fold-wheels-and-glow-in-flight.md): wheel folding and exclusive bone transforms
- Related: [0033](0033-lower-the-wheels-before-touchdown.md): landing gear transitions
- Related: [0214](0214-replace-the-suv-with-the-rubicon-shape.md): larger wheels and overfenders

## Context

The SUV's open wheel wells leave the axle beam as the natural support for a folded wheel. The plate model originally moved each wheel 15.5 px outward in both flight and submarine mode. After comparing flight previews at 15.5, 7.75 and 4.8 px, the owner chose 7.75 px. The rear tyres clip the body at 0.25 s if they travel outward at a constant speed over the shorter distance.

## Decision

- Keep the four `arm_*` bones parented to `root`. Each arm extends straight along x from the axle at |x| = 11 px. Five beam plates support a spindle at the folded hub.
- In `tools/suv_plate_dims.py`, set `FOLD_OUT` to 7.75 px. Adding it to the 16.9 px track offset puts each folded hub at |x| = 24.65 px. Centre the glow disc and hover locator under that hub so the particles follow it.
- Keep the 3.62 px drop and opposite 90-degree turns about z over one second. In `tools/suv_plate_anim.py`, preserve the first quarter of the original movement with a position key 3.875 px out and 0.905 px down at 0.25 s. Mirror that key at 0.75 s during retraction. Keep the template rotations and arm scale keys.
- Deploy scales each arm from `[0, 1, 1]` to `[1, 1, 1]` and retract reverses it. Hover holds full scale. Ground, dive, submerged and surface pin the flight arms to zero. The form controller keeps wheel spin, folding and submarine transforms separate.
- A folded tyre may sit partly under the body when viewed from above. From 0.25 s through the folded pose, no tyre may intersect any body or door cube. Sample every 0.01 s, interpolating between adjacent keys and testing oriented boxes after cube rotation, wheel rotation and translation.

## Consequences

At 0.25 s the shorter arm leaves a 0.46 px gap inside the wheel arch. It catches up with the tyre at about 0.27 s. Accept this brief gap and check that each arm reaches the tyre's inner edge at 0.30, 0.50, 0.75 and 1.00 s. The owner checks folding, unfolding and hover appearance on an iPad before merge.

The rear wheels still travel 15.5 px out and 15.25 px aft underwater. The submarine shafts still set the footprint at 3.81 blocks (ADR 0267). The road pose and gameplay values stay unchanged.
