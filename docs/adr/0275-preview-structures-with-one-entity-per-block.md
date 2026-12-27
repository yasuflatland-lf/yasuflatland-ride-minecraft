# 0275. Preview structures with one entity per block

- Status: Proposed
- Acceptance condition: The owner verifies the ghost preview on PC and iPad, including who can see it.
- Date: 2026-12-26
- Related: [0183](0183-mark-a-lone-selection-corner.md): selection markers and the rejected entity wireframe
- Related: [0252](0252-budget-client-entity-texture-memory.md): client entity texture budget
- Related: [0257](0257-tap-the-build-wand-virtual-block-through-an-invisible-target-entity.md): tap targets and helper entity cleanup
- Related: [0272](0272-place-loaded-structures-centered-in-front-of-the-player.md): placement and front of a borrowed structure

## Context

An outline shows the bounds of a building but leaves the player guessing where the entrance is and what the building looks like. On 2026-12-26, a throwaway spike drew a structure on the owner's iPad with one `entity_alphablend` entity per block. It showed 145 and 1,716 entities at a time with no failed spawn. The owner accepted the look.

ADR 0183 rejected an entity wireframe for the selection marker because everyone could see it, it could intercept taps, it needed cleanup and it could end up in saved structures. That decision still applies to the marker. For a building, the player can see the entrance and the shape of the structure before placing it. That benefit warrants an owner-only visibility override, a zero-size collision box for taps, explicit removal and sweeps, and the existing `yasu_build` structure exclusion.

## Decision

1. Preview a borrowed structure as a translucent building. Use one `yasu_build:ghost_block` entity per shown block. Its collision box has zero width and height so taps pass through it.
2. Use the block name to choose one of 26 original textures. Draw the block with one of five shapes. Give blocks that match no rule one common look. We did not establish whether we could ship Mojang textures or derive our own from them, so we do neither.
3. Hide ghost blocks by default. Show them to their owner with `Player.setPropertyOverrideForEntity`. If device checks show that the override fails, show them to everyone and keep all other rules.
4. Allow at most 1,700 ghost blocks on the server at once across all players. Use the outline if the structure alone needs more or if adding it would exceed the shared limit. Keep the outline whenever the preview is incomplete. The yellow front line stays visible in either case (0272).
5. Skip a block when opaque cubes surround it on all six sides.
6. Remove the ghosts when the player places, moves, turns, raises, lowers or replaces the structure, ends pasting, leaves build mode, dies, changes dimension or disconnects. Remove orphaned ghosts at startup and on entity load.
7. The existing `yasu_build` exclusion keeps ghosts out of the effective payload of saved structures (0243 Decision 4). Remove the player's own ghosts before capturing the Undo snapshot.

## Consequences

The preview approximates the building. Stairs and fences appear as cubes, and panes do not connect. One player's preview can use enough of the server-wide allowance that another player sees only the outline.

On 2026-12-27, the owner reported that checks 4–6 in #3353 passed on iPad. PC verification remains open.

- [BT68](../manual-test.md#building-tools-adr-0198) confirmed that the owner saw the ghost before leaving and after returning to the area that had unloaded.
- BT69 confirmed that the second player on another device saw no ghost blocks while the owner saw them. The owner made this comparison outside the dev BDS used for the other checks. The environment was not recorded. The dev BDS log shows only one player account connected.
- BT70 passed for the building about 64 blocks deep. Either every expected ghost block was present or the outline also appeared.

The iPad checks required no visibility fallback. If BT68 fails, #3353 calls for trying the override one tick after spawning and again on entity load. If that fails, set `yasu_build:visible` to true on the entity for everyone.
