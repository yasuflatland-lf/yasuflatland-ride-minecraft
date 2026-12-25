# 0067. Camper

- Status: Accepted
- Superseded in part by: [0068](0068-park-the-camper-with-room-blocks.md): the hitboxes
- Superseded in part by: [0069](0069-camper-right-hand-drive.md): the seat layout
- Superseded in part by: [0199](0199-square-the-camper-front-and-fold-the-grille.md): the camper front geometry
- Superseded in part by: [0226](0226-lean-and-fold-the-camper-front-panels.md): the cab-over and the windshield lean
- Superseded in part by: [0271](0271-hand-out-rides-and-tools-from-a-toolbox.md): Keeping the SUV as the starter item
- Extended by: [0091](0091-alpha-blend-only-the-camper-glass.md)
- Extended by: [0093](0093-decorate-the-parked-camper.md)
- Extended by: [0113](0113-a-window-over-the-camper-counter.md): the camper's look
- Extended by: [0143](0143-place-the-camper-in-the-suvs-space.md)
- Extended by: [0145](0145-move-camper-side-lamp-and-door-handle.md)
- Date: 2026-10-19

## Context

The owner wants a cab-over camper, modelled on their photos of a 1972 motorhome, that they can drive like the SUV and later live in. The [camper spike](../spikes/camper.md) showed that a parked camper can be walked through, slept in, and used for storage, and settled its look with the owner. The SUV's forms, flight, submarine motion, landing gear, and bank now live in shared code under `src/domain/vehicle/motion/` with per-kind values, so a second transforming kind can use them (0050, 0055). The engine's collision box is a square, but the camper's body is 3 blocks wide and 7 long.

## Decision

- Interior surfaces follow the 1968 Winnebago reference: one centre floor cube carries lengthwise carpet, 97 lining cubes carry vertically registered veneer, four split backsplash cubes carry tile, and the two-cube table has an oak top and a 1 x 1 x 11 px leg. `tools/camper_surfaces.py` owns these materials; ownership ranges distinguish `floor`, `walls`, `tile` and `table`, while the six floor margins remain shell-owned. Shared floor and lining construction and wheel-well cuts live in `camper_kit.py`.

