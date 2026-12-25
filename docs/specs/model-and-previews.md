# Model conventions and rendered previews

- Scope: The rules every vehicle model file follows (front direction, bone names, rotation assemblies), the block geometry rule for invisible blocks, the shared texture tooling the generators use, the camper preview texture density limit, the plate, texture and measurement guidelines for the SUV, camper, sports boat and scooter models, and how the SUV, sports boat, camper, bulldozer and scooter README previews and the pack icons are rendered from the model files and kept fresh.
- Verified at: 7267bd8a
- Source: [0266](../adr/0266-tint-the-scooter-paint-with-the-engine-dye-colour.md)
- Source: [0255](../adr/0255-forbid-visible-coplanar-faces-with-a-ratcheted-model-test.md)
- Source: [0252](../adr/0252-budget-client-entity-texture-memory.md)
- Source: [0009](../adr/0009-vehicle-model-conventions.md)
- Source: [0016](../adr/0016-readme-preview-rendered-from-model.md)
- Source: [0027](../adr/0027-readme-previews-in-three-poses.md)
- Source: [0045](../adr/0045-submarine-preview.md)
- Source: [0049](../adr/0049-pack-icons-rendered-from-model.md)
- Source: [0057](../adr/0057-skip-model-check-when-inputs-unchanged.md)
- Source: [0056](../adr/0056-sports-boat-previews.md)
- Source: [0067](../adr/0067-camper.md)
- Source: [0136](../adr/0136-bulldozer.md)
- Source: [0251](../adr/0251-add-the-scooter-kind.md)
- Source: [0101](../adr/0101-give-invisible-blocks-a-hidden-cube.md)
- Source: [0108](../adr/0108-two-items-on-each-shelf-board-and-the-table.md)
- Source: [0123](../adr/0123-a-fridge-in-place-of-the-camper-shelf.md)
- Source: [0147](../adr/0147-light-the-lamps-with-a-pbr-emissive-layer.md)
- Source: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md)
- Source: [0190](../adr/0190-ribbed-camper-shell-atlas.md)
- Source: [0248](../adr/0248-treat-generated-pack-files-as-build-outputs.md)
- Source: [0193](../adr/0193-shared-texture-tooling.md)
- Source: [0197](../adr/0197-emit-camper-hover-particles-below-the-discs.md)
- Source: [0234](../adr/0234-plated-camper-mirrors-and-a-simpler-camper-exterior.md)
- Source: [0240](../adr/0240-resort-furniture-family.md)
- Source: [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md)
- Source: [0256](../adr/0256-cull-buried-faces-at-generation.md)
- Source: [0259](../adr/0259-bedrock-draws-east-on-the-minimum-x-side.md)
- Source: [0264](../adr/0264-sports-boat-plate-model.md)
- Source: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md)
- Excluded: [0241](../adr/0241-dining-table-top-blocks.md): Dining Table physics and hosted-item clearance belong to the resort gear topic
- Excluded: [0166](../adr/0166-tilted-two-axis-sports-boat-helm-assemblies.md): the sports boat helm assembly and its wheel exception; 0167 replaces its one-assembly limit, and the helm geometry belongs to the sports boat topic
- Excluded: [0170](../adr/0170-measure-suv-side-view-proportions.md): replaces the SUV collision dimensions of 0009, which the SUV body and seats topic states
- Excluded: [0136](../adr/0136-bulldozer.md): extends 0027 and 0045 with the bulldozer previews, which belong to the bulldozer topic; the bulldozer, camping gear, chair and tent preview sets drawn by the same renderer are not stated here
- Excluded: [0068](../adr/0068-park-the-camper-with-room-blocks.md): parked room behavior belongs to the camper topic
- Excluded: [0069](../adr/0069-camper-right-hand-drive.md): the cab layout belongs to the camper topic
- Excluded: [0199](../adr/0199-square-the-camper-front-and-fold-the-grille.md): front geometry belongs to the camper topic
- Excluded: [0226](../adr/0226-lean-and-fold-the-camper-front-panels.md): front panel shape belongs to the camper topic
- Excluded: [0192](../adr/0192-suv-detailed-body.md): SUV texture regions and materials are outside the camper companion-map scope
- Excluded: [0138](../adr/0138-raise-and-lower-the-bulldozer-blade.md): blade control belongs to the bulldozer spec; the previews show the blade lowered.
- Excluded: [0155](../adr/0155-cut-under-water-and-dig-a-shaft-when-rising.md): cutting behavior belongs to the bulldozer spec.
- Excluded: [0195](../adr/0195-cut-the-body-height-ahead-of-a-grounded-blade.md): cutting behavior belongs to the bulldozer spec.
- Excluded: [0271](../adr/0271-hand-out-rides-and-tools-from-a-toolbox.md): vehicle item grants belong to the [Ride Toolbox](toolbox.md) spec.

## Rules

### Render budget

- Applies to: Every geometry in the release and test Resource Packs.
- Rule: Count every cube and each face listed in its UV object. A box-UV cube contributes six faces. Faces × 4 estimates the vertex count. Update the geometry's fixture with every geometry change so reviewers can see the difference in counts. Whole-vehicle cube targets live in `VEHICLE_CUBE_TARGETS` in `tests/packs/renderBudget.test.ts`: 2,000 for the scooter's fixed, paint and lit geometries, and 1,600 for the SUV's fixed, paint, lit and glass geometries. The test checks that the fixture sums stay within each target. Exact counts live only in the fixtures.
- Agreement: Proposed
- Basis: [0248](../adr/0248-treat-generated-pack-files-as-build-outputs.md) defines how tests obtain generated geometry. [Issue #2181](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/issues/2181) defines the counts.
- Implementation: `tests/packs/renderBudget.test.ts` and `tests/packs/fixtures/render-budget/`.
- Verification: `pnpm test` compares both counts to the fixture for each geometry identifier and checks each vehicle's fixture sum against its target.

### Coplanar faces

- Applies to: Each geometry in the main and test Resource Packs.
- Rule: A geometry's visible coplanar face count must match its baseline. A pair counts when faces on different cubes point the same way, lie on the same plane, overlap by more than 0.0001 square model pixels, and differ by more than 12 in a mean RGB channel. Each face must sample a texel with nonzero alpha. Mutually exclusive bones and pairs of ground-contact `down` faces are exempt. Use a trim offset of at least 0.01 model pixels when separating faces.
- Agreement: Accepted
- Basis: [0255](../adr/0255-forbid-visible-coplanar-faces-with-a-ratcheted-model-test.md) Decision.
- Implementation: The [ratchet test](../../tests/packs/coplanarFaces.test.ts) uses the bound textures and exclusive bone slots in its [configuration](../../tests/packs/coplanarFaces.config.ts). Update the [geometry fixture](../../tests/packs/fixtures/coplanar/) when removing findings. An absent fixture means zero and `cleanBones` records bones that must remain free of findings.
- Verification: `pnpm test tests/packs/coplanarFaces.test.ts tests/packs/coplanarFaces.support.test.ts` checks current geometry counts and verifies the exclusions on small models.

### Client entity texture memory

- Applies to: Resource Pack client entity textures and their texture-set companion maps.
- Rule: Collect texture bindings from every client entity and the string-valued `metalness_emissive_roughness`, `heightmap` and `normal` companions. Count each distinct PNG once at four decoded bytes per pixel. Exclude absent vanilla player textures (`steve` and `cape_invisible`). Missing pack assets fail the test. The measured total is 31,809,808 bytes (30.336 MiB), including 4,979,072 bytes for the boat and its monitor and 2,658,976 bytes (2.536 MiB) for the SUV. The 32 MiB budget leaves 1,744,624 bytes (1.664 MiB) of headroom. At the end of the [camper lightening series](camper.md#camper-render-budget), camper textures use 6,012,832 bytes (5.734 MiB), down from 14,369,760 bytes. The final layout has two 702 x 1070 base maps and two 8 x 58 lit maps. Round this up in 256 KiB steps to a 5.75 MiB (6,029,312-byte) ceiling, below the 6 MiB target. Scooter textures use 2,652,368 bytes (2.53 MiB), rounded up to a 2.75 MiB (2,883,584-byte) ceiling in 256 KiB steps, below the 10 MiB target. SUV textures use 2,658,976 bytes (2.536 MiB), rounded up to a 2.75 MiB (2,883,584-byte) ceiling in 256 KiB steps, below the 4 MiB target. To update the budget, measure again and round up to an 8 MiB multiple, never above 208 MiB. Stop and report measurements above that ceiling in the issue. Reject two files with identical decoded colour and MER pairs (MER pixels or uniform values), or identical MER pixels, regardless of PNG compression. Failures list the ten largest files with decoded MiB. Storage-only changes to shared regions and render passes preserve sampled texels and committed preview pixels. Deliberate changes to the scooter dye tint (0266) and plate geometry (0251) regenerate the previews.
- Agreement: Accepted
- Basis: [0252](../adr/0252-budget-client-entity-texture-memory.md) Decision; the iPad joined at view-distance 32 with about 162 MiB of scooter textures plus the rest of the pack without crashing.
- Implementation: `tests/packs/textureMemory.test.ts`.
- Verification: `pnpm exec vitest run tests/packs/textureMemory.test.ts` and the normal `pnpm test` suite. Temporarily enlarging one scooter paint texture to 2048 x 2048 must exceed the budget; restore it after checking the diagnostic.

The camping gear item texture atlas generation and ordering are specified in [Camper interior](camper-interior.md#item-texture-generation).

### Vehicle model geometry guidelines

- Applies to: pull requests that add or rework geometry of the SUV, camper, sports boat, scooter or a vehicle kind added later. A model the pull request does not otherwise touch need not be reworked.
- Rule: Build flat and gently curved surfaces from thin plates with UVs only on faces that can be seen, not from solid blocks. Cover each large surface with as few plates as its silhouette allows, approximating a curve with a few large plates rather than many narrow strips. Do not rotate cubes merely to step along a curve; every cube with two or more rotated axes belongs to a registered assembly (0167), and those assemblies stay few and large. Run the generator through `face_cull` and drop fully transparent faces after packing. Because culling only compares cubes in the same bone, do not split one surface across bones unless a part moves or toggles.
- Agreement: Accepted
- Basis: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md) Decision, "Build flat and gently curved surfaces from thin plates (`tools/plate_kit.py`), not from solid blocks."; [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md) Decision, "Cover each large surface with as few plates as its silhouette allows."
- Implementation: `tools/plate_kit.py`, `tools/plate_raster.py`, `tools/plate_geometry.py`, `tools/smooth_panels.py`, `tools/plate_export.py` (`face_rects`), `tools/face_cull.py` (`cull_buried_faces`), `tools/face_crop.py` (`is_visible`), `tools/geometry_passes.py` (`partition_geometry`, `select_faces`), `tools/cube_tilt.py`
- Verification: This is a contributor workflow rule; no test enforces it. `tests/tools/smoothPanels.test.ts` checks only the panel builder's coverage and rotations. `tests/packs/renderBudget.test.ts` reports cube and face changes against the fixtures, and the compound rotation checks of 0167 reject unregistered multi-axis cubes. Not verified: no check measures plate size or the number of plates per surface.

`plate_kit.py` calls `plate_raster.py` to paint texels. Both import geometry helpers from `plate_geometry.py`, which takes its vector operations from `vec3.py`. `plate_marks.py` imports `Face` directly from `plate_geometry.py` to position marks.

For `Kit.flat` and `rasterize`, `paint` is a pure function of the point. The rasterizer may reuse the centre colour for the middle sample when `samples` is odd. Call count and order must not affect colour or transparency. Keep the arithmetic that produces each sample point in the same order because rounding can move it across a boundary.

`tests/tools/plateRasterParity.test.ts` uses fast-check to compare dimensions and RGBA bytes with `tests/support/plate_raster_reference.py`. It varies polygon shape and winding, bleed, margins, density, samples from 1 to 4, mark layers and alpha. It also checks exact boundaries, degenerate edges and when invalid labels raise.

The [vehicle modeling guide](../vehicle-modeling.md) describes the reduction and new-model workflows.

Run `python3 tools/vehicle_compare.py <kind> [--base REF] [--out DIR]` from the repository root to compare a vehicle model with a Git revision. The defaults are `origin/main` and `.cache/<kind>-compare`. The command builds the base first and uses the registered target to measure areas and render matching views with the base on the left.

Use `python3 tools/vehicle_compare.py scooter --base REF` for the scooter. The command clears the current pack's ignored scooter PNGs before regenerating and restores them if current generation fails. It renders the five scooter preview views, applying the white dye only for revisions that use the tint material. It writes `counts.md` with source cube counts by area and their total, shipped cubes, faces and atlas sizes by pass, and decoded texture bytes.

Use `python3 tools/vehicle_compare.py camper --base REF` with a base revision that includes the camper compare target and the separate `camper_lit` geometry added by the compact lit pass in commit `4e16a700d`. The command pairs the four exterior preview views with close-ups of the nose, the fridge with its doors closed and open, the cab seats from the front and rear, the shower, and the dashboard with the steering wheel. Each revision uses the same cameras and its own area fixture to isolate the close-ups. The report lists shipped cubes and UV-bound faces in fixture order, totals across the base and lit geometries, each pass's atlas size, and the decoded bytes of the camper textures.

Use `python3 tools/vehicle_compare.py suv --base REF` to render the four exterior views in khaki and white and two driver-seat views in khaki only. The command writes `counts.md` with source cubes by area, shipped cubes and UV-bound faces by pass, atlas sizes and decoded texture bytes. `suv-driver.png` looks straight ahead, and `suv-driver-down.png` pitches down 50 degrees. Both views use a perspective camera with a 70-degree vertical field of view and a 4:3 frame. The command derives the eye position from the current tree's `seat_0` locator and uses it for both revisions.

Use `python3 tools/vehicle_compare.py sportsboat --base REF` for the sports boat. The command writes sixteen side-by-side images named `<paint>-<view>.png` for the afloat and rear views of khaki (the black default), black, white, gray, green, light blue, purple and red. Both revisions use the current renderer and each revision's own pack and paint bindings. The `counts.md` report lists source cubes by group and in total, shipped cubes and UV-bound faces by pass and in total, atlas sizes, and decoded texture bytes. The preview has no PBR, so check gloss on a device.

### Vehicle model texture and material guidelines

- Applies to: pull requests that add or rework textures, texture sets or MER values of the SUV, camper, sports boat, scooter or a vehicle kind added later.
- Rule: Draw small detail such as tread, seams, bolts, grilles and gauges in the texture instead of building it as cubes. Set texel density per region, highest on surfaces seen from close range (doors, fenders, grille, dashboard, seats) and lower on rarely seen surfaces. Split paintable and fixed texels into separate passes so all paints share the fixed atlas. The scooter, SUV and sports boat each tint one shaded atlas. The SUV and sports boat also store a baked default. Store identical and mirrored regions, including left-right pairs, once. Keep alpha-tested atlases binary, with every texel at alpha 0 or 255, and use blending only for glass. Set gloss through MER roughness and judge it on a device. Put emissive parts in their own lit pass with a compact atlas.
- Agreement: Accepted
- Basis: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md) Decision, "Draw small detail (tread, seams, bolts, grilles, gauges) in the texture instead of building it as cubes."; [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md) Decision, "Keep alpha-tested atlases binary: every texel is alpha 0 or 255."
- Implementation: `tools/atlas_passes.py` (`pack_regions`, `finish_pass`), `tools/texture_variants.py` (`write_variants`), `tools/region_atlas.py`, `tools/suv_plate_export.py`, `tools/scooter_textures.py`, `tools/plate_export.py` (`tile`, `half`), `tools/sportsboat_export.py`
- Verification: This is a contributor workflow rule. `tests/packs/textureMemory.test.ts` enforces the decoded byte budget and rejects duplicate colour and MER content. The scooter plate adapter rejects non-binary tile alpha in `tests/tools/scooterPlates.test.ts`. [The material alpha test](../../tests/packs/materialAlpha.test.ts) rejects partial alpha sampled by alpha-tested materials and transparent black sampled by `entity` on resolved per-face UVs. Per-region density and roughness still lack test coverage. The preview renderer has no PBR, so gloss is checked on a device.

### Vehicle model measurement and order of work

- Applies to: new models, redesigns and detail changes for the SUV, camper, sports boat, scooter or a vehicle kind added later.
- Rule: Before building, set the vehicle's cube and face budget in its render-budget fixture and a texel density per region chosen from the iPad viewing distance of a few blocks, and record the density in the vehicle's spec. For every change, compare the cube, face and decoded byte counts and the same preview camera images before and after. Build within the budgets from the start with plates and textures; do not build an unconstrained high-detail source and reduce it afterwards. Check device-only behaviour (gloss, mipmapping, PBR, alpha edges) on an iPad once, early in a redesign.
- Agreement: Accepted
- Basis: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md) Decision, "Build within the budgets from the start, with plates and textures."
- Implementation: `tests/packs/fixtures/render-budget/`, `tests/packs/textureMemory.test.ts`, `tools/render_preview.py`
- Verification: This is a contributor workflow rule; no test enforces the order of work. `pnpm model:check` compares committed previews with the model, and the render budget and texture memory tests report the counts.

### SUV plate model

