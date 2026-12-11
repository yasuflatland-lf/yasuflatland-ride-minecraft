# 0215. Fit the SUV interior to the Rubicon cabin

- Status: Proposed
- Acceptance condition: owner confirms head clearance, first-person horizon, rider poses and legroom on PC and touch clients (#1279)
- Date: 2026-11-04
- Supersedes in part: [0196](0196-raise-the-suv-seats-for-first-person-visibility.md): seat height
- Supersedes in part: [0117](0117-move-the-suv-front-seats-back.md): seat positions
- Supersedes in part: [0170](0170-measure-suv-side-view-proportions.md): seat positions
- Supersedes in part: [0194](0194-enlarge-the-suv-for-seated-head-clearance.md): seat positions
- Supersedes in part: [0192](0192-suv-detailed-body.md): the dashboard, gauge and steering hub regions and painting rules (the interior now comes from the snapshot's `root/body/interior` regions)
- Related: [0214](0214-replace-the-suv-with-the-rubicon-shape.md): the new cabin geometry
- Related: [0029](0029-raise-the-seats.md): the seated rider's 0.4-block drop
- Related: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): SUV-specific seat profile
- Related: [0015](0015-dev-server-docker-nethernet.md): Resource Pack cache version

## Context

Issue #1279 fitted the interior left over from 0214 to its Rubicon cabin: seats, dashboard, gauges, steering and pedals authored for the previous SUV. The second Rubicon model (series part 13, #2667) brings its own cabin: the frozen snapshot's `root/body/interior` group of 199 cubes, with `seat_0` to `seat_3` pivots at spike x 7.3 / -7.3, z -2.4, y 20.6 (front) and x 9.8 / -9.8, z 17.8, y 22 (rear). Spike units are final model pixels (16 px per block, +x is the car's right, front is -z), so the retained interior and its authored coordinates (a uniform 1.45 export scale, construction pixels) are gone.

The roof underside is 37.854 px. The head test of `tests/packs/model.test.ts` grows the standard player's head by 0.5 px and requires every body, glass and door cube to stay out of it, with every rideable y pinned to 0.74 blocks. At 0.74 blocks with the snapshot's own cushion heights the grown head meets 12 interior cubes per front seat and 4 per rear seat (backrests, headrests, rear quarter trims, side roof rails); after the lowering below only the two front head boxes still meet cubes.

## Decision

Replace the retained interior, the old seat construction and its authored coordinates with the snapshot's interior group. It goes through the same reduction, region atlas and bone steps as the exterior and lands in `body`. The dashboard, gauges, steering wheel, pedals and console are the snapshot's; `tools/suv_cabin.py`, `suv_dash.py`, `suv_gauges.py`, `suv_paint_dash.py`, `suv_paint_gauges.py` and `suv_interior_dims.py` are removed. Rider lengths below are exported entity pixels at standard Bedrock client scale 0.9375: head top above origin (24 + 8 + 0.5) * 0.9375 = 30.46875, head half (4 + 0.5) * 0.9375 = 4.21875, and eye height 1.62 * 16 = 25.92. Bedrock lowers the rider origin 0.4 * 16 = 6.4 px below the seat (0029).

- Place the four riders at the snapshot's seat pivots. `SUV_SEATS` holds them in blocks: (-0.45625, 0.15), (+0.45625, 0.15), (-0.6125, -1.1125), (+0.6125, -1.1125) in driver, front passenger, behind driver, behind passenger order; rideable, profile and cow probe agree. The model's x is the entity x and the model's z is the negated entity z.
- Keep the seat height and lower the cushions. Every rideable y stays 0.74 blocks, the value the previous interior used, so the rider height, the first-person eye height and the probes do not change. It is retained, not derived from the roof: the head top is then 35.90875 entity px, 1.945 px under the 37.854 px roof underside, which is 1.445 px more than the 0.5 px margin (the roof rule alone would allow up to 0.83 blocks). The roof is not raised (it stays at the 0.30-block allowance of 0170) and the head test is not relaxed. The roof is not what forces the cushion drop; the grown head tests against the snapshot's interior cubes are. `tools/suv_seat_fit.py` lowers the snapshot's seat cubes, including the small metal fittings beside the front seat bases, by 4.34 px in front and 5.74 px in the rear so every cushion top, and every `seat_i` bone pivot y, is 16.26 px, 1.26 px above the floor top at 15.0 px and 4.42 px above the rider's seat position (the old interior kept 3.41 px).
- Refit backrests and headrests by clipping. After lowering, the rear head boxes meet no interior cube. Only the two front head boxes do (cubes 4435 to 4440 and 4458 to 4463, the front headrest and backrest trims), and each is cut to the part outside the box, on the face that removes the least volume. The thin headrest side panels (4440 and 4463) lose 1.59 px of their 2.65 px height (60%); the other front trims lose 0.05 to 0.09 px. No rear headrest, quarter trim or roof rail is cut; they only move with the rear bench. The head test then passes on the generated model unchanged.
- Clear the sealed windshield plate and keep the lowered bench inside the body. Interior cubes that cross the sealed windshield plate are trimmed against it: the dash edge cube 4369 loses 1.19 px of its 2.65 px depth (45%), 4368 loses 0.1 px and 4370 and 4371 lose 0.526 px each. The rear bench pedestal (4476) stops at the skid plate top (10.45 px) instead of hanging below the underbody, which shortens it by 1.19 px. Separate fits trim the cargo floor edges (4519, 2.6 px of width) and the rear wheel house walls (2910, 2911, 3558 and 3559).
- Preserve the existing half-pixel grown-head checks against the roof slab, sealed glass and every leaning windshield frame part without weakening them.
- Require at least 5 entity pixels between the eye ((0.74 - 0.4 + 1.62) * 16 = 31.36 px) and the roof underside, the eye strictly between the turned windshield glass's lower and upper edges, and above the hood and every dashboard cube ahead of the riders (the interior cubes ahead of the footwell whose bottom is below the eye, excluding the outboard A-pillar trims).
- Keep the torso test against every body and door cube except the seat upholstery cubes.
- Regenerate models and previews with `pnpm model`. Bump the Resource Pack header and module and the BP dependency by one patch (0015).

## Consequences

The four seats sit where the second Rubicon model puts them, and the interior is the model's own: its dashboard, drawn gauges, pleated seats, steering assembly and controls. The strict head tests stay, with the eye and torso guards.

The lowered cushions are shallow above the 15.0 px floor (1.26 px visible), and the rider's seat position is 4.42 px below the cushion top, 1.01 px lower in relation to the cushion than before. The front headrest side panels are 60% shorter and the dash edge cube 4369 is 45% shallower; the other trims change by less than 0.1 px. Rear legroom against the front backrests was not measured for the snapshot's seats; animated client poses still need inspection.

Head clearance, first-person visibility, boarding, doors and rider poses require checks on PC and touch clients. Revisit the proposal if those checks expose clipping or unacceptable legroom. Collision probes, physics, flight assemblies and roof tent anchors remain outside this interior change.
