# 0148. Smooth the bulldozer side bevel

- Status: Proposed
- Acceptance condition: the owner checks the panel, the lower cover edge and tail corner, and door clearance in game (#605, #2857 / B77)
- Extended by: [0151](0151-enclose-the-bulldozer-blade-supports.md)
- Date: 2026-10-25
- Extends: [0136](0136-bulldozer.md)
- Extends: [0138](0138-raise-and-lower-the-bulldozer-blade.md)

## Context

The six stacked rows on the upper rear side covers and the gussets beside the radiator visibly form stairs. The owner requests one tilted panel. The 0.5 px columns below the bevel also leave steps over the track and at the lower rear corner.

## Decision

Replace the six rows on each side with one yellow cube, 0.4 px thick, rotated about z. Its exposed face joins the existing outer edge at y 29.5 to the inner edge at y 32.5, spanning 4 px horizontally. Start at z 15.075, where the front diagonal reaches the bevel's outer edge, and end at z 37.1. A narrow horizontal shelf joins the upper edge to the cab. Mirror the panel and shelf to the other side through the existing generator. Regenerate the geometry and previews and bump the Resource Pack version.

The front plate of each lift support runs from the clipped base just above the angle cylinder's underside to the rod mount. It spans the full support width, including the sides. [ADR 0151](0151-enclose-the-bulldozer-blade-supports.md) defines the clipped outline and the foot on the push arm.

Close the front of each side cover with a 0.4 px thick planar skin following the door diagonal, from (z, y) (13.2, 24.5) toward (16.2, 32.5). Preserve its trapezoidal outline where it meets the upper bevel. Since a Bedrock cube cannot be trapezoidal, use 50 adjacent 0.1 px wide strips on the same plane, with their upper ends tucked into the upper skin. Tuck the sloping edge of the outer skin inside the front closure so it stays behind the exposed face.

Cover the exposed rear ends of the side covers from x 12.6 to 17.6 with a 0.4 px thick, flat yellow plane at z 37.1 to 37.5. Its lower edge sits at deck height and its upper edge follows the bevel. Form the trapezoidal outline with 50 coplanar strips whose small height differences are hidden by the upper skin, as on the front closure. Mirror the closure to the other side without covering the rear lights or handrails.

Sample the lower cover curve every 0.05 px over the track and every 0.5 degrees around the 5 px tail radius. Simplify the shared curve at 0.06 px. In the (z, y) plane, run `edge_plates` from rear to front along the curve for the dark lip and 1 px above it for the dark band. Each ribbon uses 1 px thick plates on the inside of the curve. The lip spans `SIDE_IN` to `SIDE_OUT - 2`, and the band reaches `SIDE_OUT - 1`. A vertical segment closes each ribbon into the tail. Within `CAB_HALF`, set its rear face 0.04 px ahead of `SIDE_REAR` to clear the central rear housing at z 37.1. Outside `CAB_HALF`, cap the last 0.04 px of each ribbon up to `SIDE_REAR` so the band meets the rear closure without a slit. Keep the curved plates fitted into the vertical segment. At `SIDE_FRONT`, set back the angled end by the horizontal reach of its thickness, rounded up to the 0.001 px cube grid, and close it flush with one box.

Build each yellow skin from `outline_plates` with fill strips along y and a bottom 2 px above the shared curve. The 0.4 px inner skin spans `SIDE_IN + 0.04` to `CAB_HALF` and closes wherever its bottom, 2 px above the shared curve, reaches `CAB_SILL`. At all three crossings, extend the end fill strip to the intersection. The dark band hides the square bottom of the strip where the sloping plate falls short. The 0.04 px inset separates its inner face from the dark ribbons where their volumes overlap. Merge the final rear chord into its predecessor when it is shorter than 0.16 px so the plate fits at the sill intersection.

Use one outer outline from `CAB_HALF` to `SIDE_OUT`. Its top runs 0.5 px below the deck and then 0.5 px below the door diagonal, before leveling at `BELT_LINE - BEVEL` through `SIDE_REAR`. Use 0.24 px plates throughout because the deck corner at (z, y) (13.2, 24.0) lies only 0.2415 px from the lower chord.

Raise the recess column tops by 0.5 px so they overlap the lip. Shift their transverse faces 0.04 px along z and their inner faces 0.04 px inward to separate them from the lip's faces.

## Consequences

The bevel and front closure meet continuously. The lower edge follows the track, and the tail rounds into the rear closure. Bones, paint swatches, and collision behavior are unchanged. Keep this decision Proposed until the owner checks the panel, the lower cover edge and tail corner, and door clearance in game (#605, #2857 / B77).
