# 0240. Resort furniture family

- Status: Proposed
- Acceptance condition: review of issue #1462; later issues verify furniture assets and behavior in game
- Superseded in part by: [0241](0241-dining-table-top-blocks.md): Dining Table hosted-item clearance base
- Extended by: [0241](0241-dining-table-top-blocks.md): tabletop block lifecycle and physics
- Date: 2026-11-09
- Extends: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): per-kind parameters for resort furniture
- Extends: [0237](0237-register-tabletop-hosts-across-features.md): dining table hosting
- Related: [0238](0238-lounge-pose-by-overriding-the-player-client-entity.md): lounge pose remains exclusive to the Beach Chair
- Related: [0239](0239-a-beach-chair-that-folds-into-a-table.md): shared placement footprint rule

## Context

The Dining set design adds a Dining Table, Dining Chair, single sofa, and double sofa to Resort Gear. They need common placement and recovery rules, with different footprints, seats, and tabletop capabilities. The Beach Chair already has a separate three-cell footprint, folding behavior, and lounge pose that these pieces do not need.

## Decision

Keep furniture in the resort feature. Store all per-kind tuning in the deeply frozen `FURNITURE_SPEC` table, following 0050. Shared furniture logic reads the table without branching on kind. Each entry defines pressed-cell offsets, clearance, the protected spaces it refuses (`vehicle` and `camp`), rideable seats, three hits by the same player to take back, a 100-tick hit reset window, and an optional `TopSurface`. Taking furniture back drops one matching item where it stood (owner decision 2026-12-25: all gear drops on the spot).

Place furniture one cell above the pressed block and face the player with `snapYaw4(playerYaw + 180)`. Use the footprint centroid at floor height as the entity origin. Use the same grid footprint helpers as the Beach Chair and Camp Table to resolve the centroid and derive support and clearance cells where the placement rules require them. The initial single-cell pieces need two clearance layers. The double sofa occupies the pressed column and the column to the player's right, with offsets `{ ahead: 0, left: 0 }` and `{ ahead: 0, left: -1 }`. Its origin lies on their shared boundary; seats are at model x = -0.5 and +0.5 blocks.

Sitting uses `minecraft:rideable` with the per-kind seat offsets and vanilla riding behavior. The scripted seat approach point uses `modelToLocal` in the entity's `LocalFrame`, with model +x to the right and -z forward. Do not apply the lounge pose override from 0238 to furniture.

Toilet and Washstand extend this table with a single pressed-cell footprint, two clearance layers, the same recovery parameters, and no top. Toilet has one seat at `(0, 0.264, -0.1)` blocks, using the 8.06 px seat top minus the 0.24-block rider offset from 0122, rounded to three decimals; its z offset awaits in-game tuning. Washstand has no seats. Keep their pure show rules in separate resort domain modules, with frozen show specs using shared `Ticks` and `SoundId` values. Shared furniture code continues to read the table without per-kind branches. Issue #1567 supplies these domain rules; assets and engine wiring remain later issues.

The Dining Table has two complementary parts: a tabletop host registered through the shared registry from 0237 for Gas Lanterns and Dutch Ovens, and an invisible solid tabletop block for ordinary blocks. Later integration records, repairs, and clears laid blocks, prevents hosted items and ordinary blocks from sharing the top, and refuses recovery while anything stands on it. The initial tabletop surface has half extents 0.4 by 0.4 blocks, height 12 px, limit four, and clearance base zero.

Refuse placement with the existing blocked hint before payment if a floor cell overlaps the footprint of a Dining Table, Dining Chair, either sofa, Toilet, Washstand, or Beach Chair entity. Rebuild occupied footprints from entity positions and quarter-turn facings. The Beach Chair reserves its three floor cells in either form. This rule excludes the Beach Parasol and all camp gear.

## Consequences

Later furniture pieces share grid placement geometry and recovery parameters. The Beach Chair retains its foot, middle, and head pose for its lounge and folding behavior. Pack work must verify seat offsets against the table and may refine initial model dimensions. The table's dual representation requires lifecycle cleanup and interaction forwarding in later issues; domain tests alone do not verify those engine behaviors.