- Add the kind `camper`, entity `yasu_ride:camper`, item `yasu_ride:camper_item`. It drives on land, takes off and lands, hovers, banks, and dives through the shared transforming drivetrain, with its own `CAMPER_SPEC` (never `SUV_SPEC`)
- Ground motion: top speed 0.9 blocks/tick (the SUV's speed, as the owner asked), acceleration 0.012 blocks/tick per tick (about 3.75 s to full speed), reverse 0.15 blocks/tick, turn rate 4 degrees/tick. Flight and submarine values repeat the SUV's numbers, except the body height of 4.0 blocks, a float draft of 3.6 blocks, and a gear probe offset of 1.2 blocks
- Body: 3 wide, 7 long, 4 high. Use a 3-wide, 4-high collision box and three `minecraft:custom_hit_test` boxes along the body. The drive stops the body, and cancels any step jump, when a solid cell lies in any cell its front (3.7 blocks from the center) or rear (3.9 blocks) end passes through during this tick's move, at the end toward travel. It looks ahead by the velocity the engine applies this tick, not the post-friction speed, and samples each lane at most 1 block apart along the travel, from just beyond the current end to the end after the move, so a one-block-thick wall cannot fall between two samples at top speed (about 1.3 blocks per tick on default ground). It checks lanes evenly spaced across the body's width no more than 1 block apart (4 for the camper), so no cell across the width is skipped. In car form it checks from two blocks above the feet, because lower cells are steps for the step probe (0004); in hover and submarine, which have no step probe, it checks from the feet up. On a tick whose applied horizontal move is not finite or exceeds `CAMPER_SPEC.bodyGuardMaxTravel` (14 blocks, above the 13.5 the drive itself can produce), the guard reads no block and leaves the step unchanged (owner decision, 2026-12-25).
- Four seats: seat 0 the driver at the front left (left-hand drive), seat 1 the front passenger, seats 2 and 3 a facing dinette on the left behind the driver, seat 2 facing the rear
- Ram reach 3.7 blocks ahead and 1.5 to each side; headlights with the SUV's reach (0006, 0020)
- One camper per player (0066). Placement on a block's top face needs 9 x 9 x 4 clear cells, because the clearance is axis-aligned, the camper can face any way, and its 7.6-block body with the bumper and ladder reaches 3.82 blocks from the center at a corner when it faces 45 degrees
- Crafted shapeless from an SUV item, a bed, a chest, and an oak door. The original SUV starter rule was replaced by the Ride Toolbox (0271).
- The camper has fixed khaki paint through `CAMPER_PROFILE.paintPolicy = fixed("khaki")` (0031, 0076). Dye hits on the camper or its stand-in do nothing, consume no dye, and produce no sound or message. On load, saved nonzero variants return to variant 0. The generator writes one khaki colour atlas, `camper.png`; the base render pass uses `Texture.default` independently of the variant. No per-paint textures, paint events, or paint groups remain. Keep `minecraft:variant` for saved entities; `yasu_ride:normalize_paint` adds the `yasu_ride:normalized_paint` group to reset it to 0.
- The model is generated by `tools/gen_camper.py` from the spike's approved shape, with bones `root`, `body`, `headlights`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `seat_0`-`seat_3`, `door_entry`, and `steering` (0009)
- Camper README previews show the front-left, side and rear on the ground, and the front-left view in flight with the headlights on at dusk. The flying picture has its own frame, so its lift and glow pools do not shrink the ground views
- Camper README previews split textured faces at texel boundaries and merge equal colors. Limit each face axis to `max(1, ceil(edge length * 16))` cells, replacing excessive texel breaks with uniform breaks and sampling each cell center. The fitted camera reaches about 5.55 final pixels per model unit, so 16 cells per unit retains over two samples per output pixel. This preview-only limit prevents the cab PAD's 184 by 48 texels on one-model-pixel dash strips and kitchen counter, range and burner faces mapping whole laminate and stainless regions, up to 192 by 192 texels, onto sub-unit strips from expanding into millions of polygons and timing out CI; generated geometry and UVs stay unchanged
- The generator loads pure `tools/camper_<area>.py` builders with `tool_loader.load_tool`; `tools/camper_kit.py` shares dimensions, cube helpers, and ordered atlas allocations. The orchestrator preserves bone order and writes final ownership ranges to `tests/packs/fixtures/camper-areas.json` without adding cube fields
- The five main side windows have two tied-back light fabric panels (40 cubes each, a 4-column fan) and a rail each. The fabric atlas carries the weave and fold shading, and the curtain geometry constants live in `tools/camper_regions.py`
- Keep the stripe's large W from the photos, at the owner's request, as an exception to the rule against makers' marks in 0009. No maker or model name appears anywhere

## Consequences

- The W is the motorhome maker's mark. Revisit it before the add-on is distributed outside the owner's home server
- The square collision box covers only the middle 3 blocks of the body; the end check in the drive keeps the front and rear out of walls, but a low step can overlap the bumper until the box climbs it
- The end check adds 8 block queries per tick for a moving camper in car form (2 layers x 4 lanes) while the end stays within its next block, and at most 16 when the move spans two blocks; in hover or submarine 16 and 32 (4 layers x 4 lanes). It stops at the first solid hit, nearest samples first. These come on top of the SUV-sized step and gear probes, and there are none while it stands still. A per-tick cache by cell was left out because `solidAt` casts its ray from the exact point inside the cell
- The model has about 3,400 cubes. Revisit it if the camper stutters on slower devices
- Parking, walking inside, the door, the bed, the chest, recording placed blocks, and the ladder come in later ADRs
