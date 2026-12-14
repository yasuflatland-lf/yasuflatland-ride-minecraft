# 0106. Raise the camper dashboard to the windshield

- Status: Accepted
- Date: 2026-10-22
- Supersedes in part: [0093](0093-decorate-the-parked-camper.md): the dashboard cells and the rows of `dashboard_center` and `dashboard_left` in its slot table

## Context

The camper's padded dashboard topped out at 28.6 px, and its instrument console sat from 17.4 to 25.4 px. The windshield's lower frame is at 36 px. In the play test on 2026-10-22 the owner saw a wide gap between the dash top and the windshield from the driver's seat and asked for the dashboard to meet the bottom of the windshield (#422).

0093 put the dashboard in the cells (-1, 3, 1), (0, 3, 1), and (1, 3, 1), with `dashboard_center` and `dashboard_left` at height 13 in layer 1: the pad top at 28.6 px is 12.6 px above the layer-1 bottom (16 px). A pad top above 32 px is in layer 2, and a decor slot's height must be 0 to 15 px above its own cell's bottom (0093, 0097).

## Decision

- `tools/camper_cab.py` registers the cab plate tiles before packing and emits them through the camper plate adapter. The frozen `DASH_GEOMETRY` in `tools/camper_dash.py` gives the steering builder the face origin, normal, shelf height, column entry and chin line.
- From y 35 the instrument face slopes down toward the driver at about 32.75 degrees for 5 px. The outward normal points about 57 degrees above horizontal. The sloping plates carry the two dials, ignition, switches, vent, radio and glovebox. The six-button cluster and lower pair sit 3 px toward the wheel from their traced positions. The lower pair sits on a chrome bracket tilted 35 degrees toward the driver.
- A flat green shelf at y 35 fills the space between the windshield-base V and the face. It is about 6.26 px deep at the centre and 3 px at the edges. Two thin plates follow the windshield yaw. A straight rear plate meets the fascia and a recessed alpha-cut plate overlaps all three. The core ends at y 34.89999 under the shelf. A 60-degree chin leaves the footwell open and a recessed channel admits the column. Cut-out end caps close the shell. The two plates of `cab_firewall` follow both the windshield yaw and the wall lean (0167).
- The two 128 x 128 dial tiles and the 128 x 60 lower gauge tile use glass coat. The 144 x 40 radio tile uses metal. Pixel conversions snap to six decimal places for repeatable artwork across platforms. The chin and firewall use dark vinyl with roughness 190. Each ivory door card is a single thin plate trimmed around the wheel arch. Each armrest and each pedal uses one box.
- `tools/camper_steering.py` consumes `DASH_GEOMETRY.column_entry` to position the approved 0.8-scale wheel and perpendicular column (0070). The 115-cube wheel is on static `steering`, with bone rotation [60, 0, 0] giving the 30-degree wheel plane and a vertically projected rim axis. The perpendicular 60-degree column shaft and steel sleeve are on `body`. There is no steering animation; compound assemblies follow 0167. The 30-cube gear lever is on `body`, clear of the dash and wheel by at least 0.3 px. The builder uses only existing base palette swatches and `cab DARK19` for lever metal.
- The dashboard's cells move to layer 2: (-1, 3, 2), (0, 3, 2), and (1, 3, 2). `dashboard_center` is at (0, 3, 2) and `dashboard_left` at (1, 3, 2), both at height 3. The slot ids do not change, so saved decor keeps its spot
- The dashboard still lays no room block, so the furniture block (0097) in each free dashboard slot now covers the bottom 3 px of its layer-2 cell. The dashboard's right cell still gets none

## Consequences

- The dash shelf stays 1 px below the windshield's lower frame. The front seats do not move, so a seated player's eyes stay where 0070 put them, over the windshield's lower frame at 36 px and so over the 35 px shelf. A script cannot read that eye height (0070), so the view is checked by hand
- The cells (0, 3, 1) and (1, 3, 1) become cargo cells and (0, 3, 2) and (1, 3, 2) become slot cells. The departure check still reads 49 cargo cells, 10 slot cells, and 2 exit cells, and the park check still reads 168 cells. A block placed in a layer-1 cell under the dash top, in the open footwell, keeps the camper parked until it is removed
- A camper parked across the update lays its room again with the new cells, and the dock clears the furniture and decor blocks left in the old layer-1 cells, because they are among the laid cells saved on the entity (0068)
- Dashboard decor ids, cells, heights, spot offsets and acceptance rules remain unchanged in this dashboard port. The narrower shelf does not establish that every standing item fits at those existing spots. Fit, offsets and any acceptance changes require a separate follow-up; check the catalogue against the shelf, windshield and cab hardware before claiming clearance. Press targeting from both front seats and the aisle also requires a device check
- The camper model changes, so the Resource Pack version goes up (0015)