- Applies to: the shipped `yasu_ride:suv` in every form.
- Rule: Build seven areas in order with these source cube allocations: wheels 405, body 420, front 180, doors 120, interior 250, forms 150 and lamps 40. The seven source allocations sum to 1,565. The wheel allocation includes five cubes from the original 40-cube reserve. Count compound rotations by declared assembly before splitting passes. Mirror the left side across x in the build frame, sharing its texture regions. Keep the complete SUV bone hierarchy in each pass. The four passes are fixed, paint, lit and alpha-blended glass. Only glass allows partial alpha. Limit shipped geometry to 1,600 cubes and decoded textures including material maps to 4 MiB (4,194,304 bytes). `tools/gen_suv_plate.py` assembles the seven areas and writes the shipped geometry, animations and textures. The seven areas produce 1,436 source cubes. The 24 lamp plates appear in both fixed and lit passes, for 1,460 shipped cubes, 3,333 UV-bound faces and 2,658,976 decoded texture bytes. The plate series baseline used 2,100 cubes, 11,197 UV-bound faces and 10,485,760 decoded texture bytes. The cockpit series builds on the plate model at `21dcd3b00`. Both paint finishes use roughness 16. Its sixteen `yasu_ride:paint_<name>` events follow SUV variant order. Khaki (0) uses a baked atlas with `entity_alphatest`. The other variants tint one shaded atlas with `entity_alphatest_change_color` and the dye's `minecraft:color`. The fixed atlas is `suv.png`. The other passes bind `suv_paint.png` or `suv_khaki.png`, `suv_lit.png` and `suv_glass.png` in `textures/entity/yasu_ride/`. The fixed, paint, lit and glass atlases are 457 x 621, 446 x 101, 89 x 17 and 144 x 28, respectively. Each wheel bone carries 88 plates. The 18.34 px tyres spin about x at (±16.9, 9.17, ±31.55) with visible centres at x ±18.6. Mount the 25 axle and differential cubes and 28 suspension cubes on `body`. Share tyre and rim textures across all four corners. Use 3 texels per pixel for the tread, shoulders and outer sidewall, 4 for split spokes and crossed spring cutouts, and 2.5 for other textured wheel surfaces. Check deployed and folded clearance against the body.
  The 405-cube shell includes the v3 front fenders, rear arches, tub, sills, undertray, bonnet, hardtop, pillars, tailgate and spare. Cameras 04 and 13 set the rear flare and its flat crown. The windscreen and two rear quarter panes use the glass pass. Opaque plate edges define the windscreen frame, seal, front pillars and two wiper blades. The painted windscreen frame uses 1.5 texels per pixel. Its rubber seal, front pillars and wiper blades use 3. The seal overlaps the paint at the corners. The door skins and lamp pods fit the openings in `tools/suv_plate_dims.py`. The cabin floor lies at y 14.94. The lining underside is 0.58 px below the roof. Default densities are 2.5 texels per pixel for fixed surfaces and glass and 1.5 for paint. Arches, seals, bonnet and spare detail use 3, and the pilot inlet uses 4.
  The 171-cube front follows the bonnet shoulder into the painted grille shell. A fixed 47 by 22 tile at density 3 cuts eight separate slots over a recessed dark mesh. Each twelve-sided bezel surrounds a clear 2.3 px radius opening with a mask near the lens to hide the square corners. The bonnet scoop has two textured extractors. The bumper carries a winch, two tow hooks, fog pods and a three-panel skid plate. The fog faces and winch control use 6 texels per pixel.
  The four doors use 98 cubes of their 120-cube allocation. Each front door uses 25 including its mirror and each rear door uses 24 including its window divider. Each skin and frame follows its door opening to within 0.1 px except along the rear arch diagonal, where a skin texel corner can extend up to 0.35 px beyond the outline. Use opaque bars along the door outline and pane edges. Extend the rubber 0.20 px into the pane to cover the glass cutout and 0.08 px over the frame. Derive each painted frame width from the distances to the pane at both ends in the glass plane. Keep the inner edge under the rubber. Where the rear door uprights taper too much for one bar, overlap a second painted bar along the pane. Set seal lengths from the corner angles. Split the front upright and belt seals lengthwise at the acute front corner so their inner strips stop short of the outer strips. The closing plates join the painted skin to a fixed inner card. The hinges, handle and card move with the door. Draw the bolt heads, handle recess, speaker, pull and pocket in the texture. The door area uses 3 texels per pixel on textured plates and 1 on each double-sided glass pane. The interior area owns the door-card trim. The doors pivot at the front edge and follow the shipped rotation of +70 degrees on the left and -70 on the right. Seats 0 through 3 use the front right, front left, rear right and rear left doors in that order.
  The windscreen frame and seal share one opening, `SCREEN_APERTURE` in `tools/suv_plate_dims.py`. Use the layout zones in `tools/suv_plate_cockpit.py` in build-frame pixels, with +x on the driver side and -z forward. The centre stack owns `SCREEN`, `SLOT_VENT`, `CLIMATE` and `SWITCHES`. They span x -6.4 to 3.0, with y ranges 24.6 to 28.3, 23.4 to 24.6, 21.5 to 23.4 and 19.6 to 21.5, respectively. The instrument cluster owns `CLUSTER` at x 3.4 to 11.2 and y 23.2 to 27.0. The dash owns `START_BUTTON` at x 3.4 to 5.4 and y 21.0 to 23.0, and the rest of `DASH_FACE` at x -16.45 to 16.45 and y 19.6 to 26.6. Raised dash, centre-stack and cluster parts sit in front of the dash face (z > -15.55).
  The fixed-pass interior uses 221 of its 250 source cubes. The module allocations sum to 250: seats 98, cage and mirror 19, door cards 22, dash 17, cluster 14, centre stack 36, steering 28 and console 16. The dash face, top pad and textured raised trim use 10 texels per model pixel with 4 x 4 samples per texel. The face has shaded charcoal trim, passenger-side red stitches, drawn vent louvres and a silver-ringed start button. Raised plates form the two vent rims, the passenger glovebox lid with its drawn latch and the grab bar. Hidden dash faces and most other textured interior surfaces use 3 texels per pixel, with 2.5 for the kick panels and mirror. The centre stack uses 12 texels per pixel on the screen, 10 on the slot vent, climate controls and switch bank, and 3 on the backing and sides. These four faces use 3 x 3 samples per texel and share a centre line at x -2.02. The slot vent projects 0.86 px from the dash so both blades remain visible below the screen from seat_0. Use 3 x 3 samples per texel on the cluster face at 12 texels per pixel and the spoke overlay at 10. Use 4 x 4 samples at 16 texels per pixel on the single inner rim seam to resolve the brown stitches. The 16-cube console uses 3 by 3 sampling, at 10 texels per pixel on the tunnel top, stitched armrest and shift boot. The main and transfer knob caps have radii of 0.55 and 0.3995 px, with densities of 29 and 80 texels per pixel. The transfer knob's 64 by 64 tile gives each pixel of the 3 by 5 H/L font a 4 by 4 texel block. Draw the automatic PRND gate plate, parking brake and cup holders on the tunnel. Draw the main knob's manual-shift track with plus toward the front and minus toward the rear. Paint a collar, highlights along the gathered folds and red stitches on the shift boot. Place the shorter H/L transfer lever on the passenger side of the main shifter. The 22 interior door-card cubes follow their door bones. The front and rear trim tiles use 10 texels per model pixel with 3 x 3 samples per texel. They decode to 97,908 and 83,448 bytes, respectively. Each is shared with its mirrored counterpart. The return strips use 3 texels per model pixel. The tiles show shaded trim panels, recessed levers, two front window rockers and one rear rocker, red stitching, map pockets and perforated speaker mesh. Gauges, vents and switches are texture details. Align the stitched wheel with seat_0. Fit button groups to both horizontal spokes, a plain hub and a silver lower U. Keep the hooded cluster visible through the rim. The left tachometer and right speedometer have orange arcs and fixed needles at zero. Centre the numerals on a common radius along the tick sweep and snap them to the texel grid. The middle display shows a navigation arrow, temperature and fuel bars and the gear letter D. All four seat locators sit at y 12.8, placing the cushions at y 16.075. The front seats sit at absolute x 7.3 and z -2.4. The rear bench seats sit at absolute x 6.6 and z 17.8 to clear the wheel tubs. Keep at least 0.5 px above the seated head. From the estimated driver eye at (7.3, 32.32, -2.4), check that a level view shows the screen, both gauges and climate controls.
  The 40 lamp plates share 20 mirrored texture regions. Each headlight uses five opaque strips behind a fixed chrome bezel. Camera 02 sets the fender bar height at y 20.85. The bars and amber returns switch with the projectors on `headlights`. Each rear pod has four red returns and a lens on `tail_lights`. The fixed reflector mask exposes the red ribs. Projectors, bezels and reflector masks use 6 texels per pixel, fender lamps use 3 and the remaining pod surfaces use 2.5. Both lamp bones switch together from fixed to emissive with no cut-outs on lit faces. The comparison renders the exported lit atlas at full brightness because its zero alpha marks glow.
  The 96 form cubes include 24 flight mounts, 36 lit chords, 12 submarine mounts, four propeller plates, 19 opaque seal plates and one opaque hatch pane. Use 2.5 texels per pixel for textured form surfaces, 4 for the propellers and 16 for the front side and windscreen bars with horizontal sill cuts. Draw each disc rim in the chord texture. Show the discs when the gear is up, independently of the headlights. Overlap the plates at different thicknesses and align the long edges with the window slopes. Keep the cut ends within 0.1 px of the sill. Show the hatch outside car mode and the seals only underwater. Keep both in the fixed pass behind the translucent glazing.
  Flight moves each axle end 7.75 px out and 3.62 px down. The position key at 0.25 s during deployment and 0.75 s during retraction keeps the rear tyres clear of the body. Each hover locator sits at y −0.38 under its folded pivot. Diving moves the rear wheels and propellers 15.5 px out and 15.25 px aft, placing the blade planes at z 50.96. Derive both directions of each transition from the same offsets. Keep the template clip names and bone channels in the shipped namespace.
