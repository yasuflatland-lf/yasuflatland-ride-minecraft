# 0234. Plated camper mirrors and a simpler camper exterior

- Status: Proposed
- Acceptance condition: the owner compares the camper's mirrors, water inlet, front roof edge, and rear hatches with the reference photos on a client, with Vibrant Visuals on and off
- Date: 2026-11-06
- Extends: [0159](0159-a-pbr-rear-view-mirror-on-the-sports-boat.md): a baked gradient and PBR finish for the camper's mirrors
- Related: [0227](0227-camper-door-trim-and-thin-panel-step.md): the storage hatch and the water inlet this refines

## Context

The owner compared the camper with photos and asked for four changes. The left rear wall carries a storage hatch that the real vehicle has only on the right. A rail with the amber lamps runs across the front roof edge, but the real roof edge has only the lamps. The west-coast mirrors are chrome swatches with dark slits, where the real ones are polished plate. The water inlet's lamp and its filler ring were built as ovals, but they are round on the vehicle and only look oval in an oblique photo.

## Decision

- Build the storage hatch on the right wall only.
- Remove the aluminium roof lip across the front. The side rails and every amber lamp stay. The cab-over plate ends below the five chrome lamp bases. Nine amber boxes form the four domes and the flat centre lens. The bolt region shrinks to the side rails' length.
- Keep all twelve cubes for the mirrors, brackets, rods, housings, and straps in the `mirror` bone (parent `body`). The base render pass draws the existing housing shape with `Texture.default`. The 16 x 32 `mirror_chrome` tile in `camper_mer.png` supplies metalness 255, emissive 0, and roughness 26 through the packed `base` origin. The colour tile in `camper.png` bakes sky, horizon, and ground bands with narrow dark streaks for a plated look without PBR.
- Make the inlet's ring and lamp true circles, add the thin plate above the lamp and a metal cap in the ring, as on the photo.
- Raise the Resource Pack and the Behavior Pack's dependency to 0.1.268 (0015).

## Consequences

Vibrant Visuals reflects the environment on the mirrors. Without it the baked gradient is shown. The camper gains one bone and loses about 100 cubes. The left rear wall and the front roof edge are plain. The preview images show the mirrors by the tile's center texel, as in 0159.
