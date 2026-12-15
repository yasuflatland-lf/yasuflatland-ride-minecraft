# 0265. Build vehicle models from plates and textures

- Status: Accepted
- Date: 2026-12-12
- Related: [0009](0009-vehicle-model-conventions.md)
- Related: [0147](0147-light-the-lamps-with-a-pbr-emissive-layer.md)
- Related: [0163](0163-a-glossy-clear-coat-sports-boat-hull.md)
- Related: [0167](0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md)
- Related: [0252](0252-budget-client-entity-texture-memory.md)
- Related: [0256](0256-cull-buried-faces-at-generation.md)
- Related: [0264](0264-sports-boat-plate-model.md)

## Context

The four driven vehicles grew under separate decisions, and each paid for detail in a different way. Measured on `main` at 40f4144d5 after `pnpm generate`:

| Geometry           | Cubes  | Faces  | Thinnest side 0.5 px or less | Cubes rotated on two or more axes | Decoded textures   |
| ------------------ | ------ | ------ | ---------------------------- | --------------------------------- | ------------------ |
| `suv`              | 2,100  | 11,197 | 51%                          | 34                                | 10.0 MiB, 20 files |
| `camper`           | 12,795 | 61,488 | 92%                          | 1,739                             | 13.7 MiB, 6 files  |
| `sportsboat`       | 1,294  | 5,261  | 84%                          | 1,067                             | 4.75 MiB, 9 files  |
| `sportsboat_paint` | 193    | 406    | 97%                          | 180                               | (included above)   |
| `scooter`          | 2,990  | 14,940 | 100%                         | 2,481                             | 97.1 MiB, 19 files |
| `scooter_paint`    | 1,641  | 3,034  | 100%                         | 1,494                             | (included above)   |

Decoded bytes count every PNG whose name starts with the vehicle name, at four bytes per texel (0252).

The sports boat redesign (0264) built the hull, deck and helm from alpha-cut plates, split paintable and fixed texels into separate passes, and originally fit in 1,489 cubes and 11.2 MiB. The owner accepted it on an iPad. Removing the scooter's modeled tyre tread, hidden tyre sides and fender bead cut 950 cubes (b304f3489).

The unmerged SUV density spike (`spike/suv-density-experiment`, closed draft #2691) tried the remaining levers on the SUV. It painted the tyre tread on the carcass crown instead of building tread blocks. It made the alpha-tested atlases binary, because faint partial-alpha decals drew as blotches under `entity_alphatest`. It sampled the door paint at 3 texels per model pixel. It lowered the paint roughness to 16. On 2026-12-12 the owner saw a gloss highlight on the iPad at roughness 16 on both the boat and the spike SUV, while roughness 90 looked flat. The spike build also showed dark diagonal dithered smears on the body whose cause was not isolated. The preview renderer has no PBR, so it cannot show gloss.

The SUV Rubicon spike first froze an unconstrained export of 4,553 cubes with regions stored at 8 texels per pixel, and then had to plan stages to reduce it. Plates were already the majority of every model; the cube count came from splitting large surfaces into many small plates and from building small detail as geometry.

## Decision

Apply these guidelines whenever a pull request adds or reworks geometry or textures of the SUV, camper, sports boat, scooter or a vehicle kind added later. They do not require reworking a model that a pull request does not otherwise touch.

Geometry:

1. Build flat and gently curved surfaces from thin plates (`tools/plate_kit.py`), not from solid blocks. Give each plate UVs only for the faces that can be seen.
2. Cover each large surface with as few plates as its silhouette allows. Approximate a curve with a few large plates rather than many narrow strips.
3. Do not rotate cubes merely to step along a curve. Every cube with two or more rotated axes belongs to a registered assembly (0167); keep those assemblies few and large.
4. Run the generator through `face_cull` (0256) and drop fully transparent faces after packing (0252). Same-bone culling cannot see across bones, so avoid splitting one surface across bones without a reason such as a moving part.

Textures:

5. Draw small detail (tread, seams, bolts, grilles, gauges) in the texture instead of building it as cubes.
6. Set texel density per region, highest where the player looks from close range (doors, fenders, grille, dashboard, seats) and lower on surfaces that are rarely seen. Raising density across the whole atlas grows every paint copy at once.
7. Split paintable and fixed texels into separate passes so all paints share the fixed atlas (0252). Tint a shared shaded atlas with the engine dye colour (0266). Bake a separate atlas when the default needs a custom colour, as on the SUV and sports boat (0264). Share identical and mirrored regions, including left-right pairs, once in the atlas.
8. Keep alpha-tested atlases binary: every texel is alpha 0 or 255. Use blending only for glass.

Materials:

9. Set gloss through the MER roughness of a uniform or per-region texture set; it costs no geometry or texel density. Judge it on a device, because the preview renderer has no PBR.
10. Put emissive parts in their own lit pass with its own compact atlas (0147, 0252) instead of adding an emissive channel to the whole model.

Measurement and order of work:

11. Before building, set a cube and face budget for the vehicle in its render-budget fixture and a texel density per region. Choose the density from the iPad viewing distance of a few blocks and record it in the vehicle's spec.
12. For every change, compare the cube, face and decoded byte counts and the same preview camera images before and after. Numbers alone miss broken visuals, and images alone miss cost.
13. Build within the budgets from the start, with plates and textures. Do not first build an unconstrained high-detail source and then reduce it.
14. Check device-only behaviour (gloss, mipmapping, PBR, alpha edges) on an iPad early in a redesign, once, before the detail work.

## Consequences

The sports boat shows how to partition fixed, painted and lit surfaces. The scooter shows how to apply that split to engine-tinted paint (0251, 0266). Its ivory atlas stores shared curvature shading, which the dye colour multiplies. A vent panel uses complementary alpha masks on the same polygon so the chrome and tinted bodywork meet without doubling the visible surface. The wheel discs draw the whitewalls, nuts, washers and dish relief into alpha-cut quadrants. The headlamp uses opaque plates behind the fixed bezel to fit the round opening with the existing lamp material. The plate rebuild reduced the tinted baseline from 4,785 to 1,955 shipped cubes and from 13,983,200 to 2,652,368 decoded texture bytes. The finished model ships 3,577 UV-bound faces with zero visible coplanar pairs across its three geometries. The owner checked the final plate build on an iPad on 2026-12-13 and reported no problem. Individual manual checks have no recorded results.

The camper base geometry has 3,862 cubes and 17,838 faces, including 63 compound-rotated cubes. Plate merging and fewer compound assemblies (guidelines 2 and 3) apply first. Its single texture means paint splitting does not apply. The SUV now uses fixed, paint, lit and glass passes. Its 1,436 source cubes produce 1,460 shipped cubes and 3,333 UV-bound faces. The 16-cube console uses separate lever geometry and draws the gate plate, cup holders and parking brake on the tunnel top. The tinted and baked khaki atlases use roughness 16 and metalness 0. The interior uses 221 of its 250 source cubes. The whole SUV is within its 1,600-cube and 4 MiB decoded texture budgets. The cockpit awaits iPad review.

The [vehicle modeling guide](../vehicle-modeling.md) describes how to apply the guidelines to reductions and new models. [The material alpha test](../../tests/packs/materialAlpha.test.ts) rejects partial alpha sampled by alpha-tested materials and transparent black sampled by `entity` on resolved per-face UVs. The render budget, texture memory, coplanar face and compound rotation tests check their respective limits. The 3 texels per pixel and roughness 16 values come from one spike and one device; record a vehicle's chosen values in its spec rather than treating them as universal. Revisit the gloss guideline if the dithered smears seen in the spike SUV turn out to come from low roughness.
