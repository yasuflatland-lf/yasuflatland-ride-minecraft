# 0265. Replace the SUV with the second Rubicon model

- Status: Proposed
- Acceptance condition: the owner's device check in part 17 (#2671) of the series
- Date: 2026-12-11
- Extends: [0214](0214-replace-the-suv-with-the-rubicon-shape.md): replacement body and interior
- Extends: [0217](0217-derive-the-suv-spec-from-the-rubicon-body.md): dimensions and mounting derived from the body
- Extends: [0252](0252-budget-client-entity-texture-memory.md): SUV texture memory allocation
- Extends: [0251](0251-add-the-scooter-kind.md): fixed and paint texture method
- Extends: [0256](0256-cull-buried-faces-at-generation.md): lossless face culling
- Related: [0009](0009-vehicle-model-conventions.md)
- Related: [0050](0050-vehicle-kinds-and-per-kind-profiles.md)
- Related: [0196](0196-raise-the-suv-seats-for-first-person-visibility.md)

## Context

The owner dislikes the shipped SUV's silhouette, tyres and wheel arches, front face and interior. A second, more precise owner-local prototype was checked against 20 reference views and frozen on 2026-12-11. The intended look is that prototype's, including its exterior, wheels, spare and interior, with a gameplay envelope derived from the replacement. Its frozen export contains 4,553 cubes: 2,055 body, 443 spare, 441 per wheel, 199 interior, 23 + 23 + 19 + 19 doors and 8 headlights. The shipped SUV has 2,100 cubes, 11,197 faces and about 20 atlas files of 512 x 256, or about 10 MiB decoded. Oversized entity textures previously caused an iPad memory kill (0252).

The prototype reaches 3.16 blocks forward, about 3.28 blocks rearward including the spare, and about 1.37 blocks to either side over the mirrors. Its roof is 38.4 px or 2.40 blocks high, against 2.376 blocks shipped, within the 0.30-block allowance of 0170.

Automatic lossless reduction alone preserves the look but has limited savings and does not address painted regions. A hand rewrite to a fixed small budget could save more but would take substantial work and risk visual drift. The owner chose two stages: measure and apply automatic lossless reduction first, then consider individually measured, owner-approved moves from geometry to texture. This allows further savings while retaining control of appearance.

## Decision

1. Commit a versioned snapshot under `tools/templates/suv_rubicon/` as the porting input. It records cube origin, size, pivot, rotation, bone, material, painted region and face UV hints. The Python generator reads it, reduces it and generates the bones, geometry and atlases; the prototype's JavaScript drawing code is not ported. Export painted regions and alpha masks as bitmaps alongside their cubes. The 1,394 frozen region bitmaps are stored at 8 texels per model pixel, totalling 3.8 MiB decoded, and resampled to 4 texels per model pixel unless part 8 measures a different density. The packing tool chooses atlas sizes. Thin alpha-cut plates remain cubes; lit and blended surfaces retain appropriate materials.
2. Stage 1 applies lossless passes: cull buried faces within a bone under 0256, excluding bones that can bind blend materials; remove proven never-visible faces in named, tested passes; and merge touching cubes of the same bone and material only when volume and painted surfaces are preserved. Rotated cubes must also share rotation and pivot. Record cubes, faces and unique atlas texels before and after each pass per bone. Test the reduction rules and record the face-cull and render-budget fixtures.
3. Stage 2 measures each proposed detail-to-texture move against the stage 1 result. Candidates include fender lamp louvres, the eight grille slots, roof ribs, vent mesh, tyre lugs, cowl vent and lamp lens bands. Silhouette features, including arches, fender noses, hood profile, windshield and bumper, are never candidates. Apply a move only within the measured tolerance in every view and after the owner approves the list in part 14 (#2668).
4. Partition geometry and textures into fixed, paint and lit passes as in 0251 and 0252. Store fixed texels once, share identical and mirrored regions using signed UV sizes, and drop fully transparent faces except on headlights, tail lights and glow bones. Use `UniformMer` `[0, 0, 90]` for uniform paint MER. Only the `body` swatch takes dye; hardtop and ribs retain their swatches, and other materials map to existing `suv_palette` swatches. Keep sixteen dyes and the khaki default, headlights and beams.
5. Re-derive the SUV envelope and seats from the exported body using the rotated eight-corner method of 0217, including collision, probes, placement, roof tent anchors and flight axle. Spike units are final model pixels: 16 px per block, ground at y = 0, front at -z and the vehicle's right at +x. There is no `SIZE_SCALE` after the swap. Retain the `root`, `body`, `wheel_*`, `door_*`, `headlights` and `seat_0` through `seat_3` bone contract and `exhaust` locator, four seats with the driver at front right, door animation and flight and submarine wheel folding. Refit the seats and interior for head clearance and first-person visibility; do not relax head clearance tests. Part 11 (#2665) retains the old interior modules, and part 13 (#2667) replaces them with the snapshot interior.
6. Compare the generated Bedrock geometry and atlas with the prototype using the same 20 reference cameras and one renderer: the prototype's three.js shot tool with a Bedrock loader. Part 7 (#2661) records a fixed changed-pixel tolerance per view and region from the stage 1 measurement. Measure decoded bytes with the texture memory test and cubes and faces with the render-budget fixture. The owner checks devices in part 17, including the iPad memory scenario and PC.
7. Propose ceilings of 2,600 cubes and 14,000 faces, with no more decoded SUV texture bytes than the shipped SUV. Do not raise `ENTITY_TEXTURE_BUDGET_BYTES` above 152 MiB. The owner sets the final cube ceiling after part 7 reports its measurements; if stage 1 misses the budget, stop and report the numbers. Do not change driving tuning or other vehicle kinds. Omit logos, lettering and names; keep eight grille slots and a blank plate.

## Consequences

The generator remains the source of the shipped model, but the snapshot, reduction passes, atlas packing and render comparison add tooling and maintenance. Splitting geometry into passes can increase exported cube counts, and the proposed budgets must be measured on the generated result. The texture limit guards decoded bytes rather than all client memory; device checks remain necessary.

Between parts 11 and 13 the new exterior uses the old interior and a stop-gap envelope that encloses the body. Existing tests must remain green without relaxation. No release is cut in that interval; release waits for part 17 and the owner's device check. Lossy detail moves require explicit owner approval even if they meet the numerical budgets.

Revisit the reduction and budgets if stage 1 cannot meet them, the measured render differences exceed tolerance, head clearance or visibility cannot be maintained, or device checks reveal unacceptable memory use or appearance. Record the measurements and seek the owner's decision before trading away further detail or changing the ceiling.
