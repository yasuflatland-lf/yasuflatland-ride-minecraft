# 0061. Lift the sports boat bow the right way and roll it further

- Status: Accepted
- Superseded in part by: [0085](0085-halve-the-sports-boat-bow-rise.md): the 7-degree `maxTrim` kept from 0059
- Date: 2026-10-12
- Supersedes in part: [0059](0059-sports-boat-wake-trim-and-roll.md): the signs of the bow rise and the roll

## Context

0059 left the signs of the bow rise and the roll to be checked in game. On the dev BDS (1.26.52) the bow dipped while the boat gained speed, so a positive x rotation of the `root` bone lowers the bow; the roll leaned the right way. 0059 said to flip a wrong sign in the animation.

Checking the flip in game first went wrong for a reason outside the model. The dev BDS served the flipped Resource Pack as 0.1.45, but `main` had already released another 0.1.45 (0060), and a device that had that copy cached kept using it, so the bow still dipped whatever the probe changed. Probes served as 0.1.46 to 0.1.49 showed the changes. With a version no device had seen, the driver tried maximums live: a 15-degree bow rise was too much, and the 7 degrees of 0059 looked right. The 10-degree roll looked too slight, and 20 degrees looked right.

## Decision

- The attitude animation turns `root` by minus `trim` on x, so the bow lifts while the boat gains speed. The roll on z keeps its sign
- `maxRoll` rises from 10 to 20 degrees, so `yasu_ride:roll` ranges from -20 to 20, and the roll moves by at most 2 degrees per tick, so a full roll still builds up in half a second
- Everything else in 0059 stays, including the 7-degree `maxTrim` and its rates

### Seated riders

Use the per-slot pose tables and dismount handling from [0250](0250-scooter-rider-grip-pose-and-stepped-lean.md) for the four hull seats. Quantize the current roll to the nearest multiple of 4 degrees, with ties away from upright. Positive hull roll lowers starboard and plays a negative Z player rotation. Use a shared upright clip and ten clips per seat. Each animates only the player root, with zero blend weight in first person. The vanilla seated arms and legs keep their pose. Deck seats remain level, and trim applies only to the hull.

Generate the translation from the BP seat and the exported hull root pivot. In model pixels, x increases to port and y upward. At 16 pixels per block, the player's root is at the seat x and 6.4 pixels below the seat y (0029). Let (x, y) be this root relative to the hull pivot. For player animation angle a, positive toward port, the required displacement in hull pixels is ((cos a - 1)x + (sin a)y, -(sin a)x + (cos a - 1)y). Divide by the player client entity scale (0.9375) for the animation position channel. Rotation about Z leaves the fore-aft coordinate fixed. The hip and all other points then describe the same arc they would as children of the hull. Between steps the rider can differ from the continuous hull rotation by up to 2 degrees.

The sign follows the hull animation and the in-game Z convention recorded in `tools/render_preview.py` (`game_turn`). The pack test reconstructs the hip from the generated player transform and compares it with a polar rotation about the exported pivot for each seat and step. The root and waist pivots come from the [vanilla humanoid geometry](https://github.com/Mojang/bedrock-samples/blob/main/resource_pack/models/entity/humanoid.custom.geo.json). See also the [Bedrock animation coordinate conversion](https://wiki.bedrock.dev/entities/coordinate-space-conversion.html).

## Consequences

- The Behavior Pack entity and the Resource Pack change together (0015). The Resource Pack goes to 0.1.50, skipping 0.1.46 to 0.1.49, which the dev BDS served with probe content and devices may still hold
- Before checking a Resource Pack change in game, give it a version that neither `main` nor another branch's dev BDS has served, or a device may show its cached copy instead
- Visual checks of hip alignment, observer playback, and first-person hands on PC and mobile remain pending (manual checks SB67-SB69).
