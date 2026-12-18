# Vehicle modeling guide

Use these techniques to reduce an existing vehicle model, build a new one, or rebuild a shipped one
within its budget.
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
   for the scooter, `python3 tools/vehicle_compare.py camper --base REF` for the camper, or
   `python3 tools/vehicle_compare.py sportsboat --base REF` for the sports boat.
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

## Rebuilding a shipped model

Rebuild rather than reduce when the source has defects in its shape or alpha masks, which no texel
density repairs. The SUV was rebuilt after a plan to reduce a frozen 4,553-cube export was dropped.

1. Give each area a cube allocation before modeling and declare it in the area module.
   [The area budget check](../tools/area_budget.py) fails generation above it, so moving reserve cubes
   to an area is a visible edit. Treat the numbers as targets: the look wins, and the owner decides on
   an area more than 10% over.
2. Build one slice to final quality and check it on a device before the rest. The SUV pilot was the
   front-left quarter, with a wheel, a fender, a door, a headlight and a sample of every pass. It ran
   as test pack entities side by side, one per paint roughness.
   [Pilot #2736](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2736)
3. Shape the model wherever iteration is fastest. The SUV used an untracked browser prototype with a
   copy of the plate kit, judged against reference photos through fixed cameras with 50% blends.
   - Make both sides compute the same numbers. `plate_kit.js_round` reproduces `Math.round`, and the
     prototype carried its own copy of Python's `hypot`.
   - Freeze each approved area with its SHA-256, port it line by line, and compare cube records, tags
     and texture bytes against the freeze. Pin a digest of the generated Python records and tags in
     a test, so CI holds the port without the prototype. Once the port ships, delete the comparison
     with the freeze and any digest taken in the prototype's frame. Keep the digest of the generated
     records and tags: geometry outputs are untracked, so it is the only check that sees changes the
     previews and render-budget counts miss. [Example](../tests/tools/suvPlateBody.test.ts)
   - Git does not carry untracked prototypes and freezes, so each worktree holds its own copy. Copy
     them back and archive them before removing a worktree.
4. Build the new model beside the shipped one, as a test pack entity, with one generator module per
   area. Shipped packs and previews stay unchanged while areas land separately.
5. Sweep the moving parts before freezing the shell they move against, ignoring transparent texels.
   The SUV froze its body before its doors. A one-degree sweep then found the lower door cards meeting
   the floor and sill, which stayed an open issue because fixing it meant reopening the shell.
   [Open issues](specs/model-and-previews.md#open-issues)
6. Derive what depends on the shape from the model: collision box, probes, seats, mounted accessories
   and animation offsets. Search for other generators that import the old dimensions.
   [Envelope](../tools/suv_plate_envelope.py), [animation](../tools/suv_plate_anim.py),
   [ADR 0267](adr/0267-derive-the-suv-envelope-from-plates.md)
7. Switch in one pull request: geometry, textures, render controller, Behavior Pack paint groups,
   envelope, accessories, animations, previews and icons. Check the whole vehicle on a device. Then
   delete the old generator, pin the final budgets and update the docs.

The camper generator already separated the model into areas. The fridge piloted the plate adapter,
then the front, cab seats, shower and dashboard landed one area at a time on `main`. Each merge
shipped the lighter model. The areas were built directly in Python and reviewed with the camper's
comparison cameras. This approach fits a rebuild that preserves the existing entity, dimensions,
animations and gameplay.

Keep the camper's opaque `entity` base material and assign `entity_alphatest` to the bones that
need binary cutouts. The base render controller gives `body_cutout`, the fridge doors and the cab
seats that material. Opening or moving the doors still carries the cutout artwork with them.
The front's bezels can use cutout plates while the lenses stay radial swatch boxes. Keeping the
lamp faces on solid swatches lets the lit pass copy them with their UV offsets into its compact
atlas, where alpha controls glow. [Camper render budget](specs/camper.md#camper-render-budget)

## Testing a new plate-built vehicle

Start one Python worker per Vitest file with `startPythonWorker()`. Each request gets fresh script
globals, but imported modules persist. Put the fixture in `tests/support/` and cache the painted
vehicle in the module, as in `tests/support/suv_fixtures.py`. Each file that needs texels then
paints the vehicle once. Return immutable values and deep-copy mutable results such as exported
geometry. Keep fixture imports out of `tools/`. Compare the fixture with a fresh build as in
`tests/tools/suvFixtures.test.ts`.

Add the builder to `heavyBuilders` in `scripts/python-tests.json`. Set `name` to the builder's
function name. Use a name unique across all function calls in `tests/`. The lint checks every file
there and matches the bare name regardless of the module. Use `build_<vehicle>` and avoid `build`.
The SUV already registers `build_car`. Set `replacement` to the fixture call and `allowedFiles` to
the fixture and its test. Make the builder accept `textures=False` and pass it literally on the call
for shape, position and tag checks. Add one test that compares the untextured build with the
painted fixture. Compare the cubes, including texture sizes, and tags. Ignore only the texel
bytes. This verifies that untextured builds are valid for shape checks. Follow the example in
`tests/tools/suvPlateModel.test.ts`. Read texels, including alpha, only through the fixture.

If a test changes a module-level registry or setting, give it a private copy, restore the state
as `surfaces()` does in `tests/support/camper_surface_fixtures.py`, or patch it for one request.
Use a separate worker if the test calls a cached fixture while the change is active, as in
`tests/tools/suvFixtures.test.ts`. The cached result survives when the state is restored.

See [Python test worker and painted SUV fixtures](specs/testing-and-ci.md#python-test-worker-and-painted-suv-fixtures)
and [Python test lint](specs/testing-and-ci.md#python-test-lint).

## Techniques

### Discs, rims and parts seen against the background

- Try a flat alpha-cut disc for concentric rings, screws and painted relief. Quadrants can share mirrored
  tiles. Keep the revolved bands that change the outline or add depth visible from an angle.
  Both alpha-cut discs and cut-out rims need an alpha-tested material on their bones. The SUV fixed
  pass binds `entity_alphatest`. Its lit pass uses `entity_emissive`, which reads alpha as the
  glow mask and does not cut out, so keep lit faces free of cut-outs. Move camper cut-outs to a pass
  that binds its `cutout` material (`entity_alphatest`).
- Facets multiply the cost of each profile band. Choose both from the visible chord length and cross
  section. A cut-out rim can use a plate per chord with the inner gap hidden by the inset part.
- For a round lamp on an opaque material, fit opaque strips behind a bezel and hide their ends under it.
  Keep the silhouette of wires, springs and toothed fins with bars or boxes.
  [Wheel construction](../tools/scooter_running.py), [bezel and lens construction](../tools/scooter_head.py)

For slanted or curved silhouettes, use [smooth panels](../tools/smooth_panels.py) in the `zy` or `xy` plane.
Strips alone leave visible steps. Reduce a sampled curve to chords with `simplify`, then use `edge_plates`
for an open skin with material to the right as you trace it. Keep each turn at or below 170 degrees
to bound the joint extensions. For a filled panel, trace the outline
counterclockwise and choose a strip direction that crosses the panel in one interval per line.
`outline_plates` hides the strip ends inside the slanted plates and reports its conservative thickness limit
when the requested thickness exceeds it. At a corner sharper than 90 degrees, the tip is blunted by at most
`thickness / sin(corner angle)`, so a thinner plate keeps the tip sharper.
Angles use the build frame (+x right). The bulldozer generator's `mirror_x` converts the plates to the game frame.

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

Bleed margins can make two plates coplanar where their outlines only touch. Set `margin=0` on plates
that butt together, or move one by 0.02 px.
[Coplanar faces](specs/model-and-previews.md#coplanar-faces)

After assembly, look inside seams, tube ends and junctions between moving and fixed parts. Try a
magenta background and a brightly coloured marker inside a suspect shell. Check that the marker
appears when the cover is removed. Inspect steering and folding positions from several directions.

The scooter's buried-face policy needs opaque cubes with all faces present as occluders, so it removes
little from cut-out plates. Inspect the back faces and parts inside closed cases in the builder.
[Buried-face pass](../tools/face_cull.py), [scooter generator](../tools/gen_scooter.py)

### Shapes can crease, serrate or merge

These came from the SUV plate series.
[Pilot #2736](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2736)

- Splitting a twisted facet into triangles left a jagged crease along the flare top. Subdividing it
  across removed the crease.
- Angled tyre shoulders serrated the silhouette until they became rectangles aligned to the texel
  grid. A rounded alpha-cut window opening stair-stepped until its frame became grid-aligned strips.
- The grille slots use density 3 with one-texel rims and webs. A review of preview crops read the
  eight slots as about sixteen thin bars, although the owner accepted the car on an iPad. Try two
  texels or more when repeated frames must read separately.
  [Front #2766](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2766)

### Mirroring can add a rotation axis

When mirroring a plate across x, choose the local axis to reverse so the copy gains no second
rotation, and flip its UVs when the reversal flips the texels. A horizontal SUV plate reversed on the
wrong axis became a compound rotation. [`_mirror`](../tools/suv_plate_model.py),
[compound rotations](specs/model-and-previews.md#compound-rotations-only-in-registered-assemblies)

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

## Measured values (SUV, 2026-12)

| Measurement           | Before     | After     | Source                                                                                      |
| --------------------- | ---------- | --------- | ------------------------------------------------------------------------------------------- |
| Shipped cubes         | 2,100      | 1,401     | [Close-out #2770](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2770) |
| UV-bound faces        | 11,197     | 3,150     | [Close-out #2770](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2770) |
| Decoded texture bytes | 10,485,760 | 1,637,808 | [SUV plate model](specs/model-and-previews.md#suv-plate-model)                              |

The owner checked the whole car on an iPad and reported no problems.
[Close-out #2770](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2770)

## Measured values (SUV cockpit, 2026-12)

| Measurement           | Before    | After     | Source                                                                                      |
| --------------------- | --------- | --------- | ------------------------------------------------------------------------------------------- |
| Interior source cubes | 189       | 221       | [Close-out #2825](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2825) |
| Shipped cubes         | 1,401     | 1,460     | [Close-out #2825](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2825) |
| UV-bound faces        | 3,150     | 3,333     | [Close-out #2825](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2825) |
| Decoded texture bytes | 1,637,808 | 2,658,976 | [Close-out #2825](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/pull/2825) |

The counts and the two driver views come from `python3 tools/vehicle_compare.py suv --base REF`
against the baseline `21dcd3b00`.

## Measured values (camper, 2026-12)

The baseline is `458cd30bc`. Area counts come from the base geometry. Each per-face UV entry
counts as one face, and each box UV counts as six. The separate drawer-item geometry is outside
these counts. [Series close-out #2789](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/issues/2789)

| Measurement                      |          Before |          After |
| -------------------------------- | --------------: | -------------: |
| Fridge cubes / faces             |  3,193 / 12,433 |       89 / 454 |
| Front cubes / faces              |   1,422 / 7,157 |    270 / 1,182 |
| Cab seat cubes / faces           |   1,002 / 5,472 |      116 / 550 |
| Shower cubes / faces             |     965 / 5,179 |       54 / 193 |
| Cab cubes / faces                |     925 / 4,625 |       39 / 140 |
| Five rebuilt areas               |  7,507 / 34,866 |    568 / 2,519 |
| Whole base geometry              | 10,801 / 50,154 | 3,862 / 17,838 |
| Separate lit geometry            |               — |      149 / 888 |
| Base and lit geometries combined | 10,801 / 50,154 | 4,011 / 18,726 |
| Decoded camper texture bytes     |      14,369,760 |      6,012,832 |

At the baseline the mirror, lit and glow passes all reused the base geometry, so the combined row
counts it once. The lit and glow passes now draw the separate lit geometry, and the mirror pass is
gone.

At the end of the camper series, the Resource Pack used 37,604,384 decoded bytes for its client
entity textures, including the camper. The
[camper render budget](specs/camper.md#camper-render-budget) records each area's source allocation
and plate densities.

## Worked example: SUV glass and paint

Keep translucent windows on the same door bones and pivots as the cards and skins. In the SUV, the
glass pass blends over the fixed interior, while the form animations reveal opaque seals behind the
glass underwater. That lets a single door animation serve both surfaces and keeps partial alpha out
of the paint atlas. Compare the baked khaki and engine-tinted white in all four poses with
`python3 tools/vehicle_compare.py suv --base REF`. In game, watch the panes and trim while opening
each door and switching forms. [SUV plate model](specs/model-and-previews.md#suv-plate-model)

## Open work

- [Plate regions](../tools/plate_regions.py) provides the shared core for preparing cubes, naming tiles,
  and mapping face rectangles. The [scooter adapter](../tools/scooter_plates.py) and
  [camper adapter](../tools/camper_plates.py) bind them to their respective atlases.
  Other vehicles can use the shared core with their own atlas adapter, generator, and review views.
- Frame rate remains unmeasured.
- The hole probe still requires assembling a scene by hand. The repository has no command for it.
