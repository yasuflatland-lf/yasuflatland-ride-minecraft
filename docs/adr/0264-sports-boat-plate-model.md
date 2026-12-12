# 0264. Build the sports boat from painted plates

- Status: Accepted
- Decided in: #2633
- Date: 2026-12-08
- Related: [0051](0051-sports-boat.md)
- Related: [0252](0252-budget-client-entity-texture-memory.md)

## Context

The redesign joins a 7.56-block hull, a stepped deck and stern platform, a wraparound windshield, a tower and canopy, upholstered seats and a starboard helm. The hull curves and seat seams in the reference span several planes. Thin cubes with alpha-cut polygon outlines reproduce those shapes without building each curve from rows of solid blocks. Repeating the entire atlas for every dye would also duplicate the deck, glass and helm textures in client memory.

## Decision

Build the assemblies in `tools/sportsboat_model.py` and export them through `tools/sportsboat_export.py`. Use `tools/plate_export.py` for frame conversion, texture tiling and plate face UVs. Split each plate's paintable and fixed texels before packing the atlases. Retain the alpha mask around each polygon so dye changes preserve the outline and fixed detailing. Keep the bow at model -z. A central passage connects the cockpit and bow lounge. The swim platform extends aft of the walkable floor. The tower carries the canopy and speakers. Omit the rear-view mirror.

| Geometry           | Atlas                             | Contents                                                                                                                                                                                      |
| ------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sportsboat`       | `sportsboat_fixed.png`, 944 x 518 | Fixed surfaces, painted helm gauges, two unlit headlamps and windshield glass. Only the glass uses alpha blending.                                                                            |
| `sportsboat_paint` | 512 x 256 for each paint          | Alpha-tested painted surfaces. Default and black bind `sportsboat.png`; the other 14 colour files use the `sportsboat_<paint>.png` pattern. Each texture set declares uniform MER [0, 0, 16]. |
| `sportsboat_lit`   | `sportsboat_lit.png`, 4 x 4       | Two headlamps fitted to the bow flanks. The headlight property hides the unlit lamps in the fixed pass and enables the emissive pass.                                                         |

Draw the conditional equipment monitor first, followed by fixed, paint and conditional lit controllers. Show the two painted helm gauges in the fixed pass when the equipment monitor is inactive. Use the 4.8 x 2.7 px `DISPLAY` anchor to place the overlay in front of the painted face and bezel, with orientation checked from seat 0 plus 1.62 blocks. The three model passes contain 1,294, 193 and 2 cubes respectively, below the combined ceiling of 1,600. The monitor geometry has two additional cubes, one per switch state.

Use a 2.4 x 1.2 block collision box and four 2.4 x 1.4 hit boxes at z -2.55, -0.85, 0.85 and 2.55. Ram reach is 3.8 blocks forward and 1.17 to each side. Round the greatest horizontal vertex radius (3.8856 blocks) and stern reach (3.7923 blocks) upward to hundredths for a 3.89-block footprint and 3.8-block stern reach. Use the four seat positions and three dock floor rectangles in the [sports boat spec](../specs/sportsboat.md). At a 0.95-block rideable height, subtract the 0.4-block rider drop and add the roughly 12 px to the hips (0029) to put them at 20.8 px, about 1.8 px above the cushions. Center each front rider across their own bucket and set the fore-aft positions from the backrest slopes and the 1.875 px scaled torso half-depth. Mount the tower speakers aft of the front riders and raise the aft crossbar to clear the front passenger's head.

## Consequences

The preview renderer combines the same fixed, paint and lit geometries as the pack. Separate passes keep the boat's decoded textures, including the monitor, to 11,794,816 bytes. A mixed plate can contribute a cube to both fixed and paint passes, so render budgets count the exported cubes after splitting and culling.

Pack tests check geometry, seats, materials and controllers. Part 15 (#2631) measured draft, deck footing and surfacing on the dev BDS.

On 2026-12-08 the owner checked the boat on an iPad. The owner first reported a plain plate covering the helm gauges, riders sunk into the seats and a blinking fire resistance badge, and asked for riders to lean with the boat. After fixes #2650 and #2651, the owner reported no problems, including a night check of the headlamps. The owner accepted the redesign on this iPad check (#2633). PC and phone were not checked. Individual checklist items, frame rate, dye colours and manual-test rows were not reported individually and remain unverified.