- Agreement: Accepted
- Basis: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md), plates and textures.
- Implementation: `tools/suv_plate_body.py`, `tools/suv_plate_dims.py`, `tools/suv_plate_front.py`, `tools/suv_plate_lamps.py`, `tools/suv_plate_lamp.py`, `tools/suv_plate_doors.py`, `tools/suv_plate_door.py`, `tools/suv_plate_interior.py`, `tools/suv_plate_interior_kit.py`, `tools/suv_plate_cockpit.py`, `tools/suv_plate_seats.py`, `tools/suv_plate_cage.py`, `tools/suv_plate_cards.py`, `tools/suv_plate_dash.py`, `tools/suv_plate_cluster.py`, `tools/suv_plate_center.py`, `tools/suv_plate_steering.py`, `tools/suv_plate_console.py`, `tools/suv_plate_forms.py`, `tools/suv_plate_anim.py`, `tools/suv_plate_wheels.py`, `tools/suv_plate_wheel.py`, `tools/suv_plate_model.py`, `tools/gen_suv_plate.py`, `tools/suv_plate_export.py`, `tools/tinted_paint.py`, `tools/suv_plate_palette.py`, `tools/plate_kit.py`, `tools/plate_edges.py`, `tools/plate_marks.py`, `tools/pixel_font.py` and the main packs.
- Verification: `tests/tools/suvPlateForms.test.ts` checks the pinned forms, folded wheel and disc clearance, hover locators, transition channels and submerged propellers. `tests/tools/suvPlateBody.test.ts` checks the pinned body records and tags, assemblies, outline and openings. `tests/tools/suvPlateDoors.test.ts` checks the pinned door records and tags, assemblies, opening coverage, glass, pivots, seat mapping, clearance between doors during travel and new body contacts at full travel. `tests/tools/suvPlateLamps.test.ts` checks the pinned lamp records and tags, assemblies, mirrored pairs and opaque lens texels. `tests/tools/suvPlateFront.test.ts` checks the pinned front records and tags, assemblies, eight enclosed slots and lens clearance. `tests/tools/suvPlateInterior.test.ts` checks build order, module imports, the combined budget and assemblies, the windscreen opening, door cards, head clearance and driver sightline. `tests/tools/suvPlateClusterView.test.ts` checks cluster bounds and traces rays from the seated eye to both dials, their numerals and the display through the built wheel and visor. `tests/tools/suvPlateSeats.test.ts`, `tests/tools/suvPlateCage.test.ts`, `tests/tools/suvPlateCards.test.ts`, `tests/tools/suvPlateDash.test.ts`, `tests/tools/suvPlateCluster.test.ts`, `tests/tools/suvPlateCenter.test.ts`, `tests/tools/suvPlateSteering.test.ts` and `tests/tools/suvPlateConsole.test.ts` pin each component's cubes, tags, assembly counts and allocation. The door-card test also checks the door bones, densities, binary alpha and shared tile bytes. `tests/tools/suvPlateWheels.test.ts` checks the pinned wheel records and tags, assembly counts, tread radius, shared UVs and deployed clearance. `tests/tools/suvPlateModel.test.ts` and `tests/tools/suvPlateExport.test.ts` cover the pilot wheel and fender tags, mirroring and bones. `tests/packs/suvPlateTextures.test.ts` checks paint order, dye indices, passes and roughness. Each area test pins that area's source count, and `build_car` rejects an area over its allocation. The render-budget fixtures pin cube and UV-bound face counts for each pass, `tests/packs/renderBudget.test.ts` keeps their sum within the 1,600-cube target, and `tests/packs/textureMemory.test.ts` ratchets the decoded SUV textures below the 4 MiB target. `tests/packs/coplanarFaces.test.ts` checks that all four SUV geometries have zero visible coplanar pairs. `tests/tools/plateEdges.test.ts`, `tests/tools/plateKitSamples.test.ts` and `tests/tools/plateMarks.test.ts` check edge alignment, binary alpha during supersampling and the painted marks. `tests/tools/vehicleCompare.test.ts` checks the driver camera and comparison output. Compare the four README views in khaki and white and both driver views with `python3 tools/vehicle_compare.py suv --base REF`. Check the final cockpit on an iPad using the [SUV checklist](../manual-test.md#suv).

### Camper README previews

- Applies to: The four `camper-*.png` README previews only.
- Rule: The front-left, side and rear views share a daylight ground scale with the lamps unlit and the hover discs hidden. `camper-flying-headlights.png` shows the front-left view in flight at dusk, with the lamps lit, the wheels folded, the hover discs drawn, and a fainter shadow, the headlight beam and round glow pools on the ground. `build_flight_pose` reads the wheel folds from `animation.yasu_ride.camper.wheels_folded` and lifts the model by 24 model pixels. The flying view has its own frame, with the headlight beam outside the framing calculation. `tools/vehicle_compare.py` draws the lit view on the ground as `camper-headlights.png`. The README shows the four in one row, headed "Camper", "Flying with headlights on", "From the side" and "From the rear".
- Agreement: Accepted
- Basis: [0067](../adr/0067-camper.md) Decision, "Camper README previews show the front-left, side and rear on the ground, and the front-left view in flight with the headlights on at dusk."
- Implementation: `tools/render_preview.py` (`render_camper`, `flight_job`, `round_glow_pools`, `CAMPER_POSES`, `CAMPER_FLIGHT_LIFT`); `docs/images/camper-*.png`; `README.md`.
- Verification: `tests/tools/renderPreview.test.ts` "folds the wheels, lights the discs and lamps, and leaves the ground views unlit" checks the poses and the flight frame. `tests/tools/previewManifest.test.ts` checks the declared reads and `pnpm model:check` checks freshness. Not verified: the README headings.

### Bulldozer README previews

- Applies to: The four `bulldozer-*.png` README previews only.
- Rule: The front-left, side and rear views share a daylight ground scale with the lamps unlit. `bulldozer-flying-headlights.png` shows the front-left view at dusk, lifted 24 model pixels with the headlights lit, a fainter ground shadow and the headlight beam, in its own frame that leaves the beam out of the framing calculation. It has no hover discs or glow pools: the only hover glow is the rear thruster particle, which the body hides from the front. All four draw the first grouser phase and the normal blade, without the propeller. The README shows the four in one row, headed "Bulldozer", "Flying with headlights on", "From the side" and "From the rear".
- Agreement: Proposed
- Basis: [0136](../adr/0136-bulldozer.md) Decision, "Show four README previews (0027, 0045): front-left, side and rear on the ground, and the front-left view in flight with the headlights on at dusk, in its own frame."
- Implementation: `tools/render_preview.py` (`render_bulldozer`, `flight_job`, `BULLDOZER_POSES`, `BULLDOZER_HIDDEN`, `BULLDOZER_FLIGHT_LIFT`); `docs/images/bulldozer-*.png`; `README.md`.
- Verification: `tests/tools/renderPreview.test.ts` "lifts the lit bulldozer off the ground and leaves the ground views unlit" checks the lift, lamps and layers, and other tests there check the hidden bones and views. `pnpm model:check` checks freshness. Not verified: the README headings.

### Camper preview texture density

- Applies to: The four `camper-*.png` README previews only.
- Rule: Textured faces split at texel boundaries and merge adjacent equal colors. Along each face axis, if the texel cell count exceeds `ceil(edge length * CAMPER_CELLS_PER_UNIT)`, replace those breaks with that many uniform cells (at least one), sampling the texel under each cell center. Faces below the limit retain their exact patches. The cap is 16 cells per model unit: the fitted camera reaches at most about 16.64 supersampled or 5.55 final pixels per model unit, leaving over two cells per final pixel. This bounds preview geometry for the cab PAD's 184 by 48 texels mapped onto one-model-pixel strips and kitchen counter, range and burner faces mapping whole laminate and stainless regions, up to 192 by 192 texels, onto sub-unit strips without changing generated geometry, UVs, other previews, or icons. The face cache includes the cap.
- Agreement: Accepted
- Basis: [0067](../adr/0067-camper.md) Decision, "Limit each face axis to `max(1, ceil(edge length * 16))` cells, replacing excessive texel breaks with uniform breaks and sampling each cell center."
- Implementation: `tools/render_preview.py` (`CAMPER_CELLS_PER_UNIT`, `CAMPER_POSES`, `textured_face`, `collect_faces`).
- Verification: `tests/tools/renderPreview.test.ts` checks unchanged patches below the cap, capped cell counts and coverage, and midpoint colors with mirrored UVs and merging enabled or disabled; `pnpm model:check` checks preview freshness.

### Scooter README previews

- Applies to: The five `scooter-*.png` previews only.
- Rule: The front-left, side and rear views share a daylight road frame with the headlamp and tail lamps drawn unlit and the hover discs hidden. The running-board close-up (`scooter-floor.png`) uses the road pose and an independent `frame_box` in Bedrock model coordinates before the renderer mirrors x. The flying front-left view has its own frame, fitted to the folded wheels, vehicle and rounded ground glow pools, with the headlight beam outside the framing calculation. The ground shadow is fainter in flight. At dusk it draws the switched lamps and raises the stand. `build_flight_pose` reads the wheel folds from `animation.yasu_ride.scooter.wheels_folded` and lifts the model by 24 model pixels.
- The renderer uses `build().full_geometry` to rejoin the shipped fixed and paint faces in source order. It stacks their textures and multiplies the ivory paint texels by the white dye RGB while preserving alpha. The fixed texture keeps its original RGB. Calls to `load_scooter_model` without a dye preserve the original paint RGB as well. The lit geometry and compact lit texture supply a separate projection through texel centres, including mirrored UVs. Only the sampled head and tail lenses and the deployed hover discs glow. The previews merge adjacent texels, cap dense faces at 16 cells per model unit and flip side-face U for the preview renderer.
- Agreement: Accepted
- Basis: [0251](../adr/0251-add-the-scooter-kind.md) Decision, "Previews"; [0067](../adr/0067-camper.md) Decision, texel subdivision cap; [0266](../adr/0266-tint-the-scooter-paint-with-the-engine-dye-colour.md) Decision, white dye tint.
- Implementation: `tools/render_preview.py` (`render_scooter`, `load_scooter_model`, `SCOOTER_POSES`, `build_flight_pose`, `project_lit_texture`); `tools/dye_palette.py`; `docs/images/scooter-*.png`.
- Verification: `tests/tools/renderPreview.test.ts` checks the five views, wheel folds, stand pose, flight frame and glow pools. `tests/tools/dyePalette.test.ts` checks paint tint and alpha. `tests/tools/previewManifest.test.ts` checks ownership and `pnpm model:check` checks freshness. The owner checked the final build on an iPad on 2026-12-13 and reported no problem, without reporting individual appearance checks.

### Scooter generator foundation

- Applies to: Scooter plates, area geometry, and texture regions.
- Rule: `tools/gen_scooter.py` exposes an importable `build()` and writes the generated
  fixed `scooter.geo.json`, paint-only `scooter_paint.geo.json`, lit-only `scooter_lit.geo.json`, the ivory paint atlas, material maps, compact lit textures, and item icon. Dimensions live in `scooter_dims.py`;
  `scooter_atlas.py` classifies paint separately from other materials and reuses the
  camper MaxRects packer. Area builders register local region faces before packing;
  each face resolves once and remains bound to its region for the atlas audit.
  `region_atlas.SharingPlan` matches exact and mirrored pixel rows within equal
  material and lit-membership keys. The first region in name order owns the slot.
  Copies use its position and placement flips, expressed as signed face UV sizes.
  The shield, head and engine register plate tiles directly, so the atlas can
  share mirrored plates. The fixed and paint registries are packed separately
  with a maximum side of 2048 texels. After UV relocation, the generator writes `.cache/generated/scooter_source.geo.json`
  from `build().source_geometry`. `partition_geometry` assigns every source face
  to exactly one of the fixed and paint passes. `select_faces` then removes faces
  that sample only alpha-0 texels and drops cubes with no faces left. Every face on
  `headlights`, `tail_lights` and `glow_*` stays in its assigned pass. The paint atlas then uses one region per distinct retained-face texel rectangle,
  dropping unreferenced texels inside sheets. Identical or mirrored rectangles within
  a `share_key` group occupy one slot. Relocating the UVs preserves the sampled texels
  of every shipped face, including transparent borders, with the same geometry, quads
  and absolute UV sizes. The final paint atlas measures 1022 x 176 (0252).
  The fixed colour and MER atlases each measure 1600 x 148. One shaded ivory paint atlas stores the uniform
  paint MER value `[0, 0, 90]` in its texture set, with no paint MER PNG. The lit colour and MER atlases each measure 370 x 13.
  Paint, MER and lit-mask writers
  visit each unique storage rectangle once. Audits verify every bound face's covered
  texels against its local region pixels.
  `UvRect.texels()` returns half-open `shapes.Rect` cell bounds for signed UV sizes,
  rounding all edges, including collapsed origins, to six decimals before floor/ceil.
  A collapsed axis selects exactly one cell. Audits clamp those bounds locally.
  `AtlasImage` validates RGBA byte length and clips alpha queries to the image,
  returning tight nonzero-alpha bounds or reporting the query clear.
  Capped preview samples round midpoint coordinates to nine decimal places before
  texel selection, preserving integer boundary samples when atlas regions move.
  Nonserialized region metadata supplies placement and tile flips to the preview sampler;
  mirrored integer ties select the reflected texel cell, while pack geometry and
  UV values remain the rendered inputs.
  `plate_kit.py` builds the plates in the source frame and `scooter_plates.py` attaches them
  to scooter bones and atlas regions using `tools/plate_regions.py`. Area builders collect
  bone cubes and assembly members in `AreaCubes` from `tools/area_cubes.py`.
  `scooter_kit.py` mirrors x coordinates and rotations into Bedrock coordinates without
  replacing cube objects.
  Compound rotations require named assemblies under ADR 0167.
  The rear saddle joins lofted leather plates around the measured rider contact
  heights. The texture retains the leather colour and draws the lower seam.
  The seat's closed underside meets the body's saddle above the rear stem.
  The south-facing licence plate reads `MDR` over `39` from behind. Side-face U
  runs in the opposite direction in Bedrock, so `mirror_to_game` flips U on each
  north, south, east or west face present.
  It also exchanges east and west, including on a cube that has only one of the two.
  The alpha-cut panel masks and the licence plate raster keep their authored orientation.
  Plate-kit plates have only north and south faces. The scooter adapter asks `tools/plate_regions.py`
  to reverse their local U rectangles before the mirror so both final faces follow
  `plate_export.face_rects` and display each texel at its x-mirrored source position,
  as verified by `tests/tools/scooterPlates.test.ts`.
  Up and down faces are untouched. The scooter preview poses flip the side faces back because the
  preview renderer reads them the other way round (`flip_side_u` in `tools/render_preview.py`).
  The rear lamp uses the spike's 0.9 group scale. A ribbed chrome drum
  projects from the chrome-edged black flanges. A red band wraps the drum
  at the rear, around the red main lens and its chrome bezel. The dome's
  amber barrel rests on a chrome shoe that overlaps the drum and closes the
  barrel underneath. A chrome bevel and cap close the forward end. The barrel
  runs to a chrome rear cap with amber inserts. All glass faces on
  `tail_lights` use the `lens_tail_glow` and `lens_amber` region prefixes and
  repeat in the lit pass.
  The 3.0 by 3.3 plate tilts by -0.36 radians so its bottom clears the cowl.
  Its texture keeps the original `MDR` over `39` glyphs, placement and stroke
  proportions and draws the blue border and four corner fasteners. Short
  chrome lugs fasten the backed plate to the lamp. The ribbed lower housing
  has chrome end caps and meets the top of the plate backing.
  The rear plates reuse their own atlas region names across builds, and a build
  fails if another owner already registered one of those names.

The fixed bone order is `root`, `body`, `steer`, `wheel_front_fold`, `wheel_front`,
`glow_front`, `wheel_front_strut`, `headlights`, `wheel_rear_fold`, `wheel_rear`,
`glow_rear`, `wheel_rear_strut`, `wheel_rear_stem`, `stand`, `tail_lights`, `seat_0`, `seat_1`.
Fold and seat bones remain empty, and the two strut bones carry the strut rod cubes (the collars stay on `steer` and `body`); no bone has a rest rotation. The rear stem bone `wheel_rear_stem` (parent `body`, pivot at the cowl underside, y 13.26) carries the thin stem between the rear sleeve and the cowl: the `wheels` ground clip scales it flat (y scale 0) so the road silhouette is unchanged, and the three fold clips extend it to full length over the drop. Road previews skip it.
The strut bones follow only the fold position (the drop, never the roll), are never children of a fold bone, and use the axle pivots and parent to `steer` (front) and `body` (rear).
They cannot descend from any fold bone: all three wheel fold clips give each strut
only the corresponding fold bone's position keys, keeping it vertical while the wheel rolls. The `struts`
area follows `stand` and reserves separate front and rear builders. The steering
pivot lies on the 20.9-degree axis through the grounded front hub; axles are 23.6
model pixels apart. The running area supplies both wheels and suspension.
Both side discs use four quadrants at 34 texels per front-wheel pixel. Mirrored tiles share atlas space.
The polished chrome bead sits 0.04 px proud of the exposed side disc. The rear uses the same raster
dimensions as the front. The axle cap samples at 24 texels per front-wheel pixel,
the exposed hub at 32 and the plain suspension-side hub at 16. The fork leg and leading link sample at 7 texels per model pixel on their side faces. Each uniform edge plate stores a single texel.
The metal pedal parts, pins and spring seats use the shared 16-row chrome gradient. The seven-turn coil uses eight segments per turn and samples the darker bands.
Each wheel uses 159 plates. The fork uses 26 cubes, the spring and its mounts use 59, and the pedal uses three.
The running area uses 406 of its 420 allocated cubes. Wheel and
fold bones retain their axle pivots. Each fixed or paint atlas across the running, stand, body, rear, engine, head, and shield areas stays within 2048 by 2048
texels. The scooter requests this side limit from the shared packer, which searches
wider layouts and rejects regions that cannot fit without reducing texture detail.
Scooter previews merge adjacent texels and cap dense faces at 16 cells per model unit.

`tools/scooter_stand.py` builds the centre stand from two hinge lug plates, a thin
mounting bracket, hinge bars, paired steel legs and feet that sample the shared `rubber` swatch. Each lug is a solid plate that samples one pale texel from the shared chrome region.
The mounting bracket, hinge bars, legs and struts sample the shared banded chrome region. The stand uses 10
of its 15 allocated cubes, with both angled legs in `stand_legs`.
The front collar and rod and the rear sleeve, stem and rod use five of the
15 cubes allocated to `scooter_struts`. Each is an axis-aligned chrome member.
The rods remain engaged by 0.15 px at the front and 0.4 px at the rear after the
full drop, and the stem stays anchored in the cowl.

The body area builds the tail, cowls, tunnel and running board on the body bone.
Its four registered assemblies (`body_tail`, `body_cowl`, `body_frame` and
`body_floor`) use all 520 allocated cubes. The rear shell and
tunnel share profile vertices. Each outside plate places its visible face on
those vertices. The tunnel skirts taper into the column below the handlebar.
The column back joins the outer edges of its arched cover. The upper arch has
fuller shoulders and overlapping seams where its plates meet on different planes.
One outward-facing paint plate closes the static column on the plane of its top
rim. Its cutout follows the arch and straight back at up to 12 texels per model
pixel. At the front of each cowl, the underside turns rearward inside the lip as
it meets the body wall.
Twisted cowl cells split into outward-wound triangles at the measured vertices.
The projected corners of neighboring plates agree within 0.025 px. The arched seam
bead touches the crown, and the rolled lower lip follows the same stations.
The tail underside follows the bottom wall edges to the front of the rear tyre
at z = 7.5 px.
One plate on the rider's right carries seven parallel vent slots, with
complementary fixed and ivory texels on the same polygon. Shared corner normals
correct Bedrock's directional facet lighting before dye tinting. The height gradient
spans y = 5.5 to 13 px, with at least 0.08 between the low and high base
factors. Opaque body paint averages 94% to 98% of ivory by surface area. The outer cowls
and the first strip of each side wall sample at 11 texels per model pixel.
The remaining side walls, rear closing face, cowl-to-wall joins, cowl tip caps, tunnel and deck
sample at 6. The inner cowls, lip returns, saddle plate, tail and floor undersides, and floor
end cap sample at 3. Each painted triangle retains its taper in the opaque mask. The deck camber tapers to zero at the rear edge, where each roll closes with two facets.
The raster density limits
are 12 for exterior plates and 4 for inner faces and the underside. A grey
rail follows the widest part of each rolled board edge. Four grey strips sit
on the shallow cross-slope of each footboard. The innermost strips are centred
at x = ±2.30 px to clear the tunnel. Their dark
rubber treads follow the straight run, and the rail ends curve up the shield.

The rear area supplies the seat, lamp housing, tail lens, and plate through
`rear_seat`, `rear_lamp`, `rear_dome`, `rear_cage`, `rear_flange`, and
`rear_plate`. It uses 196 of its 200 allocated source cubes, including 19 on
`tail_lights` that repeat in the lit pass. Each shoulder band carries a dark seam between leather edges. Adjacent bands
share their end vertices. The bands sample at 20 texels per model pixel and
the surrounding seat at 14. The exposed lens and ribbed drum sample at 18,
the flanges at 12, the housing transition at 8, and the seat underside and
cowl contact at 4. The plate face uses the original 128 by 140 texel grid.
The rear area uses fixed finishes and emissive lens
texels. The adjacent painted cowl stays in the body area.

The engine area builds 130 cubes on `body` across `engine_casting` (20),
`engine_fan` (30), `engine_kick` (8), `engine_muffler` (37), and
`engine_header` (35). One-sided plates share the casting, fan, and muffler
contours. The rims align their cap seams with plate edges. Exposed masks on the
casting, fan and muffler use up to 24 texels per model pixel, and the inboard
lips hide the edges of the recessed covers sampled at up to 4. Fixed textures
carry the low-contrast casting hubs, ribs and fasteners, the fan's 20 dark
slots, the muffler bracket bolts and seam, and the header collar. The kick lever
and both pad caps use the shared chrome gradient, and the collar samples that
gradient into its plate texture. The seven-fin cylinder tilts forward toward
negative z and uses chrome atlas regions for its core, head, fins, flange and
studs. The fan rim and outlet cap use dark FIN shades. The outlet retains the
exhaust locator. The engine ships 128 cubes and 234 UV-bound faces.
Distinct referenced engine colour regions use 332,576 decoded bytes before packing.

The head uses all 296 allocated cubes across eight assemblies. The original target was 280.
The flared lamp neck meets the handlebar wings at a narrow waist with shared
vertices. The casting compensates for outward face shading by interpolating shared corner
lighting within the ivory tint range. The rear tapers to a raised oval boss with a shaded recess ring.
The inclined dial sits flush inside a 0.16 px deep chrome bezel. The casting
crown stays on the dial seat out to the rider-facing edge of the bezel, so the
rim underside is embedded in the casting all round.
The collar follows the steering axis. Its joint crosses the chrome shield
bead and continues down the front of the column. The fixed rubber ferrules and
tinted bib ends share polygons with complementary masks. The grips retain
their measured axes and use one plate per octagonal end cap. Chrome ribs are drawn across the
switch housings. The mirror backs carry a dark upper reflection band, with
near-black lens-material glass (MER 0, 0, 35) on the rider side. The reflector shadow falls on the
viewer's right in front view. The casting samples at 12–20 texels per
model pixel and the dial at 23, with a 24-texel ceiling after raster rounding.
The flight preview expands switched lamp faces into emissive texel polygons for bloom.
Adjacent chrome rim plates alternate in depth by 0.004 px to prevent coplanar overlap.
The headlamp bezel stays on `steer`. The 17 rectangular lens plates on
`headlights` meet edge to edge behind its round opening, so the opaque lamp
material samples opaque colour across every face.

Each area module declares its source cube `ALLOCATION` and exact `ASSEMBLIES`
counts. The generator enforces each allocation, unique assembly names and the
1,907-cube source ceiling in `tools/scooter_dims.py`, equal to the measured source count.
The individual allocations total 1,941 cubes and allow tradeoffs within that global ceiling.
The stand, struts and hover glow share a 45-cube allocation and use 29 source cubes.
The three geometries ship 1,050 fixed, 855 paint and 50 lit cubes, for 1,955
cubes and 3,577 UV-bound faces. The fixed, paint and lit geometries bind 2,630,
855 and 92 faces respectively. Each geometry has zero visible coplanar face pairs. The repeated lit cubes are 17 headlamp, 19 tail
lamp and 14 glow cubes. Scooter textures decode to 2,652,368 bytes (2.529 MiB).
See the measured area allocation in [ADR 0251](../adr/0251-add-the-scooter-kind.md).
The render-budget fixtures pin cubes and faces per geometry, and
`tests/packs/renderBudget.test.ts` keeps their sum within the 2,000-cube target.
Lower the fixtures when the count falls. Raising the scooter's shipped cube count requires owner approval.
The kind's entity and driving rules are in [Scooter](scooter.md).

The shield area uses 330 of its 330 cubes. On `body`, plates follow the rounded
shield and its flaring spine, with raised chrome edging and a pitched, slotted
horn cover. On `steer`, the front fender's arch and valances share the same
stations along the wheel. At the trailing station the upper and lower valance plates
share their cut edge. The upper paint face sits 0.015 model pixels behind
the hem so the overlapping texels have distinct depths.
Each plate along the lower hem places that edge on a horizontal
texture boundary, so the wheel opening follows the geometry between stations.
The fender ends turn inward at the first and last stations.
Two fasteners occupy complementary chrome and ivory texels in the valance.
The crown shadow follows a curved binary mask at up to 32 texels per pixel.
The rider-facing shield uses 8 texels per pixel, the front face uses 10,
the shoulder and fender arch use 12,
and the valance uses 14. Both shield skins sample a continuous normal and height
field. Each plate compensates for its own orientation before storing its ivory
texels. The rider-facing skin clears the central web by 0.12 model pixels at
the centreline and meets the front skin at the shoulders. A blue-grey chrome
strip carries a continuous highlight with a soft shadow across its width.
The spine flares along curved rails with tucked returns. Its highlight follows the width of the pressing. The spine
uses 16 texels per pixel on its face and 20 on its central web.
The centred fender arch clears the outer shield skin, and the fender clears the front tyre, fork and spring in the road pose. The trailing returns end above the pointed hem, and the central web sits behind the horn grille.
The wheel-facing underside is open.
The four assemblies are `shield_face` (124), `shield_trim` (40),
`shield_ridge` (55) and `shield_fender` (111).
Floor runs, rails, floor-edge tubes, treads, the rider-side frame cover and suspension remain outside this area. The body area builds the rails, edge tubes, treads, deck, roll skins and frame cover, and the running area builds the suspension.

The sixteen paints follow the shared dye order. Each group sets the vanilla dye index for the paint material (0266). Khaki and white both select white, the default paint (0076). Dye colour multiplies the ivory texels, preserving shading and binary alpha.
Material maps distinguish polished chrome, semi-gloss paint, rough rubber and leather,
smooth lenses, the plate, and cast metal. The switched lit maps cover `head_lens`,
`lens_head`, `lens_tail_glow`, and `lens_amber`; mirror glass and transparent cutouts do not glow.
A transparent 16 by 16 item icon shows the scooter facing right.

- Agreement: Proposed
- Basis: [0009](../adr/0009-vehicle-model-conventions.md), front direction and model bones; [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md), named compound assemblies and the pending device confirmation of rotation order.
- Implementation: `tools/scooter_textures.py`, `tools/gen_scooter.py`, `tools/atlas_passes.py`, `tools/face_crop.py`, `tools/scooter_dims.py`, `tools/scooter_atlas.py`, `tools/scooter_kit.py`, `tools/generators.json`.
- Verification: `tests/tools/scooterTextures.test.ts` checks binary alpha, retired files, fixed and paint region separation, material finishes, lamp masks, texture sets, and icon transparency,
  plus atlas sizes, decoded colour storage, and repeated shield, head and engine plate regions. `tests/tools/regionAtlas.test.ts`
  checks mirrored region sharing and signed UV placement.
  `tests/tools/scooterKit.test.ts` checks mirrored corners, measured dimensions and
  deterministic builds. `tests/tools/scooterPlates.test.ts` checks plate orientation, sampled texels through the fixed, paint and lit passes,
  and the removal of fully transparent faces.
  `tests/tools/scooterPaintRegions.test.ts` verifies pass ownership and ivory face samples.
  `tests/packs/scooterModel.test.ts` pins the bone contract, assembly membership,
  atlas bounds, head paint cutouts, and per-area budgets against the generated model and Python builders.
  `tests/tools/scooterWheelDetail.test.ts` checks the rolling radii, hub contact, disc hardware,
  whitewall circularity, shoulder alignment, tyre clearance, and fork leg paint coverage.
  `tests/packs/renderBudget.test.ts` checks the shipped cube target.
  `pnpm model:check` checks
  `docs/images/scooter-side.png` and `scooter-front-left.png` freshness.
  `tests/tools/scooterRear.test.ts` pins the rotated rear bounds and rider contact
  heights, verifies the lens masks and projects the generated plate UVs into a
  rear view to check the upright lettering.
  `tests/tools/scooterShield.test.ts` pins both rotated bone envelopes and checks
  assembly ownership, valance edge alignment, paint shading, complementary
  hardware masks, grille slots, crown coverage, web and arch clearance, the trailing
  tip and the continuous chrome highlight.

### Camper plate areas

- Applies to: Camper areas that build plates with `tools/plate_kit.py`.
- Rule: Register pieces before packing the camper atlas. Assign each distinct material and tile pair a region named `<area> plate <index>` in first-use order, including uniform tiles for solids. Emit region-bound cubes in the build frame so the final x mirror moves each texel with its plate. Reject unpacked registries and unregistered tiles at emission. Alpha must be 0 or 255. Only `CUTOUT_BONES` (currently `body_cutout`, `fridge_top_door`, `fridge_bottom_door`, `seat_0` and `seat_1`) may sample alpha 0. The base controller binds them to `Material.cutout`, and previews skip transparent texels on those bones. The camper preview reads bone material bindings from the base controller. It draws bones bound to `Material.default` as opaque regardless of texel alpha. Plates cannot use lamp or glow bones or overlap wheel wells or the drawer cavity. Compound rotations require an assembly. Assembly names start with `<area>_`. Budgeted areas list their assembly members in `AreaCubes.assemblies` without automatic assignment.
- Agreement: Proposed
- Basis: [0265](../adr/0265-build-vehicle-models-from-plates-and-textures.md) Decision on plate geometry and binary alpha. [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) Decision on assembly membership.
- Implementation: `tools/camper_plates.py`, `tools/gen_camper.py`, `tools/render_preview.py`, `packs/yasu_ride_rp/render_controllers/yasu_ride/camper.rc.json`
- Verification: `tests/tools/camperPlates.test.ts`, `tests/packs/camper/cutout.test.ts`, `tests/tools/renderPreview.test.ts`

### Camper generator modules

- Applies to: Camper geometry generation and the final cube ownership fixture.
- Rule: `region_atlas.RegionRegistry` owns immutable named texture regions and material classifications. `region_atlas` delegates deterministic MaxRects packing to `atlas_pack.search`. See [Atlas packing and cache](testing-and-ci.md#atlas-packing-and-cache) for the order trials and disk cache. Packing resolves `RegionRef.uv` in atlas texels without rotation or resampling; default gutters are two transparent texels between regions. The nested swatch atlas is the 114 by 251 `base` region, with local swatch/hardware coordinates unchanged. A base-only pack keeps origin `(0, 0)`, geometry and texture bytes. `camper_kit.prepare_layout()` calls each area's optional `register_regions(registry)` hook in `AREA_ORDER` before a single shared pack. Layout access and the first swatch face prepare this final layout lazily, so independent `build()` calls use the same coordinates. No area resolves UVs during registration. Repacking may move the steering textures. The wheel, column and lever retain each face's signed UV rectangle relative to its region in `base` or `cab DARK19`. The lit swatch mask and chrome tile in the base MER map follow the registered base origin. `render_atlas` returns RGBA bytes; generation retains explicit face bindings, assigns remaining faces to the registered region containing their complete UV rectangle, and rejects faces outside all regions. It audits exact pixel-function output, region bounds/separation, and both endpoints of every emitted face. Area builders return fresh bone cube lists without file writes. The orchestrator preserves bone order and writes final ownership ranges alongside the assets. The soft-furnishing area replaces the original dinette and bedding upholstery; its three FABRIC regions join the interior materials before packing. Generate `camper.png` as the single khaki colour atlas with its base MER map and the lit colour and MER maps. The client base pass uses `Texture.default` directly. Item, README, and pack-icon previews use the same khaki atlas. Camper previews cap dense textured faces at `CAMPER_CELLS_PER_UNIT = 16` cells per model pixel along each edge. Round rotated edge lengths to six decimal places before taking the cell-count ceiling so trigonometric noise cannot change tessellation. Lower-density UVs retain their texel boundaries; generated pack textures retain full resolution.
- Agreement: Accepted
- Basis: [0067](../adr/0067-camper.md) Decision, "The orchestrator preserves bone order and writes final ownership ranges to `tests/packs/fixtures/camper-areas.json` without adding cube fields"
- Implementation: `tools/gen_camper.py`; `tools/camper_kit.py`; `tools/region_atlas.py`; `tools/atlas_pack.py`; `tools/atlas_pack_free_space.py`; `tools/atlas_pack_width.py`; `tools/camper_regions.py`; `tools/camper_golden.py`; `tools/generators.json`; `tests/packs/fixtures/camper-areas.json`; area modules listed below.
- Verification: `tests/tools/atlasPack.test.ts` checks packing repeatability, the area bound for large requests, and rectangle overlap and containment properties. `tests/tools/regionAtlas.test.ts` covers deterministic packing, gutters, bounds, UV mapping, flipped placements and byte corruption. `tests/tools/camperRegions.test.ts` covers shower material declarations, binary alpha, assembly declarations, the 250-cube source budget and plate UVs after atlas relocation. `tests/tools/approvedAssets.test.ts` checks the approved shower region RGBA hashes independently of atlas placement. `tests/tools/camperGolden.test.ts` checks `camper_golden.py compare --golden-dir DIR [--area NAME]` with temporary compressed-model/region fixtures: match exits 0, mismatch prints a unified diff and exits 1; area selection compares the selected area's cube geometry by bone and its used regions. The CLI reads current pack geometry, registry placements and area ranges, and golden `packed_origin` values. Area labels are exact: module and spike feature names that differ appear as missing content on the corresponding side; there is no inferred aliasing. Geometry comparisons use actual selected cubes, including when an ownership range is stale. Local golden artifacts are never imported or committed. `tests/packs/camperAreas.test.ts` "assigns every final camper cube to exactly one area range", "builds independent areas repeatedly without changing the shared atlas"; `pnpm model:check` checks fixture freshness. Other areas retain their geometry and base-local atlas pixels when new regions move the packed base; the fifteen unused colour atlases are removed. `tests/tools/camperAtlas.test.ts` "writes only the khaki colour atlas and companion maps" checks generation into an empty directory.

`gen_camper.build()`, which tests import, is the entry point for building the camper.
It loads the following area builders through `tool_loader.load_tool`, merges their
output, cuts wheel wells in the body and dinette seats, extracts lamps and glass,
mirrors the model, and audits the atlas. `main(argv)` calls `build()` and writes
the assets and ownership ranges. Each builder exposes `AREA`
and `build() -> AreaCubes` (with `AreaCubes` from `tools/area_cubes.py`), and loads
only shared tools. The fridge, front, cab seats, shower, and cab builders also declare
`ALLOCATION` and `ASSEMBLIES`. The generator checks their source cube counts after
building the areas and validates their declared compound-rotation assemblies before
writing. `tools/camper_kit.py` owns shared dimensions, cube helpers, the palette, and
base atlas allocations. It registers the soft area's fabric regions before packing.
`AreaCubes.merge` concatenates cube lists and assembly member lists in call order and
preserves bone insertion order; the orchestrator separately retains the existing bone
draw order.

| Build order | Module                           | Geometry area                                                    |
| ----------- | -------------------------------- | ---------------------------------------------------------------- |
| 1           | `tools/camper_shell.py`          | Ceiling, window frames, W, vent lid, service and storage hatches |
| 2           | `tools/camper_surfaces.py`       | Carpet floor, wall veneer, backsplash tile and oak dinette table |
| 3           | `tools/camper_curtains.py`       | Side-window curtains, inserted after their respective panes      |
| 4           | `tools/camper_door.py`           | Entry door, fixed surround, fold-out step                        |
| 5           | `tools/camper_front.py`          | Nose, grille, windshield, cab-over, front lamps, mirrors         |
| 6           | `tools/camper_rear.py`           | Rear profile, lamps, bumper, ladder                              |
| 7           | `tools/camper_roof.py`           | Air conditioners, vents, edge rails, rack                        |
| 8           | `tools/camper_running.py`        | Chassis, wheels, hover glows                                     |
| 9           | `tools/camper_cab.py`            | Dashboard, controls, pedals and door trim                        |
| 10          | `tools/camper_cab_seats.py`      | Mirrored cab bucket plates, edge bands and upholstery            |
| 11          | `tools/camper_bed_bunk.py`       | Wooden lower-bed base, upper deck and posts                      |
| 12          | `tools/camper_fridge.py`         | Fridge carcass and doors                                         |
| 13          | `tools/camper_kitchen.py`        | Counter, sink, range and burner                                  |
| 14          | `tools/camper_kitchen_fronts.py` | Drawers and overhead cabinet fronts                              |
| 15          | `tools/camper_room.py`           | Hollow lower kitchen carcass                                     |
| 16          | `tools/camper_shower.py`         | Shower room, toilet, shower head                                 |
| 17          | `tools/camper_ceiling.py`        | Planter hook and ceiling lamps                                   |
| 18          | `tools/camper_dinette.py`        | Empty area hook; surfaces owns the table and soft owns seating   |
| 19          | `tools/camper_soft.py`           | Dinette seats and bed/bunk upholstery                            |
| 20          | `tools/camper_arches.py`         | Interior wheel-well panels                                       |

The generator also writes `tests/packs/fixtures/camper-areas.json` through `Outputs.fixture_json` with `indent=2` and a trailing newline,
relative to the repository root. It maps each area's original cube indices through the
buried-face cull, skips fully removed cubes, and merges adjacent surviving indices.
Each area's bone entry is an inclusive `[first, last]` range or a list of such ranges for
interleaved cubes. No ownership field enters a cube.
`tests/packs/camperAreas.test.ts` checks that the ranges cover every cube exactly once.
`pnpm generate` and `pnpm model` recreate this ignored build fixture. Its generator keeps two-space indentation; parsed-content checks remain available through `tools/run_generators.py --check`.

### Preview checks in CI

- Applies to: preview and icon freshness checks in the unit workflow.
- Rule: Pull requests select preview scenes through `tools/select_model_scenes.py` and check each selected manifest entry in the `model-scene` matrix with fail-fast disabled. The SUV scene owns pack icons and the gear scene owns item icons. Non-render entries run separately in `model-others`. Main pushes run every scene plus the full `pnpm run model:check`, which remains available locally. Selection rules, skipped-job handling, and workflow tests are specified in [testing and CI](testing-and-ci.md#conditional-model-checks) and [ADR 0057](../adr/0057-skip-model-check-when-inputs-unchanged.md).

- Agreement: Accepted
- Basis: [0057](../adr/0057-skip-model-check-when-inputs-unchanged.md) Decision, per-scene selection and full main checks.
- Implementation: `.github/workflows/unit-test.yml`, `tools/select_model_scenes.py`, `tools/generators.json`, `tools/run_generators.py`.
- Verification: `tests/tools/modelCheckWorkflow.test.ts` checks matrix and aggregate gate wiring; `tests/tools/selectModelScenes.test.ts` checks selection rules. Live GitHub matrix behavior and wall-clock timing require a pull-request run.

### Front of every vehicle model

- Applies to: the geometry files `suv.geo.json`, `camper.geo.json`, `sportsboat.geo.json` and `bulldozer.geo.json`.
- Rule: The front of a vehicle is the model's -z side and its rear is +z. The sports boat generator builds the bow at +z and rotates the geometry half a turn about the y axis just before writing, so the written file has the bow at -z. The preview renderer relies on this: the headlight beam is drawn toward lower z.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "The front of the entity is the model's -z side"
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/camper.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/bulldozer.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/scooter.geo.json`; `tools/sportsboat_export.py` (`FRAME`); `tools/plate_export.py` (`convert`); `tools/render_preview.py` (`ground_layers`, `water_layers`)
- Verification: `tests/packs/model.test.ts` "faces -z: front wheels, front doors and front seats sit at lower z than the rear ones"; `tests/packs/bulldozerModel.test.ts` "keeps the front at -z"; `tests/packs/resourcePack.test.ts` "turns each rear hub to face the rear, with the prop behind its wheel". Not verified: no test asserts the front direction of the camper or the sports boat file directly (the camper and boat tests only state it in comments and derive other positions from it), and the models in game on any device.

### Bone names

- Applies to: the five vehicle geometries, every mode.
- Rule: Every vehicle geometry has the bones `root`, which has no parent, and `body`, whose parent is `root`. A part that exists on a vehicle uses the standard bone names: the SUV has `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `door_fl`, `door_fr`, `door_rl`, `door_rr` and `seat_0` to `seat_3`; the camper has the four `wheel_*` bones and `seat_0` to `seat_3` but names its entry door `door_entry`, not `door_f*`, and also has `door_glass`; the bulldozer has `seat_0` as its only seat, one door bone `door_l` and `door_glass`, and no wheel bones; the sports boat has no wheel, door or seat bones; the scooter has `wheel_front` and `wheel_rear` (under `steer` and the fold bones `wheel_front_fold` and `wheel_rear_fold`), `seat_0` and `seat_1`, and no door bones. The positions of the wheel and door pivots are stated in the SUV body and seats topic.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Standardize the bone names as follows: `root`, `body`, `wheel_fl` / `wheel_fr` / `wheel_rl` / `wheel_rr`, `door_fl` / `door_fr` / `door_rl` / `door_rr`, `seat_0`–`seat_3`"
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/camper.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json`; `packs/yasu_ride_rp/models/entity/yasu_ride/bulldozer.geo.json`
- Verification: `tests/packs/model.test.ts` "has all the conventional bones"; `tests/packs/camper/shell.test.ts` "connects every standard bone to root without cycles"; `tests/packs/bulldozerModel.test.ts` "has exactly the bone contract, each bone parented to body except root, body, blade, blade_wide, the lift rods, and door_glass". `tests/packs/sportsboatModel.test.ts` asserts the sports boat bone list. Not verified: the models in game.

### Exhaust locator

- Applies to: the SUV and camper geometries, locators on `body`.
- Rule: The SUV and the camper each mark the exhaust position with a locator named `exhaust` on `body`. The sports boat uses `jet_left` and `jet_right` behind the stern for its wake. The bulldozer uses `thruster` for its outlet.
- Agreement: Accepted
- Basis: [0009](../adr/0009-vehicle-model-conventions.md) Decision, "Mark the exhaust position with the locator `exhaust`"
- Implementation: `packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json` (`body` locators); `packs/yasu_ride_rp/models/entity/yasu_ride/camper.geo.json` (`body` locators)
- Verification: `tests/packs/model.test.ts` "has the exhaust locator on body"; `tests/packs/camper/shell.test.ts` (the `body` locator list and `locators?.exhaust`). Not verified: where the exhaust particles show in game.

### Compound rotations only in registered assemblies

- Applies to: every cube written by the SUV, camper, sports boat and bulldozer generators, and by the generators that check with an empty table (camping gear, gas lantern, monitors); every shipped vehicle model test.
- Rule: A cube may carry rotation about two or more axes only when it belongs to a named assembly declared by its generator; every other cube has at most one non-zero axis. A rotation angle counts as non-zero beyond a tolerance of 1e-6. Before writing a model, the generator calls `assert_axes` with the final cubes and a mapping from assembly name to its member cubes in the final coordinate frame, and `assert_axes` raises `ValueError` for a compound cube that is not an equal-by-value member. When it is also given the generator's table, it raises when an assembly is missing from the table, is registered with a non-zero count but not supplied, or holds a different number of cubes than the table declares. The bulldozer monitor screens are checked with an empty mapping. The boat exporter registers compound shapes by model area in `GROUPS` before culling. The shipped boat test checks each area count. The shipped-model tests share `assertOneAxis` and `multipleAxes` from `tests/packs/oneAxis.ts` and each declares its own membership.
- Agreement: Proposed
- Basis: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) Decision.
- Implementation: `tools/cube_tilt.py` (`assert_axes`, `axis_count`, `compound_cubes`); `tools/suv_plate_export.py` (`ASSEMBLIES`); `tools/gen_camper.py` (`ASSEMBLIES`); `tools/sportsboat_export.py` (`GROUPS`, `build`); `tools/gen_bulldozer.py` (`ASSEMBLIES`); `tools/monitor.py`; `tests/packs/oneAxis.ts`
- Verification: `tests/packs/oneAxis.test.ts` "requires membership by cube value for any pair of nonzero axes", "allows unregistered cubes with at most one axis beyond the tolerance"; "allows compound rotations only in declared assemblies (ADR 0167)" in `tests/packs/camper/shell.test.ts`; `tools/gen_suv_plate.py` and `tools/gen_bulldozer.py` validate their declared assemblies during generation; `tests/tools/cubeTilt.test.ts` "requires a declared assembly for compound tilt results". `tests/tools/cubeTilt.test.ts` also checks rotations at the 1e-6 tolerance. The dev-only `yasu_ride_test:rotation_probe` compares compound rotations with one-axis references; device confirmation is pending the owner. Not verified: the count check of `assert_axes` has no direct test, and the generators' own `assert_axes` calls run only when a generator runs (`pnpm model:check`).

### Tilting an assembly

- Applies to: `tilt_assembly` in `tools/cube_tilt.py`, and the generators that call it.
- Rule: `tilt_assembly(cubes, pivot, axis, degrees, assembly=None, assemblies=None)` moves the cubes rigidly about one line through `pivot` along the x axis (any other axis raises `ValueError`). The default `assemblies` table is empty. When a tilted cube ends up with rotation about more than one axis, `assembly` must be a key of `assemblies`, otherwise `ValueError` is raised. A tilt of zero degrees returns copies and is still rejected when a cube is already compound and `assembly` is not registered. The cube's rotation is composed in the order z outermost, then y, then x innermost, with the tilt applied on the left of the cube's own matrix (`cube_matrix`).
- Agreement: Proposed
- Basis: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) Decision, "`tilt_assembly(cubes, pivot, axis, degrees, assembly=None, assemblies=None)` requires the name to be a key in the supplied table whenever a result carries multiple axes."; [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) Decision, "The default table is empty; unknown or missing names fail with `ValueError`, including a zero-degree tilt of an already compound cube."; [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) Decision, "Preserve the rotation-order assumption from 0166: `Rz(-rz) * Ry(ry) * Rx(-rx)`, z outermost and x innermost."
- Implementation: `tools/cube_tilt.py` (`tilt_assembly`, `cube_matrix`); `tools/gen_noga_chair.py`
- Verification: `tests/tools/cubeTilt.test.ts` "tilt_assembly (ADR 0166)" cases, including "composes the tilt after the cube's own z turn, Rx * Rz", "changes nothing for 0 degrees" and "requires a declared assembly for compound tilt results". Not verified: that the rotation order matches the game for a compound cube; 0167 says confirmation on a device is pending and no check is recorded.

### Named face sides

- Applies to: every tool that reasons about where a named cube face sits in a geometry file (the cull, the preview renderer, the pack tests).
- Rule: `east` is the minimum x side, `west` the maximum x side, `north` the minimum z side, `south` the maximum z side, `down` the minimum y side and `up` the maximum y side. Generators that only name faces in UV maps are unaffected.
- Agreement: Accepted
- Basis: [0259](../adr/0259-bedrock-draws-east-on-the-minimum-x-side.md).
- Implementation: `tools/face_sides.py` supplies the cull and preview renderer. `tests/support/modelFaces.ts` mirrors its axes, signs and corner order. Preview UV vertex order stays position-based: maximum x uses the `west` order; `flip_side_u` and poses are unchanged.
- Verification: confirmed in game on an iPad with diagnostic camper builds (0259 table). `tests/tools/faceSides.test.ts` checks Python/TypeScript parity; `tests/packs/camperFaceSides.test.ts` pins the confirmed convention by checking outward `east` faces and buried `west` faces on left-wall trim at x = -24. The full regenerated pack still needs the owner's iPad check in [manual-test.md](../manual-test.md).

### Buried face culling

- Applies to: per-face UV geometry passed to the shared generation pass, including `geometry.yasu_ride.bulldozer`.
- Rule: Cull a face only when a distinct, solid, opaque cube in the same non-excluded bone contains all four corners after a 0.001 px outward shift. Check containment in the occluder's local frame. The normal axis is strict and the two lateral axes allow an inclusive 1e-6 px tolerance. Verify opacity across every texture that can draw each occluder face. Exclude bones that bind blend materials, and exclude all bones of a block using the blend render method.
- Agreement: Proposed
- Basis: [0256](../adr/0256-cull-buried-faces-at-generation.md).
- Implementation: [tools/face_cull.py](../../tools/face_cull.py). `tools/gen_camper.py` culls the rounded camper and drawer-item geometries using their bound colour textures. It culls the camper against `camper.png` alone before selecting the lit faces. `tools/gen_bulldozer.py` culls the main bulldozer geometry using all paint textures and the lit texture, excludes `glass` and `door_glass`, and writes a tracked policy record. The camper generator excludes the camper's glass bones and the drawers' sugar pot bones and writes a tracked policy record for each geometry. The SUV culls the [fixed pass](../../tests/packs/fixtures/face-cull/yasu_ride.suv.json) and [paint pass](../../tests/packs/fixtures/face-cull/yasu_ride.suv_paint.json) separately, excluding `headlights`. The khaki and dye atlases share the same alpha mask. The scooter generator culls the mirrored, rounded geometry before splitting the render passes. It requires six faces on each occluder and checks each face for opacity against the single atlas bound to its fixed or paint UV space, and excludes `glow_*`, `headlights`, and `tail_lights` because the lit pass remaps their UVs. It writes a tracked policy record for each of the fixed and paint geometries. The sportsboat generator culls the fixed and paint geometries in their own atlas layouts, excludes `windshield` and `headlights`, and writes a tracked policy record for each culled geometry. `tools/gen_tent.py` culls the rounded tent geometry using all fly paint textures, excludes the blend-material `lantern_glass` bone, and writes a tracked policy record. [tools/gen_camping_gear.py](../../tools/gen_camping_gear.py) culls standalone decor and pair geometries against the shared 512 x 512 atlas after applying the cube budgets to the uncut shapes. It excludes every bone of standalone sugar pot decor because the block uses blend, and writes a tracked policy record for each geometry.
- Verification: [tests/tools/faceCull.test.ts](../../tests/tools/faceCull.test.ts) checks containment and opacity. [tests/packs/faceCullPolicy.test.ts](../../tests/packs/faceCullPolicy.test.ts) checks recorded textures and exclusions against the pack's render bindings. Open issue: culling is in place and reduces faces (camper base 33,534 to 27,309), but its effect on frame rate is unmeasured; the iPad run was smooth before and after and could not discriminate ([0256](../adr/0256-cull-buried-faces-at-generation.md) Measurements).

### Camping gear geometry kit

- Applies to: Camping gear geometry built through the shared pure Python kit.
- Rule: Rings reuse the panel ring corner overlap. Lofts build local pitch before yaw, and each loft panel spans every corner of its band so a tapered band leaves no corner gap; stepped panels take each vertex from the step end on the visible side and span the hidden end along the edge. Tubes use yaw and local pitch without roll. Compound cubes require a registered assembly. `COMPOUND_TILTS = False` selects yaw-only loft steps and tube stairs with rise at most 0.5 px. Extrusions use conservative horizontal slabs. Plates use texture alpha bounds, or conservative strips with holes when `ALPHA_CUT_PLATES = False`. Builders are deterministic, copy caller data, and check the active rotation rule.
- Agreement: Proposed
- Basis: [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) Rotation rule.
- Implementation: `tools/gear_kit.py`
- Verification: `tests/tools/gearKit.test.ts` "closes rings with overlapping yaw-only edges and validates sizes", "closes constant lofts in both modes and builds local pitch before yaw" (including growing and shrinking outlines, outward and inward), "extrudes convex and concave profiles without gaps and with exact bounds", "plates use exact alpha bounds or conservative strips avoiding offset holes", "tubes contain segment endpoints and switch to yaw-only stairs". Client verification remains pending under ADR 0247.

### Shared decor pair layouts

- Applies to: Camping gear pair block geometry generated by `tools/gen_camping_gear.py`.
- Rule: Frozen `PairLayout(name, ends)` values in `PAIR_LAYOUTS` define exactly `board` (`((0, -3.5), (0, 3.5))`) and `table` (`((3.3, 0), (-3.7, 0))`). `PAIRS` selects a layout per kind: shelf, cabinet and fridge use board; table uses table. Generate `models/blocks/yasu_ride/<layout.name>_decor_pair.geo.json` once per layout with identifier `geometry.yasu_ride.<layout.name>_decor_pair`. Blocks retain their saved identifiers, per-kind heights and door settings, and `end{end}_{item_id}` visibility bones. Drawers retain their independent geometry. The old shelf, cabinet and fridge geometry files are removed. Check mode reports every orphan `*_decor_pair.geo.json` without writing; regeneration removes orphans.
- Agreement: Proposed
- Basis: [0108](../adr/0108-two-items-on-each-shelf-board-and-the-table.md) Decision / The pair blocks; [0123](../adr/0123-a-fridge-in-place-of-the-camper-shelf.md) Decision / Blocks.
- Implementation: `tools/gen_camping_gear.py` (`PairLayout`, `PAIR_LAYOUTS`, `PAIRS`, `pair_geometry`, `pair_block`, `main`).
- Verification: `tests/tools/decorPairLayout.test.ts` checks layout values, immutability, every pair block reference, the exact geometry file set and orphan detection/removal. `tests/packs/campingGear.test.ts` resolves geometry through block identifiers and checks item offsets, visibility and budgets. In-game rendering remains a device check.

### Shared texture modules

- Applies to: the generators in `tools/` that write textures: SUV, camper, sports boat, bulldozer, camping gear, and the generators that use `tools/mer_atlas.py`.
- Rule: Generators import their sibling tools through `load_tool(name)` in `tools/tool_loader.py`, which is cached with `functools.cache` and loads the file with `importlib`. Because isolated Python (`-I`) leaves the script directory off the import path, a generator first puts its own directory on `sys.path`. `tools/png_codec.py` holds `encode_png` and `decode_png`, the only PNG encoder and decoder in `tools/`. `texture_io.py`, `render_preview.py`, `mer_atlas.py` and the two probe generators call it. `tools/vec3.py` holds the tuple vector operations that `plate_geometry.py` re-exports. `tools/value_noise.py` holds `hash_noise` and `noise` for the camper surfaces and shower. `tools/shapes.py` holds `Rect` (half-open integer texel bounds), `Cuboid` (axis-aligned model bounds with ordered corners) and the `CubeRecord` and `FaceRecord` dictionary types. `tools/rgb.py` holds `Rgb`, `Rgba` and the checked constructors `rgb` and `rgba`. `dye_palette.py` builds its colours through them. `tools/mer.py` holds the validated `Mer` value (each channel an integer from 0 to 255), `MER_OFF`, `MER_LIT` and `mer_painter`, and does no I/O. `tools/texture_io.py` holds `Outputs`, `rgba_bytes`, `texture_set_doc` and `write_texture_set` (a 1.16.100 texture set with at most one relief map). `tools/lit_textures.py` holds `build_lit_textures`, which writes `<kind>_lit.png`, `<kind>_lit_mer.png` and `<kind>_lit.texture_set.json` from a colour callback and an `is_lit` test. `tools/texture_variants.py` holds `UniformMer`, `Variant`, `VariantTextures` and `write_variants`, which preserve the first name for each distinct (colour, MER) pair and share equal MER content. A variant may explicitly supply `UniformMer` only when every sampled texel of its pass has the same MER value; there is no automatic detection. The writer compares uniform values by value and writes `value.rgba()[:3]` as a list in the texture set without a MER PNG. `tools/tinted_paint.py` maps one paint pass to a baked default atlas and a shaded atlas for engine tinting. Both preserve the binary alpha mask and share one uniform MER. The SUV exporter uses `tools/dye_palette.py` to multiply each prototype shade by khaki for the baked atlas and keeps the original shades for the tinted atlas. Boat paint uses `UniformMer(Mer(0, 0, 16))`. Scooter paint uses `UniformMer(MER_BY_MATERIAL[atlas.Material.PAINT])`, or `[0, 0, 90]`; scooter fixed keeps its MER PNG. The generator removes obsolete per-paint files and the old `scooter_paint_mer.png` or reports them stale under `--check`. Because generated textures are gitignored, `write_variants` also removes, through `Outputs.remove`, any `<variant>.png`, `<variant>_mer.png`, `<variant>.texture_set.json`, `<kind>_mer.png` or `<stem>.png` and `<stem>.texture_set.json` for a caller-listed `retired` stem when it did not store those files this run (the camper retires `camper_interior_mer`, `camper_mirror` and `camper_mirror_mer`), so a checkout generated under the per-variant layout drops those files. The SUV, sports boat, camper, sofas and bulldozer use it. Resort preview and item rendering resolve the optional `texture` field in `tools/resort_gear.json`, falling back to `geometry`; both sofas use `sofa_single.png`. `gen_item_catalog.py` and `render_preview.py` also load `texture_io`; `gen_sounds.py` is outside the model generator plan.
- Agreement: Proposed
- Basis: [0193](../adr/0193-shared-texture-tooling.md) Decision, "Generators load shared modules with `tool_loader.load_tool`:"; [0193](../adr/0193-shared-texture-tooling.md) Decision, "`tools/mer.py`: a validated `Mer(metalness, emissive, roughness)` value with `rgba()`, the constants `MER_OFF` and `MER_LIT`, and `mer_painter(lookup, default)`. It does no I/O."; [0193](../adr/0193-shared-texture-tooling.md) Decision, "`tools/lit_textures.py`: `build_lit_textures` writes `<kind>_lit.png`, `<kind>_lit_mer.png` and `<kind>_lit.texture_set.json` from a colour callback and an `is_lit` test."; [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md) Decision, "`tools/tool_loader.py` exposes cached `load_tool(name)` through `functools.cache` and `importlib`."
- Implementation: `tools/shapes.py`, `tools/rgb.py`, `tools/png_codec.py`, `tools/vec3.py`, `tools/value_noise.py`, `tools/tool_loader.py` (`load_tool`); `tools/mer.py` (`Mer`, `MER_OFF`, `MER_LIT`, `mer_painter`); `tools/texture_io.py` (`texture_set_doc`, `write_texture_set`); `tools/lit_textures.py` (`build_lit_textures`); `tools/gen_camper.py`; `tools/sportsboat_export.py`; `tools/gen_bulldozer.py`; `tools/gen_suv_plate.py`; `tools/mer_atlas.py`
- Verification: `tests/tools/shapes.test.ts`, `tests/tools/rgb.test.ts`, `tests/tools/pngCodec.test.ts`, `tests/tools/vec3.test.ts`, `tests/tools/valueNoise.test.ts`, `tests/tools/mer.test.ts` "validates channels and preserves them in RGBA", "paints the lookup value or the supplied default"; `tests/tools/textureIo.test.ts` "accepts one relief variant and preserves texture sets without relief"; `tests/packs/litTextures.test.ts` "generates a matching color atlas, maximum-emissive MER mask, and exact texture set". Not verified: no test covers `tool_loader.py` on its own, or the `sys.path` bootstrap.

### Writing and comparing generated textures

- Applies to: `Outputs` in `tools/texture_io.py`, used by `--check` runs of the generators.
- Rule: `Outputs` is the sole asset writer for every generator in `tools/generators.json`, including the catalog and renderer. `Outputs.touched` records each written or checked `Path`. `rgba` accepts packed renderer pixels and preserves compression level 9 and RGB pack icons. `Outputs(check)` writes JSON and PNG files, or, when `check` is true, writes nothing and compares. `Outputs.json(path, doc)` accepts a document and writes `json.dumps(doc, separators=(",", ":"), ensure_ascii=False) + "\n"` as UTF-8, without caller formatting parameters. `Outputs.fixture_json(path, doc)` writes the camper ownership fixture and `suv.anim.json` with `indent=2` and a trailing newline. Both methods compare parsed JSON values, so whitespace does not affect freshness. PNGs are compared by decoded pixel rows, not bytes, so zlib packing differences do not matter. `Outputs.remove(path)` deletes an output a generator no longer writes, or under `--check` lists it as stale with the reason `no longer generated`; a missing path is ignored. Every stale path is collected, and `finish` exits with the header and the full list of stale paths; a file that cannot be read or decoded is listed with the reason in parentheses. `rgba_bytes(width, height, pixel)` packs RGB or RGBA callbacks in row-major order using `(*pixel(x, y), 255)[:4]`. `png` uses it to pad RGB texels with alpha 255, and takes a `compress_level` (the default is zlib's) so each generator keeps its PNG bytes.
- Agreement: Proposed
- Basis: [0193](../adr/0193-shared-texture-tooling.md) Decision, "`tools/texture_io.py`: `Outputs(check)` writes JSON and PNG files, or under `--check` compares JSON parsed and PNGs by decoded pixel rows, collects every stale path, and reports them in `finish`, appending the exception reason in parentheses when reading or decoding fails."; [0193](../adr/0193-shared-texture-tooling.md) Decision, "`png` accepts RGB or RGBA texels and pads RGB texels with alpha 255 once before writing or comparing. `png` takes a `compress_level` so each generator keeps its PNG bytes"
- Implementation: `tools/texture_io.py` (`Outputs`, `Outputs.json`, `Outputs.fixture_json`, `Outputs.png`, `Outputs.rgba`, `Outputs.finish`); `tools/mer_atlas.py` (`write_or_check`)
- Verification: `tests/tools/textureIo.test.ts` "compares JSON and PNG content and reports every stale file". `tests/tools/textureIo.test.ts` also checks compact UTF-8 JSON, indented fixtures, semantic freshness after reformatting, touched paths including missing files, and exact rendered RGB/RGBA PNG bytes at compression level 9.

### Block geometry

- Applies to: every block in `packs/yasu_ride_bp/blocks/` that names a custom geometry, in the block or in a permutation.
- Rule: A geometry named by a block exists in the Resource Pack, has at least one cube, and its lowest cube starts at y 0, the bottom of the cell. The client hides every custom-geometry block in a chunk that holds a block with a cube-less geometry, so no block geometry may be without cubes.
- Agreement: Accepted
- Basis: [0101](../adr/0101-give-invisible-blocks-a-hidden-cube.md) Decision, "No block in the packs uses a geometry without cubes"; [0101](../adr/0101-give-invisible-blocks-a-hidden-cube.md) Decision, "Every custom geometry that a Behavior Pack block names must exist in the Resource Pack, have at least one cube, and start at y = 0, the bottom of the cell (finding F2 of #410)."
- Implementation: `packs/yasu_ride_rp/models/blocks/yasu_ride/`; `packs/yasu_ride_bp/blocks/yasu_ride/`
- Verification: `tests/packs/blockGeometry.test.ts` "names a geometry that exists and has at least one cube (F1)", "starts every block geometry at the bottom of the cell (F2)" (the file walks every block file, so a new block is covered). Not verified: the client behavior itself (the 2026-10-21 screenshots in 0101 Context are the only evidence, and no later client check is recorded).

### Invisible blocks use the hidden cube

- Applies to: blocks that must draw nothing: the deck floor, the camper room blocks, and the tent blocks listed in `INVISIBLE_BLOCKS` in the test.
- Rule: `geometry.yasu_ride.deck_floor` has one 1 x 1 x 1 px cube in bone `root`, from (-0.5, 0, -0.5) to (0.5, 1, 0.5). Every block that names it does so as `{"identifier": "geometry.yasu_ride.deck_floor", "bone_visibility": {"root": false}}`, so the cube is hidden. The set of blocks that name this geometry is exactly the list in `INVISIBLE_BLOCKS`; adding a block to the set means adding it to that list.
- Agreement: Accepted
- Basis: [0101](../adr/0101-give-invisible-blocks-a-hidden-cube.md) Decision, "`geometry.yasu_ride.deck_floor` has one 1 x 1 x 1 px cube in bone `root`, from (-0.5, 0, -0.5) to (0.5, 1, 0.5): at the bottom middle of the cell, starting at y = 0"; [0101](../adr/0101-give-invisible-blocks-a-hidden-cube.md) Decision, "Every block that must draw nothing names it as `{\"identifier\": \"geometry.yasu_ride.deck_floor\", \"bone_visibility\": {\"root\": false}}`"
- Implementation: `packs/yasu_ride_rp/models/blocks/yasu_ride/deck_floor.geo.json`; `packs/yasu_ride_bp/blocks/yasu_ride/deck_floor.block.json`; `packs/yasu_ride_bp/blocks/yasu_ride/camper_floor.block.json`
- Verification: `tests/packs/blockGeometry.test.ts` "hides the cube of every invisible block"; `tests/packs/deckFloor.test.ts` "references the hidden-cube model and hides its bone (ADR 0101)". Not verified: that no 1 px dot shows on a client that draws hidden bones (0101 asks for a manual check); the manual-test rows SB17, C72 and C73 in `docs/manual-test.md` have empty result cells.

### Preview renderer determinism

- Applies to: `tools/render_preview.py`, every image it writes.
- Rule: The renderer uses only the Python standard library. A scene is a frozen `Scene(name, build)` dataclass, and the ordered `SCENES` registry lists the suv, boat, camper, bulldozer, scooter, and gear scenes in preview insertion order. `SCENE_NAMES` holds their names. `select_scenes(names)` keeps `SCENES` order, drops duplicates, and raises `ValueError` naming the unknown scene and the valid names. A scene owns the images and icons its builder returns, and `render` and `raster_jobs` take a `scenes` parameter; omitting it renders all of them. Each vehicle kind builds its scenes independently and returns a frozen `SceneResult` containing its preview jobs and optional icon job. The SUV builder owns the pack icon because it uses the SUV camera and polygons. The renderer computes sine and cosine with its own series (`sin_cos`) and does not call `math.sin` or `math.cos`, so the same model renders to the same pixels on a Mac and on the Linux CI runner. Face shading is fixed (`SHADE_UP`, `SHADE_Z`, `SHADE_X`, `SHADE_DOWN`), a soft shadow lies under the vehicle (`SHADOW_*`), and the background of every preview image is transparent (the pack icon has its own opaque background). A check run compares decoded pixels of every image with the committed one, not PNG bytes. Camper previews keep opaque texture faces as compact descriptors until rasterization, then use the existing texel subdivision and shading in original polygon order. A supersampled depth probe skips a descriptor only when its whole face is behind already drawn opaque geometry; depth ties remain. Mixed-alpha and emissive faces use the existing eager path. Deferred faces use the same density cap as eager faces; visible faces cache unshaded patches for reuse across poses, and framing uses opaque face corners without expanding them. Hidden faces remain compact descriptors.
  For models loaded with `load_pass_model`, `Model.collect` reads south-face U toward model −x so mirrored plate cutouts line up on both faces. With lamps on, colored alpha-zero texels in an `entity_emissive` atlas supply full-bright RGB. Atlases without colored alpha-zero texels use ordinary alpha cutouts. The renderer draws lit overlays last and treats inverse depths within a relative tolerance of `1e-10` as equal for these overlays. This keeps coincident fixed faces from showing through when the atlases split a face into different patches. With lamps off, the renderer skips lit passes.
- Agreement: Accepted
- Basis: [0016](../adr/0016-readme-preview-rendered-from-model.md) Decision, "It uses Minecraft's fixed face shading (top 1.0, north/south 0.8, east/west 0.6, bottom 0.5), a soft ground shadow, and a transparent background"; [0016](../adr/0016-readme-preview-rendered-from-model.md) Decision, "The renderer avoids `math.sin` and `math.cos`, whose last bit can differ between platforms, so a Mac and the Linux CI runner produce identical pixels. The check compares decoded pixels, not PNG bytes, because zlib builds do not all compress identically"; [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "Everything else in 0016 stays: the standard library only, no `math.sin` or `math.cos`, a transparent background, and `pnpm model:check` comparing decoded pixels of every image in CI"
- Implementation: `tools/render_preview.py` (`sin_cos`, `SHADE_UP`, `SHADE_DOWN`, `SHADE_Z`, `SHADE_X`, `SHADOW_LAYERS`, `main`)
- Verification: `tests/tools/passModel.test.ts` checks mirrored cutouts, lamp masks and coincident faces with and without texel merging. `tests/tools/renderPreview.test.ts` "turns a rotated bone's cubes about its pivot the way the game does", "ScreenFit maps quads the same after pickling", "returns every scene in order for None and keeps SCENES order for any subset", "defers opaque texture patches without changing perspective, ties, glass or lighting" (including a pickle round trip). Not verified: no test compares Mac and Linux output; the identity of pixels across platforms rests on `pnpm model:check` passing in CI.

### Preview scene selection and timing

- Applies to: `tools/render_preview.py` command-line rendering and checks.
- Rule: Repeatable `--scene NAME` selects from `suv`, `boat`, `camper`, `bulldozer`, `scooter`, and `gear`, preserving registry order and dropping duplicates. Unknown names fail with the valid names. The option works with the default render, `--check`, `--icons`, and `--timing`; it cannot be combined with `--gear`, `--view`, or `--beach-chair-form`. Only selected scenes' previews and owned icons are built, written, or compared. A subset check does not require other scenes' files. With `--scene --timing`, stderr includes `scene=<name> build=<seconds> jobs=<count>` for each selected scene before the existing `PHASE_TIMING` summary. Build seconds cover that scene's job construction; jobs counts raster jobs, so the single SUV pack-icon job can produce multiple pack files. Without `--scene`, the full render and `pnpm model:check` retain their existing behavior.
- Agreement: Accepted
- Basis: [0016](../adr/0016-readme-preview-rendered-from-model.md) Decision (deterministic previews and decoded-pixel comparison); scene selection preserves that comparison contract.
- Implementation: `tools/render_preview.py` (`main`, `select_scenes`, `raster_jobs`).
- Verification: `tests/tools/renderPreview.test.ts` checks CLI validation, SUV subset comparisons without writes or other scenes' files, selected timing lines, and the output partition including owned icons using small scene fixtures without rasterization. `pnpm model:check` verifies the full committed output set.

### Model freshness check

- Applies to: `pnpm model`, `pnpm model:check`, and the model checking jobs in `.github/workflows/unit-test.yml`.
- Rule: `pnpm model` runs the generators with compact JSON output and then `tools/render_preview.py` last via `afterGenerators: true`, without invoking Biome, writing the previews into `docs/images` and the pack icons. `pnpm model:check` runs `pnpm generate` to ensure fresh packs, then `python3 -I tools/run_generators.py --check`, which checks every generator's output by comparing parsed JSON and decoded pixels, with `tools/render_preview.py` last. It fails naming stale files and verifies output ownership against `tools/generators.json`. CI selects scenes and other generators through `model-plan` and checks them in `model-scene` and `model-others`, as specified in Preview checks in CI above. Main pushes retain the full check.
- Agreement: Proposed
- Basis: [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "Everything else in 0016 stays: the standard library only, no `math.sin` or `math.cos`, a transparent background, and `pnpm model:check` comparing decoded pixels of every image in CI"; [0193](../adr/0193-shared-texture-tooling.md), generated-output declarations and ownership; [0057](../adr/0057-skip-model-check-when-inputs-unchanged.md), per-scene CI selection
- Implementation: `package.json` (`model`, `model:check`); `tools/run_generators.py`; `tools/render_preview.py` (`main`); `.github/workflows/unit-test.yml` (`model-plan`, `model-others`, `model-scene` jobs)
- Verification: `tests/tools/selectModelScenes.test.ts` checks selection for tools, caches, reads, outputs, unrelated art, docs, and package changes. `tests/tools/modelCheckWorkflow.test.ts` checks manifest coverage, the matrix, and aggregate skip handling. A pull request that skips the job relies on each generator declaring its external reads. Live GitHub setup and skip behavior remain unverified locally.

### Generated pack files are build outputs

- Applies to: generated pack assets and the camper ownership fixture.
- Rule: Outputs from `tools/run_generators.py --list-outputs --untracked` are ignored and never committed. `pnpm generate` recreates them, and build and Vitest ensure generation automatically. README previews, rendered item icons, all four pack icons, and face-culling policy records remain committed. `.gitignore` has exactly the untracked patterns in manifest order. Biome uses these Git ignores, with no generated-output exclusions or Linguist attributes.
- Agreement: Proposed
- Basis: [0248](../adr/0248-treat-generated-pack-files-as-build-outputs.md) Decision.
- Implementation: `.gitignore`; `biome.json`; `tools/generators.json`; `package.json`.
- Verification: `tests/tools/generatedOutputs.test.ts` checks ignore-list equality and whether manifest outputs are tracked; `tests/tools/ensureGenerated.test.ts` checks recreation and cache invalidation.

### Generator output and input declarations

- Applies to: every entry in `tools/generators.json` and its generated assets.
- Rule: Each entry has an optional `id`, defaulting to its `script`; ids must be unique, while entries may share a script. Output ownership reports identify entries by id. Each entry declares repository-relative `outputs` globs and `reads` paths outside `tools/`. Set `tracked: true` to retain all of an entry's outputs or list individual output patterns in `trackedOutputs`. `tools/**` is an implicit input, excluding paths containing `__pycache__`. `OutputManifest.load(path=PLAN)` exposes immutable `GeneratedOutput(generator, pattern, tracked)` values through `outputs()`, one owner through `matches(repo_path)`, the deduplicated input union through `inputs()`, and non-retained patterns through `untracked_patterns()`. Matching uses POSIX `fnmatch` semantics; stars match across folders. The renderer declares previews, rendered item icons, and the four pack icons with `tracked: true`. The preview renderer has six entries, `render_preview.py:<scene>` for `suv`, `boat`, `camper`, `bulldozer`, `scooter`, and `gear`, each with `--scene <scene>`, scene-specific reads, and the shared `after` list. SUV owns its previews and all four pack icons; gear owns its previews and rendered item icons; each other scene owns its vehicle previews. All six retain the pack manifest validation reads from `--icons`. The scooter preview reads `scooter_fixed.png` for fixed parts and tints `scooter_paint.png` with white dye for its default paint, and `scooter_lit.geo.json` with `scooter_lit.png` for its lamps and hover glow. It projects matching lit faces into base-atlas coordinates for combined texel sampling and uses the lit geometry for hover pools, preserving the preview pixels. `--only ID [ID ...]` selects entries in manifest order, deduplicates ids, and verifies ownership for exactly those entries in write or `--check` mode. It bypasses `after` dependencies and the after-generators barrier, so callers must run `pnpm generate` first. Unknown ids fail with the valid ids listed. It rejects `--ensure`, `--status`, and listing flags, and never invalidates or writes the generation stamp. The runner lists outputs with `--list-outputs [--untracked]`, inputs with `--list-inputs`, and performs no formatting step. The plan has no `format` key. Biome uses Git ignores to skip build outputs and formats hand-written JSON normally. The complete item texture atlas uses compact JSON generated from `tools/item_texture_base.json` and the gear spec. `--report-touched FILE` writes JSON Lines containing each generator id and every repo-relative path its `Outputs` instances wrote or checked. The generated `.gitignore` section equals `untracked_patterns()` in plan order; tracked renderer outputs and face-cull policy records stay committed. A vehicle generator and the toolbox icon generator parse their command line with `generator_cli.parse_args` inside `main(argv)` and do nothing at import. `gen_camper.build()`, `gen_bulldozer.build()` and `gen_scooter.build()` return the built model without writing.
- Agreement: Proposed
- Basis: [0193](../adr/0193-shared-texture-tooling.md) Decision, "`tools/generators.json` is the authoritative plan for every generator's `outputs` and `reads` outside `tools/`."
- Implementation: `tools/generator_cli.py`; `tools/generators.json`; `tools/generated_outputs.py`; `tools/run_generators.py`; `tools/texture_io.py`; `.gitignore`.
- Verification: `tests/tools/generatorCli.test.ts` checks argument parsing and preview scaling. `tests/tools/generatorImport.test.ts` checks that all six generators import silently without arguments or output objects. `tests/tools/generatedOutputs.test.ts` exercises Python manifest matching for exact paths, `*`, and `**`; checks every reported output against exactly one owner; requires every retained pattern to match a tracked file and no untracked output pattern to match tracked files; excludes the explicit hand-written pack model and texture allowlist; checks ignore patterns and CLI lists against the manifest and verifies Biome uses Git ignores; and verifies `afterGenerators` ordering in write and check modes. The complete check run follows the same output calls as a write run without mutating files.

### On-demand pack generation

- Applies to: `pnpm generate`, build, Vitest, packaging, and the dev command drivers.
- Rule: `pnpm generate` runs `python3 -I tools/run_generators.py --ensure`. SHA-256 covers the Python version string and sorted paths and contents matched by `OutputManifest.inputs()`, excluding `__pycache__`. The ignored `.cache/generated/stamp.json` stores `fingerprint` (inputs that no generator writes, hashed before the first generator starts), `generated` (inputs that a generator writes, hashed after the run) and concrete `outputs`. Matching inputs and present recorded outputs skip work; changed inputs, missing outputs, and a missing or invalid stamp regenerate. Independent generators run in parallel, one child process per generator, started from a `ThreadPoolExecutor`; when one fails the runner terminates the ones still running; `after: [id, ...]` declares real dependencies, with unknown dependencies and cycles rejected. The item catalog reads source specs independently of camping gear. The renderer declares dependencies on the asset producers and runs after other generators. `--ensure` skips entries marked `afterGenerators: true`. Outputs from those entries are excluded from build-output freshness checks and the stamp; their outputs under `packs/` are checked separately as retained outputs. This selection depends on `afterGenerators`, not the script file name. The SUV animation source template `tools/templates/suv.anim.json` and item atlas base `tools/item_texture_base.json` let both regenerate without reading their previous outputs. A failure names the generator id, preserves its exit code, and leaves no stamp. Successful generation atomically writes the stamp. An input edited while the generators run no longer matches `fingerprint`, so the next ensure regenerates. Build and Vitest ensure assets before bundling or test collection. Dev commands build stale or missing assets and bundles; packaging reports missing assets, including committed rendered pack textures and icons, with "run `pnpm build` first". Missing renderer outputs require restoration or `pnpm model`; ensure still skips rendering. `--status` returns read-only JSON freshness and missing-output information. `pnpm model` still forces everything, including previews and icons; `pnpm model:check` ensures packs then checks every generator's output and output ownership with `run_generators.py --check`.
- Agreement: Proposed
- Basis: [0193](../adr/0193-shared-texture-tooling.md) Decision, on-demand generation, dependency ordering, source templates, stamp and command integration.
- Implementation: `tools/run_generators.py`; `tools/generators.json`; `tools/templates/`; `tools/item_texture_base.json`; `scripts/build.mjs`; `scripts/generated-files.mjs`; `scripts/server-up.mjs`; `scripts/game-test.mjs`; `scripts/package.mjs`; `tests/support/generatedSetup.ts`; `vitest.config.ts`; `package.json`; `.gitignore`.
- Verification: `tests/tools/ensureGenerated.test.ts` runs a temporary copy of the tools against a temporary output root, checking the cache, immediate freshness after a cold run, input edits and path changes, regeneration after an edit during a run, missing outputs, bytecode exclusion, invalid stamps including those without `generated`, failure exit codes, termination of other generators on failure, concurrent execution, and dependency ordering. `tests/scripts/generatedFiles.test.ts` checks conditional builds and packaging rejection. Deleting all `--list-outputs --untracked` matches and running tests and build must recreate build outputs without dirtying Git status.

### Resort alpha cut-outs and photo-angle review renders

- Applies to: Resort Gear geometries listed in `tools/resort_gear.json` and named review views in `tools/render_preview.py`.
- Rule: A piece with `cutout: true` skips texels with alpha below `CUTOUT_ALPHA` (128) after each UV lookup, for both textured patches and single-color faces. Skipped texels produce neither opaque nor see-through faces. Alpha 128 through 254 keeps the existing translucent rendering, including water; alpha 255 remains opaque. Pieces without cut-outs keep the existing alpha behavior. `render_gear` derives its opt-in geometry filenames from the Resort Gear list, so existing previews remain unchanged. `--view NAME --out DIR` renders one transparent 800 by 800 px review image as `DIR/NAME.png`, without ground layers or bloom. `PHOTO_VIEWS` contains, in order, `topFront`, `side`, `leftFront`, `lidOpen`, `sinkFront`, `sinkBowl`, `sinkTap`, `sinkBowlTop`, `sinkDrain`, `sinkLeg`, `sinkNet`, and `sinkWood`. The first four select the `toilet` piece; the rest select `washstand`, looked up by name in `tools/resort_gear.json`. Each preset copies the reference viewer's world-space position, target, and vertical field of view (30 degrees), with square aspect. Positions apply after the renderer's x mirror, in the game's frame; generators must account for that mirror when copying reference geometry. Perspective scale uses `sin_cos` for the half-angle tangent. Polygons are clipped in world space to depth at least 0.2 before projection, so close-up views handle surfaces behind the eye. `lidOpen` defaults to a 91-degree opening. `--lid DEGREES` overrides that default, accepts only 0 through 91 inclusive, and requires a named view. Posing deep-copies the geometry and adds negative game x rotation to the `lid` bone at its pivot, raising the front (-z) edge. A requested lid pose without a `lid` bone fails. Missing pieces fail with a message naming the piece and `tools/resort_gear.json`; Toilet and Washstand are registered. Toilet review and item previews apply the rest animation to hide foam before posing the lid. Named views require `--out`, omit positional `output_dir`, and reject `--check`, `--icons`, and `--beach-chair-form`. They are review aids outside `pnpm model` and `pnpm model:check`. `--timing` applies only to the full render and `--check`, rejects `--gear`, a named `--view`, and `--beach-chair-form`, and prints one stderr line after the outputs are written, `PHASE_TIMING raster_jobs=<s> rasterize_all=<s> total=<s> cpu_count=<n> jobs=<n>` with seconds to two decimals (built by the pure `format_timing`); stdout and the files do not change. Other modes require positional `output_dir` and reject `--out`; the three-number `--view X Y Z` form remains available with `--beach-chair-form`.
- Agreement: Proposed
- Basis: [0240](../adr/0240-resort-furniture-family.md), Resort Gear metadata and previews; issue #1565, Resort Toilet and Washstand tooling decisions; the owner's uncommitted reference viewer supplies the camera presets and lid opening.
- Implementation: `tools/render_preview.py` (`CUTOUT_GEOMETRY_FILES`, `collect_faces`, `PHOTO_VIEWS`, `Camera.looking_at`, `PhotoScreenFit`, `open_lid`, `render_photo_view`, `main`).
- Verification: `tests/tools/renderPreview.test.ts` checks threshold behavior through rasterization, per-patch alpha lookup, target centering, vertical field of view, clipping, pickling, lid direction and immutable posing, default and overridden lid angles, missing lid bones, and CLI errors. `pnpm model:check` checks existing generated outputs. Washstand photo-angle renders are available from its model generator; owner approval is pending. Toilet geometry awaits its model issue.

### Camping gear validation and review views

- Applies to: the 20 items in `tools/camping_gear.json` and their previews, including the painted `alarm_clock`, `instant_camera`, and `binoculars`.
- Rule: The generator limits each decomposed item to 256 cubes and each pair block to 512 visible cubes, counting two copies of the largest standing item. The shipped `alarm_clock`, `instant_camera`, and `binoculars` use 237, 249, and 248 cubes, respectively, and atlas cells 11, 12, and 13. Diagnostics name the item and actual and allowed counts. Every face must fit inside one swatch or its item's assigned tile, excluding the 4-texel cell gutter. Three-axis cubes are forbidden; compound cubes must match a registered assembly. Non-glass sampled alpha must be 0 or 255. Glass must sample alpha 64 through 192 and may also sample 0 or 255. Tiled gear previews map each texel; non-glass tiled items skip alpha below `CUTOUT_ALPHA` (128), while glass retains translucent patches. Swatch-only previews retain their existing pixels and shading. `--gear ID --view NAME [NAME ...] --out DIR` writes transparent 512 by 512 px images as `DIR/ID-NAME.png`, each fitted independently without ground or bloom. Views are `front`, `back`, `left`, `right`, `top`, and `threeQuarter`, in that order; omitting `--view` renders all six. The top view places model front (-z) at the bottom. Gear review mode requires `--out`, omits positional `output_dir`, rejects `--check`, `--icons`, `--beach-chair-form`, and `--lid`, and stays outside `pnpm model` and `pnpm model:check`.
- Agreement: Proposed
- Basis: [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md), cube budget, rotation, atlas and alpha rules; issue #1595 review view contract.
- Implementation: `tools/gear_validate.py`; `tools/gen_camping_gear.py` (`validate`); `tools/render_preview.py` (`gear_tiled`, `collect_gear`, `GEAR_VIEWS`, `render_gear`, `main`).
- Verification: `tests/packs/gearItems.test.ts` checks cube budgets, registered assemblies, bounds, atlas color and alpha, and the shipped models at both pair ends for the selected gear. Its item-specific checks include the clock's floor contacts, the camera's painted tile coverage and lens opacity, and the binoculars' lens colors; `tests/tools/gearValidate.test.ts`; `tests/tools/renderPreview.test.ts` detects tiles for the percolator, enamel kettle, toaster, transistor radio, sugar pot, mug pair, saucepan, potted plant, cactus pot, and macrame planter; `tests/packs/campingGear.test.ts` checks pair bounds and a 4,500,000-byte file ceiling based on ADR 0247's 4.24 MiB estimate for 8,192 stored cubes; `pnpm model:check` checks existing preview pixels. See [Camping gear](camping-gear.md#open-issues) for the tiled Macrame Hanging Planter geometry, assembly, budget, and decor material, verified by `tests/packs/macrameplanter.test.ts`.

### SUV preview set

- Applies to: the four SUV images `suv-front-left.png`, `suv-flying-headlights.png`, `suv-side.png` and `suv-submarine-rear.png` in `docs/images`, and the SUV row of the `README.md` table.
- Rule: `tools/render_preview.py <resource pack> <output dir>` renders the four poses listed in `POSES`: on the ground and flying with the headlights on, both from the front-left (`VIEW_DIRECTION`), on the ground from the side (`SIDE_BRIGHTNESS`), and under water from the rear. Each view direction has its own camera, centered on its own, and `fit_views` gives all four one scale, so the vehicle has the same size in each. The headlight beam is left out of the frame. The images are `WIDTH` by `HEIGHT` pixels with a `MARGIN` around each view's faces, supersampled by `SUPERSAMPLE`. The main pictures are lifted by `MAIN_BRIGHTNESS`. The README shows the four side by side in one row of its table, headed "SUV on the ground", "Flying with headlights on", "From the side" and "Submarine from the rear". `load_suv_model` uses `load_pass_model` for fixed, baked khaki, glass and lit geometry. The comparison command also renders white through the tinted atlas. Each pass has its own UV space. The rasterizer blends glass over the opaque plates or the icon background. The poses read `ANIMATIONS`.
- Agreement: Accepted
- Basis: [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "`tools/render_preview.py <resource pack> <output dir>` writes three images into `docs/images`: `suv-front-left.png` (on the ground, as before), `suv-flying-headlights.png` (flying with the headlights on at dusk), and `suv-side.png` (on the ground, seen from the side). The README shows them side by side"; [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "Each view direction has its own camera, centered on its own, and all views share one scale, so the vehicle has the same size in each and the flying one sits 1.5 blocks higher, the takeoff height of 0021"; [0045](../adr/0045-submarine-preview.md) Decision, "`tools/render_preview.py` writes a fourth image, `docs/images/suv-submarine-rear.png`, seen from the rear at the same scale as the other three. The README shows it as a fourth column, \"From the rear\""
- Implementation: `tools/render_preview.py` (`POSES`, `SUV_ICON_POSE`, `render_suv`, `fit_views`, `VIEW_DIRECTION`, `WIDTH`, `HEIGHT`, `MARGIN`, `SUPERSAMPLE`, `MAIN_BRIGHTNESS`, `SIDE_BRIGHTNESS`); `docs/images/suv-front-left.png`; `docs/images/suv-flying-headlights.png`; `docs/images/suv-side.png`; `docs/images/suv-submarine-rear.png`; `README.md`
- Verification: the selected scene checks on pull requests and full `pnpm model:check` on main compare all four images with the model. Not verified: no unit test renders a whole SUV pose or checks the shared scale; nothing checks the README table.

### SUV headlights pose

- Applies to: `suv-flying-headlights.png`.
- Rule: Lamps are on and the scene is at dusk. The vehicle is dimmed and tinted by `NIGHT_TINT`. The lit parts are the texels of `suv_lit.png` whose alpha is 0 on the bones listed in `SUV_LIT_BONES` (`headlights` and `tail_lights`); they retain their full RGB and bloom. A widening pool of light, `BEAM_LAYERS` quads long `BEAM_LENGTH` model pixels, lies on the ground ahead of the front (the -z side); it stops far short of the real reach of the headlights.
- Agreement: Accepted
- Basis: [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "the rest of the vehicle is dimmed and tinted blue for dusk, and a widening pool of warm light lies on the ground ahead"; [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "The pool stops about 2 blocks out instead of the real 27 (0024), so the vehicle keeps its size"
- Implementation: `tools/render_preview.py` (`suv_pose`, `ground_layers`, `NIGHT_TINT`, `SUV_LIT_BONES`, `BEAM_LAYERS`, `BEAM_LENGTH`, `BEAM_SPREAD`)
- Verification: `tests/tools/renderPreview.test.ts` "lights only the lit texture's alpha-0 texels in their own brightened color", "skips transparent texels only on cutout bones", "shades every texel normally when the lamps are off". Not verified: the light pool and dusk tint have no test; they are illustrations, not the game's lighting.

### SUV flying pose

- Applies to: `suv-flying-headlights.png`, and the flying pose used for the pack icons (`SUV_ICON_POSE`: lamps lit without the dusk tint).
- Rule: The SUV uses `FlightPose` and `build_flight_pose`, shared with the scooter. `build_flight_pose` reads the selected kind's wheel folds and takes its lift as an explicit argument. The SUV is lifted by `FlightPose.lift`, set to `SUV_FLIGHT_LIFT` (24.0 model pixels), which is the climb of `SUV_SPEC.takeoffTicks` ticks at `SUV_SPEC.takeoffClimb` per tick. The wheels take the rotation and position of each `wheel_*` bone in `animation.yasu_ride.suv.wheels_folded`, read from `suv.anim.json`. The `glow_*` discs are drawn, a small blue pool lies on the ground under each disc (`GLOW_POOL_*`), the shadow is fainter (`FLIGHT_SHADOW_ALPHA`), and the flight arms and the rear glass are drawn. The sealed windows, the props and the submarine arms are not.
- Agreement: Accepted
- Basis: [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "the `glow_*` discs are drawn, small blue pools lie on the ground under each disc, and the shadow is fainter"; [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "the flying one sits 1.5 blocks higher, the takeoff height of 0021"
- Implementation: `tools/render_preview.py` (`FlightPose`, `build_flight_pose`, the `flight` parameter of `suv_pose`, `collect_faces`, and `ground_layers`, `SUV_FLIGHT_LIFT`, `GLOW_POOL_LAYERS`, `GLOW_POOL_ALPHA`, `FLIGHT_SHADOW_ALPHA`); `packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json` (`animation.yasu_ride.suv.wheels_folded`); `src/domain/vehicle/kinds/suv/spec.ts` (`SUV_SPEC.takeoffTicks`, `SUV_SPEC.takeoffClimb`)
- Verification: `tests/tools/renderPreview.test.ts` checks animation selection, immutable fold data, fold rotation and position, lift and mirroring in both collectors, unchanged faces with `flight=None`, inherited folds, and flight ground lighting. `pnpm model:check` checks every existing preview and icon for unchanged pixels. The lift is documented as derived from the takeoff spec; no test parses TypeScript to compare it.

### Bloom

- Applies to: the emissive faces of the SUV poses (group `lamp` and group `disc`).
- Rule: Emissive faces get a bloom: a box blur of `BLOOM_PASSES` passes of radius `BLOOM_RADIUS` output pixels, added to the image, with the strength of each group in `BLOOM`. The `lamp` bloom is added only where the lamps are visible. The `disc` bloom is drawn through the vehicle (`through_body`) and added only where the vehicle does not cover the pixel, because the discs under the folded tires cannot be seen from above.
- Agreement: Accepted
- Basis: [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "Emissive faces get a bloom: a box blur, 3 passes of radius 6 output pixels, added to the image."; [0027](../adr/0027-readme-previews-in-three-poses.md) Decision, "The discs sit under the folded tires and cannot be seen from above, so their bloom is drawn through the vehicle but only added where the vehicle does not cover the pixel"
- Implementation: `tools/render_preview.py` (`BLOOM`, `BLOOM_RADIUS`, `BLOOM_PASSES`, `add_bloom`, `rasterize`)
- Verification: the selected scene checks on pull requests and full `pnpm model:check` on main. Not verified: no unit test covers `add_bloom`.

### SUV submarine pose

- Applies to: `suv-submarine-rear.png`, seen from the rear.
- Rule: The rear wheels and props take the rotation and position of the bones in `animation.yasu_ride.suv.submerged`, turned the right-handed way (x and y only), and moved along the model's axes; the props' spin is a Molang expression, so they are drawn at rest. The pose shows `windows_sealed`, the props, the submarine arms (`sub_arm_*`) and `rear_glass`, and hides the `glow_*` discs and the flight arms. Every surface takes the blue-green tint `WATER_TINT`, over a translucent blue-green seabed (`SEABED_*`) that fades out from the footprint of the vehicle.
- Agreement: Accepted
- Basis: [0045](../adr/0045-submarine-preview.md) Decision, "The pose shows `windows_sealed`, the props, the submarine arms and the rear glass, as the render controller and the form controller do in game, and hides the glow discs and the flight arms"; [0045](../adr/0045-submarine-preview.md) Decision, "The props' spin is a Molang expression and is drawn at rest"; [0045](../adr/0045-submarine-preview.md) Decision, "Every surface takes a blue-green tint, `WATER_TINT` (0.55, 0.78, 0.92), over a translucent blue-green seabed that fades out from the vehicle's footprint"
- Implementation: `tools/render_preview.py` (`suv_pose`, `submerged_parts`, `ground_layers`, `WATER_TINT`, `SEABED_COLOR`, `SEABED_LAYERS`, `SEABED_ALPHA`, `SEABED_MARGIN`); `packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json` (`animation.yasu_ride.suv.submerged`)
- Verification: `tests/packs/resourcePack.test.ts` "turns each rear hub to face the rear, with the prop behind its wheel", "holds each turned wheel with an arm from the body to the hub, in front of the prop (ADR 0043)" (they pin the turn direction on the pack data, which the renderer copies). Not verified: no test checks the rendered pose; the direction the renderer turns the parts is not compared with those tests.

### Sports boat previews

- Applies to: `sportsboat-afloat.png`, `sportsboat-headlights.png`, `sportsboat-side.png`, `sportsboat-rear.png` in `docs/images`, and the sports boat row of the `README.md` table.
- Rule: The renderer maps each layer's texture onto its geometry and collects the opaque and translucent patches in layer order. `BOAT_LAYERS` holds the fixed and lit geometry and texture pairs, which use `sportsboat_fixed.png` and `sportsboat_lit.png`. The paint pass resolves its texture and material from the client entity and render controller for the requested variant, applying the dye when the material is `entity_alphatest_change_color`. The four published previews use the khaki slot, which binds the baked black `sportsboat.png` atlas. `afloat` and `headlights` (lamps on, dusk) are seen from the SUV's front-left view, `side` from the right side (`BOAT_SIDE_VIEW`, with `SIDE_BRIGHTNESS`), and `rear` from the rear-right corner (`BOAT_REAR_VIEW`), matching the camper's side and rear views. Poses seen from the same direction share one camera and frame; each view is centered on its own, and all four share one scale that is separate from the SUV's and is the largest that keeps every view inside `MARGIN`. The image size and margin are the SUV's. The README shows the four in one row of its table, headed "Sports boat on the water", "Headlights on", "From the side" and "From the rear".
- Agreement: Accepted
- Basis: [0056](../adr/0056-sports-boat-previews.md) Decision, "`tools/render_preview.py` also writes four boat images into `docs/images`, all in the default black paint: `sportsboat-afloat.png` and `sportsboat-headlights.png` (headlights on at dusk) from the SUV's front-left view, `sportsboat-side.png` from the right side, and `sportsboat-rear.png` from the rear-right corner."; [0056](../adr/0056-sports-boat-previews.md) Decision, "The side and rear views match the camper's: the side view looks along `(1, 0.15, 0)` with the side brightness, and the rear view along `(1, 0.65, 1)`"; [0056](../adr/0056-sports-boat-previews.md) Decision, "Poses seen from the same direction share one camera and frame. Each view is centered on its own, and all four share one scale, separate from the SUV's" [0264](../adr/0264-sports-boat-plate-model.md) Decision.
- Implementation: `tools/render_preview.py` (`BOAT_LAYERS`, `boat_paint_binding`, `BOAT_POSES`, `BOAT_SIDE_VIEW`, `BOAT_REAR_VIEW`, `BOAT_CELLS_PER_UNIT`, `render_boat`, `collect_boat`, `fit_views`); `tools/generators.json` (`render_preview.py:boat` reads); `docs/images/sportsboat-afloat.png`; `docs/images/sportsboat-headlights.png`; `docs/images/sportsboat-side.png`; `docs/images/sportsboat-rear.png`; `README.md`
- Verification: `tests/tools/previewManifest.test.ts` "partitions the original preview outputs and preserves all reads" checks the boat scene reads. `tests/tools/boatPaintBinding.test.ts` checks variant order, both atlas layouts, and the shipped default binding. `tests/tools/vehicleCompare.test.ts` checks the comparison images and source cube counts by group. In `tests/tools/renderPreview.test.ts`, "draws partial alpha and cuts alpha zero using each layer's own texture" checks textured patches in layer order, the alpha boundaries, and the blended pixel. The tests "aligns opaque texels on both sides of a boat plate" and "cuts zero-alpha boat texels before making lamp patches" cover south U and lamp cutout. The test "uses glowing headlight patches to place the water beam" builds the lit and unlit boat scenes and checks beam placement. The selected scene checks on pull requests and full `pnpm model:check` on main compare the four images. Not verified: the shared frame and scale, the README table, or how the pictures compare with the game. The sports boat row SB25 in `docs/manual-test.md` checks the canopy outline against the previews from the rear, side and above and is unverified on both platforms.

### Sports boat water, glass and rotations

- Applies to: the four sports boat images.
- Rule: A cube's x and z rotations are negated before drawing (`game_turn`), because in game they turn the other way from the renderer's `rotate()`; this applies to bone rotations and their parents' rotations as well as to cubes. The renderer reverses U on south faces so the two sides of a plate align as they do in game. It merges equal neighboring texels and caps sampling at 16 cells per model unit along each face axis. The fixed and paint passes cut texels with alpha 0 and blend patches with alpha 1 through 254 farthest first over opaque surfaces. With the lamps on, the lit pass draws opaque lamp faces without alpha cutout and replaces the fixed headlights. The water is a see-through plane at `BOAT_WATERLINE` (7.2 model pixels above the feet, equal to `SPORTSBOAT_SPEC.deckDraft * 16`), in `BOAT_WATER_LAYERS` layers that fade out `BOAT_WATER_MARGIN` pixels beyond the hull's footprint, and the hull below it shows through. With the headlights on, a beam `BOAT_BEAM_LENGTH` pixels long lies on the water ahead of the lamps, with the SUV's dusk tint, spread (`BEAM_SPREAD`) and bloom.
- Agreement: Accepted
- Basis: [0056](../adr/0056-sports-boat-previews.md) Decision, "The boat's x and z rotations are negated on cubes and bones before drawing, so the tower struts, helm display and hull plates lean the way they do in game"; [0056](../adr/0056-sports-boat-previews.md) Decision, "The renderer reverses U on south faces so the two sides of a plate align as they do in game. It merges equal neighboring texels and caps sampling at 16 cells per model unit along each face axis. The fixed and paint passes cut texels with alpha 0 and blend patches with alpha 1 through 254 farthest first over opaque surfaces. With the lamps on, the lit pass draws opaque lamp faces without alpha cutout and replaces the fixed headlights."; [0056](../adr/0056-sports-boat-previews.md) Decision, "The water is a see-through blue plane at the waterline, 7.2 model pixels (0.45 blocks) above the feet, in 10 layers that fade out 14 pixels beyond the hull's footprint."; [0056](../adr/0056-sports-boat-previews.md) Decision, "With the headlights on, a beam lies on the water ahead of the lamps, 40 pixels long, with the SUV's dusk tint, spread, and bloom"
- Implementation: `tools/render_preview.py` (`game_turn`, `bone_motions`, `collect_boat`, `collect_faces`, `textured_face`, `water_layers`, `rasterize`, `BOAT_CELLS_PER_UNIT`, `BOAT_WATERLINE`, `BOAT_WATER_LAYERS`, `BOAT_WATER_ALPHA`, `BOAT_WATER_MARGIN`, `BOAT_BEAM_LENGTH`)
- Verification: `tests/tools/renderPreview.test.ts` covers bone rotations in "turns a rotated bone's cubes about its pivot the way the game does", "carries a parent bone's rotation to its child bones", and "leaves bones outside the rotated chain where they are". It checks the model-pixel waterline in "places the waterline at the sports boat's deck draft", the alpha boundaries, layer geometry and color, and blending in "draws partial alpha and cuts alpha zero using each layer's own texture", south U in "aligns opaque texels on both sides of a boat plate", lamp cutout in "cuts zero-alpha boat texels before making lamp patches", and beam placement in "uses glowing headlight patches to place the water beam". Not verified: the water layers' fade, the boat glass's blend order, the beam's appearance, or how the pictures compare with the game. The sports boat row SB25 in `docs/manual-test.md` covers the canopy outline only and is unverified on both platforms.

### Pack icons

- Applies to: `pack_icon.png` in `packs/yasu_ride_bp`, `packs/yasu_ride_rp`, `packs/yasu_ride_test_bp` and `packs/yasu_ride_test_rp`.
- Rule: `tools/render_preview.py <resource pack> <output dir> --icons <pack dir> ...` draws one icon from the SUV model, in the flying pose with the lamps on and no dusk tint, with the same rasterizer as the previews and its own framing: a square `ICON_SIZE` pixel RGB PNG with no text, logos or badges, the vehicle spanning `ICON_FILL` of the width, on the background `ICON_BACKGROUND` with one diagonal band `ICON_BAND_COLOR` of `ICON_BAND_HEIGHT` of the image height, and a circle of `GLOW_DISC_COLOR` on screen under each folded wheel, centered under the projected pivot of its `glow_*` bone, composited behind the vehicle. The disc alpha falls linearly from `GLOW_DISC_ALPHA` at the center to zero at `GLOW_DISC_REACH` times the wheel radius, and the icon gets no bloom. The release packs get identical icons; both test packs get the same grayscale copy. `--icons` must include `yasu_ride_test_bp` and each pack directory must hold a `manifest.json`; `pnpm model` writes all four and `pnpm model:check` compares them with the committed files.
- Agreement: Accepted
- Basis: [0049](../adr/0049-pack-icons-rendered-from-model.md) Decision, "Extend `tools/render_preview.py` with `--icons <pack dir> ...`, using the same model, flying pose, camera, and supersampled rasterizer as the previews."; [0049](../adr/0049-pack-icons-rendered-from-model.md) Decision, "Render a 256 by 256 RGB icon with the headlights on and the vehicle occupying 80% of its width, without text, logos, or badges (0009)"; [0049](../adr/0049-pack-icons-rendered-from-model.md) Decision, "Use charcoal `#16181C`, an orange `#F28C28` diagonal band 18% of the image height, and cyan `#5AD7FF` discs beneath the folded wheels."; [0049](../adr/0049-pack-icons-rendered-from-model.md) Decision, "Disc alpha falls linearly from 0.9 at the center to zero at 1.6 times the wheel radius; composite them behind the vehicle."; [0049](../adr/0049-pack-icons-rendered-from-model.md) Decision, "Give the release packs identical icons and both test packs the same grayscale copy. `pnpm model` writes all four; `pnpm model:check` compares decoded pixels alongside the previews"
- Implementation: `tools/render_preview.py` (`render_icon`, `main`, `grayscale`, `ICON_SIZE`, `ICON_FILL`, `ICON_BACKGROUND`, `ICON_BAND_COLOR`, `ICON_BAND_HEIGHT`, `GLOW_DISC_COLOR`, `GLOW_DISC_ALPHA`, `GLOW_DISC_REACH`, `ICON_GRAYSCALE_PACK`); `packs/yasu_ride_bp/pack_icon.png`; `packs/yasu_ride_rp/pack_icon.png`; `packs/yasu_ride_test_bp/pack_icon.png`; `packs/yasu_ride_test_rp/pack_icon.png`
- Verification: `tests/packs/icons.test.ts` "contains a 256 by 256 RGB PNG at the pack root", "gives both release packs the same icon", "gives both dev packs the same icon", "gives the test pack a grayscale icon"; the selected scene checks on pull requests and full `pnpm model:check` on main. Not verified: the colors, the band, the disc falloff and the 80 percent width have no test; the icon in a client pack list.

### Sofa generation and preview

- Applies to: Sofa (Single) and Sofa (Double).
- Rule: `tools/gen_sofa.py` builds frame, cushions and feet from a width in cells. The amber weave keeps its physical pitch when widened, with horizontal strands on the arm tops and fronts and vertical strands on the sides. Beige cushions and silver feet use solid palette swatches. Neither sofa has a throw cushion (the `throw_cushions` count is 0). The double has one continuous seat pad with one back pad per cell. The atlas is a 1024 by 1024 RGBA PNG. Sofa previews merge adjacent equal-color texels into rectangles and share corner coordinates; item icons reuse their preview geometry to limit renderer memory without changing the output pixels. `pnpm model` emits both models and their identical texture pixels, and renders a transparent 128-pixel preview and 32-pixel item icon with per-face texture mapping. `pnpm model:check` checks their committed renderings against generated packs.
- Agreement: Proposed
- Basis: [0240](../adr/0240-resort-furniture-family.md); Dining set design.
- Implementation: `tools/gen_sofa.py`; `tools/render_preview.py` (`small_models`, `ICON_NAMES`, `render_gear`); `package.json`.
- Verification: `tests/tools/sofa.test.ts`; `tests/packs/sofas.test.ts`; `tests/tools/renderPreview.test.ts`. Owner review against the reference photos and PC/mobile checks remain pending.

### Camper companion maps and interior finishes

- Applies to: Camper atlas generation and client texture sets.
- Rule: The 702 x 1070 base pair and 8 x 58 lit pair use their own layouts. The [camper companion maps](camper.md#camper-companion-maps-and-interior-finishes) preserve each lamp and disc face's offset within its source swatch. Interior MER follows region materials and the mixed base's semantic swatch/hardware tables in ADR 0193, with G = 0 and alpha 255 everywhere, including unused space. Metals use roughness 50-80 by material and by palette, lacquer 80-90, vinyl 175-190, wood 150-160, fabric 235-245, carpet 250, tile 80, stone/dark lacquer 85, skirt paint 100, matte black 255, and instrument glass 65. The 1.16.100 `camper.texture_set.json` binds `camper.png` to `camper_mer.png`. The `mirror` bone draws in the `Texture.default` / `entity` base pass and samples MER `(255, 0, 26)` from the 16 x 32 `mirror_chrome` tile nested in `base`. Without Vibrant Visuals, interior surfaces show their diffuse colour and mirrors show their baked gradient. Lamps use legacy alpha-mask glow. No normal or height map is generated.
- Agreement: Proposed
- Basis: [0147](../adr/0147-light-the-lamps-with-a-pbr-emissive-layer.md), [0197](../adr/0197-emit-camper-hover-particles-below-the-discs.md), [0234](../adr/0234-plated-camper-mirrors-and-a-simpler-camper-exterior.md), [0190](../adr/0190-ribbed-camper-shell-atlas.md), [0193](../adr/0193-shared-texture-tooling.md).
- Implementation: `tools/camper_mer.py`; `tools/lit_textures.py`; `tools/mer.py`; `tools/gen_camper.py`; `packs/yasu_ride_rp/textures/entity/yasu_ride/camper.texture_set.json`.
- Verification: `tests/tools/mer.test.ts` exercises shifted region origins, exact material values, bounded lamp masks, hardware, gutters and opaque zero-emission interiors. `tests/packs/litTextures.test.ts` and `tests/packs/camperGlow.test.ts` check dimensions, texture-set binding, chrome MER sampled by mirror faces, and lit and glow switches. Client highlights and diffuse fallback are not verifiable offline; no device acceptance is claimed.

### Scooter wheel geometry and texture detail

- Applies to: Both wheels generated by `tools/scooter_running.py`.
- Rule: Each wheel uses 159 cubes, including 24 tread plates, 24 plates per bevelled shoulder, and two flat, alpha-cut side discs with four plates each. The front rolling radius is 4.3 px and all rear radial dimensions are scaled by 0.96. The radial dimensions below are for the front wheel. Both tyres have a 1.05 px half-width. The exposed dish is blue-grey chrome out to 2.2 px, bordered by a beige screw rim and a polished chrome bead. The suspension face has a tan dish around a plain chrome hub and a muted bead. The exposed negative-x face carries four bevelled hex nuts over dark washers on a 0.82 px bolt circle, spaced 90 degrees apart with a 45-degree phase. Six slotted screws run around the beige rim at a radius of 2.43 px. A short tapered axle boss preserves the hover disc position. The hub cone starts on the side disc on both faces of each wheel. Shaded paint covers both sides of the fork leg. The leading link and seven-turn spring stay on the steering bone, and the brake pedal stays on the body.
- Agreement: Accepted
- Basis: [0251](../adr/0251-add-the-scooter-kind.md) Decision, "Wheels."
- Implementation: `tools/scooter_running.py` (`_wheel`, `_disc_color`, `ALLOCATION`).
- Verification: `tests/tools/scooterWheelDetail.test.ts`; `tests/packs/scooterModel.test.ts`; `tests/tools/scooterStrutFront.test.ts`; `tests/tools/scooterStrutRear.test.ts`; `tests/packs/scooterClient.test.ts`. `pnpm model:check` checks generated previews. The final iPad check reported no problem, with no separate result for the wheel detail.

### Scooter flight geometry and generated animations

- Applies to: The scooter generator and Resource Pack client entity.
- Rule: `gen_scooter.py` writes the geometry, textures and `scooter.anim.json`. The wheels and hubs drop and fold. The strut rods follow the drop. The fender, fork and front suspension remain on `steer`. Both fold bones drop 3.5 px before turning +90 degrees about game z, with the drop complete at 0.4 seconds of the one-second deployment. Retraction reverses those stages. Turned cube corners require a drop strictly greater than 2.903068 px to clear the lowest fixed corner at y 2.797720 px, excluding the stand. The stand rotates -62 degrees about its hinge bar at (0, 3.735, 1.045), lifting both feet above y 1 px. `glow_front` and `glow_rear` are children of the corresponding fold bones. Each 0.5 px-thick disc is a filled 14-sided polygon made of seven overlapping plates spanning opposite edges, with a corner radius of 4.3 px. Each plate has UVs for its two disc faces and two rim ends. Its long sides run along interior chords and have no UVs. The outermost corner of each wheel stays at or inboard of the inner face of its disc. The `hover_front` and `hover_rear` locators are pinned at (2.433, 4.3, -11.8) and (2.418, 4.3, 11.8) in game coordinates, centred on the face that faces down after folding. The plates share the solid 4 by 4 texel `glow` lens region in the fixed and lit atlases. Its blue (80, 170, 255) texels participate in both the legacy lit alpha mask and the emissive MER mask, following the [camper hover display](camper-hover-display.md) approach. Steering rotates about the measured 20.9-degree inclined axis using the game Euler convention of ADR 0166. Positive steering moves the front of the wheel left. Root roll is lean minus bank; wheel roll uses distance travelled and the tyre radius. The generated animations also provide the shared engine and hover sound loops and hover particles at the two disc locators.

  The fixed pass uses `entity_alphatest` for cutout surfaces. The paint pass uses `entity_alphatest_change_color` to tint the single shaded ivory `scooter_paint` atlas with the dye index each paint group sets in `minecraft:color`. The groups store `minecraft:variant` in the shared 16-paint order. Both passes use `entity` for the lamp bones and hide them when the headlights are on. Both hide `glow_*`. Two `entity_emissive` overlays draw the glow discs with the gear retracted and the lamps with the headlights on, respectively. The form controller has ground, deploy, hover and retract states with the SUV's engine and hover sound gates and no submarine mode. The independent stand controller blends between the resting stand and `stand_up` over 0.3 seconds.

  The exhaust animations emit `exhaust_smoke` at a rate set by the ground speed band while the scooter has a rider and is in car form. The `exhaust` locator sits on `body` with the muffler and outlet, outside the wheel fold and strut ancestry. `scooter_engine.OUTLET_END` uses `OUTLET_CENTER` for x/y and `max(OUTLET_Z)` for the rear end. The generator mirrors its x coordinate into the game frame, as it does for `hover_*`, producing (2.65, 4.18, 11.15) in model pixels. The locator adds no cubes.

- Agreement: Proposed
- Basis: [0167](../adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md), [0197](../adr/0197-emit-camper-hover-particles-below-the-discs.md); scooter generator requirements (#1762).
- Implementation: `tools/scooter_dims.py`, `tools/scooter_glow.py`, `tools/scooter_anim.py`, `tools/gen_scooter.py`; `packs/yasu_ride_rp/entity/yasu_ride/scooter.ce.json`, `packs/yasu_ride_rp/animation_controllers/yasu_ride/scooter.ac.json`, `packs/yasu_ride_rp/render_controllers/yasu_ride/scooter.rc.json`.
- Verification: `tests/tools/scooterAnim.test.ts` checks steering matrices, axis invariance, clearance, stand motion, fold reversal and shared sounds. `tests/tools/scooterStandGlow.test.ts` pins the original per-bone envelopes, the feet and hinge lug UVs, and the particle locators at the centres of the outer disc faces. It checks wheel clearance, the disc outline vertices, the shared blue swatch and the four faces per plate in both passes. `tests/tools/scooterStrutFront.test.ts` and `tests/tools/scooterStrutRear.test.ts` check collar engagement and the fixed anchors. `tests/tools/scooterTextures.test.ts` checks lit masks. `tests/packs/scooterClient.test.ts` checks client references, the tinted paint atlas binding, controller gates and overlays, and transformed fold, glow, steering and stand geometry. In-game appearance remains unverified.

## Open issues

- On the plate SUV, the lower door cards meet the floor when closed. During opening they cross the inner sill. A one-degree sweep of the frozen plates also found contacts near the jamb and rear quarter in the first five degrees. No new body plate contacts remain at 70 degrees. Check the moving seams on the assembled vehicle during the owner device check.

- Scooter previews shade each face with its inward normal, because the x mirror reverses the winding and the scooter poses in `tools/render_preview.py` do not set `outward_normals`, so an upward face is drawn darker than a downward one. The body, shield, fender and head paint compensate for outward normals, so tilted plates can show facets in `docs/images/scooter-*.png`. The final iPad check reported no problem, with no result specific to face lighting.
- The rear wheel sweep intersects the inboard muffler shell partway through the fold. The same overlap is present with the legacy muffler on the plate-built running gear. The wheel clears the muffler at full fold. The final iPad check reported no problem, with no result specific to the fold sweep.
- Scooter preview poses reverse U on all four side faces (`flip_side_u` in `tools/render_preview.py`). For a plate-kit plate added through `tools/scooter_plates.py`, the preview would mirror the north face horizontally relative to the pack's sports boat plate convention (`tools/plate_export.py`). The south face would match. The body, floor, running gear, rear shells and engine expose the south face of their textured plates. The shield and fender use outward-facing south faces for their paint, and the symmetric crown shadow retains both faces. The head's chrome rims retain their north faces. The final iPad check did not report a separate result for north-face texture orientation.
- `tools/monitor.py` still validates east/west viewer normals with the old x convention. This generator validator is outside issue #2244's cull/renderer/test scope and needs a follow-up correction to use `tools/face_sides.py`. Current layouts use `south` and `down`, so they are unaffected.

Where an ADR and the implementation differ, this spec states the implementation and lists the difference here.

- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) provisionally permits registered yaw-plus-local-pitch gear assemblies (no three-axis cubes), with `COMPOUND_TILTS = False` selecting yaw-only steps of at most 0.5 px; `tools/gear_kit.py` implements the rotation rule and `COMPOUND_TILTS`; `tools/gen_camping_gear.py` accepts compound cubes that match an assembly registered through `gear_registry.assemblies()`; each model supplies its final assembly members through `GearModel.assemblies`, including the Macrame Hanging Planter's `macrame_planter_net`.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) provisionally assigns a shared 512 x 512 atlas with 128 x 128 item cells, 4-texel outer and 2-texel region gutters, 8 texels per model pixel (16 for lettering), and binary non-glass alpha with nearest-opaque RGB; the layout is implemented by `tools/gear_atlas.py` (512 x 512, static `GEAR_TILES`, gutters, and alpha checks), with deterministic painting in `tools/gear_paint.py` and verification in `tests/packs/gearAtlas.test.ts`; only the client checks remain.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) provisionally selects decor opaque/alpha-test/blend by sampled alpha and glass, uniform pair alpha test at the first standing cutout, and opaque glass twins in pairs; the Macrame Hanging Planter decor uses `alpha_test` for sampled alpha-0 leaf cut-out texels; standalone decor selects its material from sampled alpha and glass, and pair blocks use one shared `alpha_test` material for standing-item cutouts.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) provisionally sets `MAX_CUBES_PER_ITEM = 256` after decomposition and `MAX_CUBES_PER_PAIR_BLOCK = 512` visible cubes; the generator now enforces both limits through `tools/gear_validate.py`. Client performance at these limits remains unverified.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves one-axis block rendering, two-axis composition at standalone and pair ends, the three-axis diagnostic and stepped fallback unverified; follow the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure) for the rotation checks before acceptance.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves 512 x 512 terrain resolution alongside vanilla textures, lettering and gutter bleeding at 8/16/32/48 blocks unverified; follow the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure) for the atlas checks.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves partial face cutouts, RGB fringes and single-sided alpha-test loading/culling unverified; follow the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure) for the alpha checks.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves standalone glass sorting and pair opaque twins unverified; follow the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure) for the glass checks.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves opaque/alpha-test mixing unverified and requires reproducing the recorded opaque/blend rejection on BDS; follow the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure) for the material checks.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves the 10-percent frame-rate threshold and highest passing cube counts on PC and phone unmeasured; follow the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure) for the budget checks.
- ADR [0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md) leaves 8192 stored cubes with 512 visible unmeasured for load time, memory and frame rate; compare `pair_hidden` with `budget_512` in the [inline proof procedure in ADR 0247](../adr/0247-precise-camping-gear-rotations-textures-and-cube-budget.md#inline-proof-procedure).
- ADR 0167 and ADR 0193 are Proposed with the acceptance condition "owner decision pending (see #1193)". The rules for compound rotations, tilting, the shared texture modules, texture comparison cannot be Accepted until the owner decides: `docs/adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md`, `docs/adr/0193-shared-texture-tooling.md`.

- ADR 0167 says the table shape is `{name: {"owner": generator_name, "cubes": count_or_description}}`; the implementation compares `cubes` as a number (`assert_axes` in `tools/cube_tilt.py`), so a description would fail; the ADR needs an edit or a superseding ADR.
- ADR 0167 names the sports boat, SUV, camper and bulldozer generators; the implementation also registers assemblies in the Noga chair generator (`tools/gen_noga_chair.py`) and checks other generators with an empty mapping (`tools/gen_camping_gear.py`, `tools/gen_gas_lantern.py`); the ADR needs an edit or a superseding ADR.
- ADR 0167 says it supersedes in part 0009's "reading of the one-axis convention", but the Decision of ADR 0009 contains no one-axis convention, so no sentence of 0009 is replaced; the code message cites "ADR 0009, 0167" (`tools/cube_tilt.py`); the ADR needs an edit.
- ADR 0167 Decision says confirmation of the rotation order on a device is pending. No manual-test row or ADR records one: `docs/adr/0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md`, `docs/manual-test.md`.
- ADR 0009 says to mark the exhaust position with the locator `exhaust` and to use the bone names for wheels, doors and seats; the sports boat and the bulldozer have no `exhaust`, the camper names its entry door `door_entry`, and the bulldozer names its one door `door_l`, which is not one of `door_fl`, `door_fr`, `door_rl`, `door_rr` (`packs/yasu_ride_rp/models/entity/yasu_ride/`). The ADR was written for the SUV only; it needs an edit or a superseding ADR.
- ADR 0049 says the icon is drawn with "the same model, flying pose, camera, and supersampled rasterizer as the previews"; the implementation uses the same model, pose and rasterizer but its own framing: `render_icon` computes its scale and offsets from the vehicle's projected bounds to fill `ICON_FILL` of the width, and builds its own background and screen-space glow discs (`tools/render_preview.py`); the ADR needs an edit or a superseding ADR.
- ADR 0009 Decision gives the grille eight slots and `AGENTS.md` states it for models in general; only the SUV grille is generated from a slot count (`tools/suv_plate_front.py`), and no test or generator constant pins the camper or bulldozer grille. The SUV rule is in the SUV body and seats topic.
- ADR 0009 Consequences says any model that follows the conventions can be used by swapping only the `.geo.json` and the texture; no test swaps a model, and the animations and controllers address bones by name (`packs/yasu_ride_rp/animations/yasu_ride/`), so the claim is untested.
- ADR 0027 describes flat warm white headlights. The SUV now draws both lamp bones from the full-bright lit atlas.
- ADR 0027 and ADR 0045 name the animations `animation.mycar.suv.wheels_folded` and `animation.mycar.suv.submerged` and the file `suv.animation.json`; the implementation reads `animation.yasu_ride.suv.wheels_folded` and `animation.yasu_ride.suv.submerged` from `suv.anim.json` (`tools/render_preview.py`, `packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json`); the ADRs need an edit.
- ADR 0016 Consequences says the renderer samples one texel per face; the implementation maps fractional UVs to strips for the SUV, camper, and sports boat (`tools/render_preview.py`, `textured_face`); the ADR is superseded, so it needs an edit or none.
- ADR 0027 Consequences says rendering takes about 6 seconds and ADR 0056 says `pnpm model:check` takes about 21 seconds; the renderer now also draws the camper, bulldozer, camping gear, chair and tent previews and the item icons (`tools/render_preview.py`, `raster_jobs`); these historical timings do not describe the current per-scene CI matrix. The extra previews are covered by ADRs 0067, 0093, 0122, 0130 and 0136, and are not in this spec.
- ADR 0101 Decision says the macrame planter is the one listed exception to the rule that every block geometry starts at y 0 until #412 lands; the test has no exception list and asserts y 0 for every block geometry, including the macrame planter (`tests/packs/blockGeometry.test.ts`, `packs/yasu_ride_rp/models/blocks/yasu_ride/macrame_planter.geo.json`); the ADR needs an edit.
- ADR 0101 Decision lists eight invisible blocks; the test lists seventeen, including the tent blocks and extra camper blocks added by later ADRs (`tests/packs/blockGeometry.test.ts`, `INVISIBLE_BLOCKS`); the ADR needs an edit, or the later ADRs should say they extend the list.
- ADR 0101 asks for a manual check that no hidden-bone dot shows on a client; the manual-test rows that mention it (SB17, C72, C73) have empty result cells: `docs/manual-test.md`.
- ADR 0193 says every generated file stays byte-identical when a generator adopts the modules; no test compares all generated bytes before and after adoption, and `pnpm model:check` compares decoded PNG pixels and parsed JSON only (`tools/texture_io.py`).
- The renderer also writes the camper, bulldozer, camping gear, chair, tent and item previews, and `README.md` shows the camper and bulldozer tables; apart from the camper, bulldozer and gear rules above, these preview sets are not specified here: `tools/render_preview.py`, `README.md`.
- The owner still needs to check gloss, alpha edges, mipmaps and the absence of dark smears on the complete plate SUV. The pilot covered only the front-left quarter.
