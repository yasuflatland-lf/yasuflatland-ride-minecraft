# Vehicle modeling guide

Use these techniques to reduce an existing vehicle model or build a new one within its budget.
[ADR 0265](adr/0265-build-vehicle-models-from-plates-and-textures.md) and the model and previews spec
define the [geometry](specs/model-and-previews.md#vehicle-model-geometry-guidelines),
[texture and material](specs/model-and-previews.md#vehicle-model-texture-and-material-guidelines),
and [measurement](specs/model-and-previews.md#vehicle-model-measurement-and-order-of-work) rules.

## Reducing an existing model

1. Count shipped cubes by area and construction, then record UV-bound faces and decoded texture bytes.
   [Render budget](specs/model-and-previews.md#render-budget)
2. Capture the baseline from the shipped files. Save close-ups and note the bone envelopes, moving-part
   clearances, pivots, locators, rider contact heights, and which bones light, hide or turn.
3. Inventory what players see, including trim gradients, lamp colours, glyphs, dial ticks, bosses and
   tilt angles. Sample the metalness, emissive and roughness (MER) values for each finish.
4. Consider separating generator groundwork and paint changes from geometry. Use the tip of the paint
   change as the geometry baseline so the measurements show what each change saved.
5. Allocate cubes by area and keep room for visual fixes. Try a curved painted area first, then review
   it on a device before applying the technique to the rest of the model.
6. Compare the assembled model with the baseline. Use fixed cameras where possible and include close-ups,
   underside and rider views. When the camera refits each model, compare dimensions separately.
   The [vehicle compare command](../tools/vehicle_compare.py) provides these measurements and
   side-by-side previews for registered targets. Run `python3 tools/vehicle_compare.py scooter --base REF`
   for the scooter.
7. Check the joints between areas and bones at rest, partway through travel and at full travel. A bounding
   box can miss a reversed tilt, squared-off silhouette or a new collision halfway through a fold.

For a series of area changes, generator modules can land unwired and switch over together, which keeps
previews and pack outputs unchanged until the switch. Each pull request that touches `tools/` still
needs a Resource Pack version bump, and CI checks that committed generated outputs match the source
in every pull request. Consider having the generator delete the textures it retires.

## Building a new model

1. Start with the budget and region density in the [measurement rule](specs/model-and-previews.md#vehicle-model-measurement-and-order-of-work).
   Estimate coils, rails, levers and other parts that need depth from several angles before allocating cubes to surfaces.
2. Pick the material for each pass before designing cut-outs. Check the actual render controller and the
   material it binds to each bone. Try the paint and lamp passes on a device before adding fine detail.
3. Build the main silhouettes, then choose where details belong. A small set of plates can often replace
   rows of strips, and a shared tile can carry the hardware detail on several surfaces.
4. Assemble the moving parts and inspect their joins and clearances. Check asymmetric art on exported
   faces and include the moving poses and lamp states in the device checklist.

## Techniques

### Discs, rims and parts seen against the background

- Try a flat alpha-cut disc for concentric rings, screws and painted relief. Quadrants can share mirrored
  tiles. Keep the revolved bands that change the outline or add depth visible from an angle.
  Both alpha-cut discs and cut-out rims need an alpha-tested material on their bones. The SUV fixed
  pass binds `entity_alphatest`. Its lit pass uses `entity_emissive_alpha`, which reads alpha 0
  as glow. Move camper cut-outs to a pass that binds its `cutout` material (`entity_alphatest`).
- Facets multiply the cost of each profile band. Choose both from the visible chord length and cross
  section. A cut-out rim can use a plate per chord with the inner gap hidden by the inset part.
- For a round lamp on an opaque material, fit opaque strips behind a bezel and hide their ends under it.
  Keep the silhouette of wires, springs and toothed fins with bars or boxes.
  [Wheel construction](../tools/scooter_running.py), [bezel and lens construction](../tools/scooter_head.py)

### Surface detail, density and finish

- Use the thinnest painted stroke to pick a starting density. Compare it with the original art and raise
  the resolution only on the plate carrying the stroke. Plain surfaces can often share a swatch or tile.
- Try merging nearly coplanar cells and cutting the outline from one rectangular tile. For stair-stepped
  edges, try aligning the raster axis with the long edge or putting the outline on the plate boundary.
- A region with one MER finish gives painted trim the same finish as its panel. Reuse the old gradient
  tile when possible and compare the exported finish values for chrome, paint and glass separately.
- Many distinct tiles can make packing slow even when the final atlas fits. Consider timing a cold build
  with `YASU_ATLAS_PACK_CACHE=0`. [Atlas packer](../tools/atlas_pack.py)

## Traps

### Plates can disappear, separate or expose a gap

[The plate kit](../tools/plate_kit.py) drops polygons under `min_area` without an error. Count what was
submitted and what was emitted when a bevel or end cap disappears. The default bleed can paint beyond
the outline. Where shared corners are important, try triangulation and check the exported corners.
`Kit.quad` can project a slightly nonplanar quad onto a single plane, moving those corners.

After assembly, look inside seams, tube ends and junctions between moving and fixed parts. Try a
magenta background and a brightly coloured marker inside a suspect shell. Check that the marker
appears when the cover is removed. Inspect steering and folding positions from several directions.

The scooter's buried-face policy needs opaque cubes with all faces present as occluders, so it removes
little from cut-out plates. Inspect the back faces and parts inside closed cases in the builder.
[Buried-face pass](../tools/face_cull.py), [scooter generator](../tools/gen_scooter.py)

### A clean preview can hide a material or UV problem

[The preview renderer](../tools/render_preview.py) has no PBR, draws the listed faces from both sides and
handles alpha differently by scene. The vehicle views also mirror X and shade with inward normals.
Check facet shading with outward normals before compensating for face light in textures. A shared
smooth shading field can help avoid visible creases between adjacent plates.

The [material alpha test](../tests/packs/materialAlpha.test.ts) checks sampled texels of resolved per-face
UVs for transparent black on `entity` and partial alpha on `entity_alphatest*`. On an opaque lamp
material, a transparent black cut-out can appear as a dark patch behind the lens. A lamp face left
on the body can stay dark. Inspect the visible lamp surfaces with lights on and off.

Check distinctive asymmetric texels, such as lettering or a gradient, against the exported model side.
[Plate export](../tools/plate_export.py) assumes a mirrored X conversion frame.
For textured plates that overlap, inspect the colours where the faces actually meet. The
[coplanar test](../tests/packs/coplanarFaces.test.ts) compares mean face colours and can miss local differences.

Prefer shipped pack files and literal expectations for feature checks. Where two passes use complementary
masks, check for holes as well as overlaps. A deliberate in-memory change can show which defect an
assertion detects. Use close-ups from the final revision. It helps to record each device checklist result.

## Measured values (scooter, 2026-12)

| Measurement                            | Before     | After     | Source                                                                                         |
| -------------------------------------- | ---------- | --------- | ---------------------------------------------------------------------------------------------- |
| Shipped cubes, whole vehicle           | 4,785      | 1,955     | [Close-out #2723](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2723)    |
| Decoded texture bytes, tinted baseline | 13,983,200 | 2,652,368 | [Close-out #2723](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2723)    |
| Shipped cubes, running gear            | 1,695      | 406       | [Running gear #2717](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2717) |
| Shipped faces, running gear            | 9,696      | 744       | [Running gear #2717](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2717) |

Each wheel went from 777 to 159 cubes. The finished wheel uses 72 tread and shoulder plates.
The running gear disc hardware is drawn at 34 texels per front-wheel pixel.
[Running gear #2717](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2717)

The scooter series planned an owner choice between side-by-side versions for an area more than 10%
over budget. [Series plan #2694](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/issues/2694)

The final iPad check recorded a general verdict on 2026-12-13. Individual checklist results were
unrecorded. [Close-out #2723](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2723)

## Worked example: SUV glass and paint

Keep translucent windows on the same door bones and pivots as the cards and skins. In the SUV, the
glass pass blends over the fixed interior, while the form animations reveal opaque seals behind the
glass underwater. That lets a single door animation serve both surfaces and keeps partial alpha out
of the paint atlas. Compare the baked khaki and engine-tinted white in all four poses with
`python3 tools/vehicle_compare.py suv --base REF`. In game, watch the panes and trim while opening
each door and switching forms. [SUV plate model](specs/model-and-previews.md#suv-plate-model)

## Open work

- The [plate adapter](../tools/scooter_plates.py) is scooter-specific. Other vehicles can reuse the
  techniques with their own generator and review views.
- Frame rate remains unmeasured.
- The hole probe still requires assembling a scene by hand. The repository has no command for it.
