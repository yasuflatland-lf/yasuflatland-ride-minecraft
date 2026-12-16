# 0269. Repel hostile mobs around occupied vehicles

- Status: Proposed
- Acceptance condition: The owner verifies the contact behavior on PC and mobile.
- Date: 2026-12-16
- Extends: [0083](0083-ram-targets-are-a-core-sensor.md): shared nearby query for hostile mobs

## Context

Ramming (0006) requires speed and covers only the direction of travel. A mob can approach a stopped vehicle or come up beside a moving one. Lowering the ram threshold would also hit passive animals and would leave the sides exposed. The core already has a lazy query, body dimensions and a way to credit damage to a driver.

## Decision

- Enable `repelsHostiles` on the SUV, camper and bulldozer profiles (0050). Every 10 ticks, check for a direct rider, a deck-seat rider or virtual driver input. An empty vehicle never repels.
- Use the same nearby list as ramming (0083). Bedrock marks members of the `monster` family as hostile except endermen and zombie pigmen, which start neutral.
- Expand the oriented body by 1.5 blocks on every side, including the active blade width up to its profile limit. Keep the ram height bounds and direct rider protection. Cover the expanded corners in the query radius.
- Give a ram priority over a repel on the same target in the same tick. Append other repel hits with 4 damage, horizontal knockback of 0.8 away from the center and upward knockback of 0.3. Use the heading at zero horizontal distance. Credit the driver when present.

## Consequences

The query covers a larger area and now runs periodically at rest. A mob can approach between samples. Repelling has its own cadence and leaves ram cooldowns unchanged.

Slimes, magma cubes, ghasts and phantoms belong to the `monster` family, so the rule repels all four without special cases. Family membership cannot track provocation, so even an angry enderman or zombie pigman stays exempt from repelling. Revisit the filter if in-game checks reveal unwanted targets.
