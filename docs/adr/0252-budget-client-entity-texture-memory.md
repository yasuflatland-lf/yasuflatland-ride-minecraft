# 0252. Budget client entity texture memory

- Status: Accepted
- Superseded in part by: [0266](0266-tint-the-scooter-paint-with-the-engine-dye-colour.md): scooter paint storage and preview colour
- Date: 2026-11-19
- Extends: [0193](0193-shared-texture-tooling.md): decoded texture memory and content deduplication
- Extends: [0251](0251-add-the-scooter-kind.md): appearance-preserving scooter texture allocation

## Context

The iPad client was killed for memory shortly after joining from v0.54.0. Bisection on a seeded DEFAULT world at view-distance 32 found no crash without the add-on or with v0.53.0; v0.57.0 crashed within 30 seconds. The same v0.57.0 with only scooter textures downscaled did not crash. Its 17 colour textures and 17 MER maps at 2048 x 1951 occupied about 518 MiB decoded, 91 percent of the Resource Pack. Clients load these textures on joining even when no scooter is visible. A device run with about 162 MiB of scooter textures plus the rest of the pack joined at view-distance 32 without crashing; 208 MiB is the resulting validated total ceiling, not a guarantee for every device or world.

Of 27,816 scooter faces, 20,550 already sampled shared swatches. Roughly 1,600 alpha-masked outline plates occupied about 94 percent of the atlas. Identical and mirrored region sharing reduced unique atlas area by about 35 percent; 15,844 faces already used negative UV sizes. Lit bones sampled only 0.78 percent of the full atlas. Paint occupied 62 percent, with the other 38 percent repeated across paints. Duplicate colour and MER files also occurred across the other generators.

With the plate boat (0264), the measured total across entity and attachable textures was 154,057,216 bytes (146.920410 MiB), including 11,794,816 bytes for the boat and its monitor.

## Decision

`tests/packs/textureMemory.test.ts` collects every texture referenced by `description.textures` in Resource Pack `entity/**/*.ce.json`, plus each string-valued `metalness_emissive_roughness`, `heightmap` and `normal` companion in its texture set. Texture paths omit the extension. Companion names resolve beside the texture set. Count each distinct PNG once at four decoded bytes per texel. The test excludes absent vanilla player textures (`steve` and `cape_invisible`). It reports other missing files as errors.

With one tinted scooter atlas (0266), the plate-built scooter, and the camper mirrors drawn in the base pass (0234), the measured total is 36,385,184 bytes (34.700 MiB), including 1,637,808 SUV bytes and 2,652,368 scooter bytes. The scooter total counts fixed colour and MER at 1600 x 148 each, paint colour at 1022 x 176, and lit colour and MER at 370 x 13 each. The camper keeps its 1020 x 587 base colour and MER maps. Moving lamps and discs to a separate geometry with two 8 x 58 maps reduces the camper total from 9,579,840 to 4,793,632 bytes. Ratchet the camper ceiling in 256 KiB steps to 4,980,736 bytes (4.75 MiB), below the 6 MiB target. Set `ENTITY_TEXTURE_BUDGET_BYTES` to 40 MiB. Ratchet the scooter ceiling down in 256 KiB steps, currently 2,883,584 bytes (2.75 MiB), below the 10 MiB target. Assert both that the total fits and that the budget never exceeds 208 MiB. To update it, measure all collected files, round the total up to the next multiple of 8 MiB, and record the measurement. If the measurement exceeds 208 MiB, stop and report it in the issue; do not raise the ceiling.

A second test fails when two distinct files hold identical decoded pixels within the same role: a colour texture is identified by the pair of its pixels and its MER pixels or uniform MER value, because the client resolves a texture set by the colour path (0193), and a MER map is identified by its pixels alone. PNG compression does not affect equality. Both tests report the ten largest files with decoded MiB so failures identify useful reduction targets.

A variant may explicitly use `UniformMer` when every sampled texel in its pass has the same MER value. Write that value as a `[metalness, emissive, roughness]` list in the Bedrock texture set, without a companion PNG; do not infer uniformity automatically. Compare uniform MER values by value when deduplicating (colour, MER) pairs. The scooter paint atlas uses `UniformMer(MER_BY_MATERIAL[Material.PAINT])`, producing `[0, 0, 90]`; the fixed pass retains its MER PNG. Existing leftover cleanup removes `scooter_paint_mer.png` and reports it stale under `--check`. A separate MER map at the current paint atlas dimensions would use 719,488 decoded bytes. The sports boat uses `UniformMer` with [0, 0, 16] on every paint texture set. Its fixed surfaces and switched headlamps have separate MER maps.

Use shared regions and mirrored UV mappings for identical texels. Give lit passes their own geometry and compact atlas, and partition fixed and paint faces into their own geometries so fixed texels are not repeated for every paint. Preserve the sampled texels of every shipped face in every paint and render pass. Storage-only changes preserve committed preview pixels. Deliberate appearance changes, including the scooter dye tint (0266) and plate rebuild (0251), regenerate the previews. The preview renderer and `pnpm model:check` verify those pixels (0193).

After packing and relocating UVs, use `partition_geometry` to assign every scooter source face to exactly one of the fixed and paint passes. Use `select_faces` on each partition to drop fully transparent faces before finishing the passes. A face is clear when every texel in its `UvRect.texels()` rectangle has alpha 0 on its pass atlas. Both passes use alpha testing, so those faces draw nothing. Drop a cube from the pass when all its faces are removed. Keep every face of `headlights`, `tail_lights` and `glow_*` in their respective passes because those bones use materials without alpha testing.

Repack the paint atlas with one region per distinct retained-face texel rectangle. This drops unreferenced texels inside sheets. Within each `share_key` group, store identical or mirrored rectangles once and relocate face UVs to their shared slot. In the original repack, packing the rectangles without sharing saved 357,038 texels and sharing saved a further 402,010. The atlas shrank from 1168 x 1992 to 1302 x 1204, saving 3,036,192 decoded bytes per stored paint. Keep the retained geometry, quads and absolute UV sizes intact. Preserve transparent borders inside each rectangle and use signed UV sizes to account for placement flips.

The owner chose multiplicative tint for the scooter after the iPad comparison (0266). Rebuilding outlines with SUV-style geometry changes silhouettes and adds about 27,000 cubes, so it is rejected. Downscaling provided diagnostic evidence but changes appearance and is not the production solution.

## Consequences

Pack tests prevent future models from silently consuming the device-tested memory allowance or duplicating colour and MER content. The budget has 5,557,856 bytes (5.300 MiB) of headroom over the measured baseline, and new textures may require sharing or pass partitioning. Decoded RGBA size is a reproducible guard, not a measurement of total GPU or process memory; mipmaps and engine allocations are outside it. Revisit device evidence if rendering or loading changes, while keeping the 208 MiB ceiling for this policy.
