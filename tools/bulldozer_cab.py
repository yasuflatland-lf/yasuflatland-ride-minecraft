"""Cab shell, roof, doors, glass, mirrors and work lamps."""

import math

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
both = kit.both
box = kit.box
corner_bar = kit.corner_bar
disc = kit.disc
mirrored = kit.mirrored
trapezoid = kit.trapezoid
BELT_LINE = layout.BELT_LINE
B_PILLAR = layout.B_PILLAR
CAB_FLOOR = layout.CAB_FLOOR
CAB_FRONT = layout.CAB_FRONT
CAB_HALF = layout.CAB_HALF
CAB_REAR = layout.CAB_REAR
CAB_ROOF = layout.CAB_ROOF
CAB_SILL = layout.CAB_SILL
CAB_TOP = 46.6  # roof top 3085 mm
CENTER_GAP = layout.CENTER_GAP
CHAMFER_X = layout.CHAMFER_X
CHAMFER_Z = layout.CHAMFER_Z
CONSOLE_TOP = layout.CONSOLE_TOP
DOOR_DIAGONAL = layout.DOOR_DIAGONAL
POST = layout.POST
REAR_WIN_Z = layout.REAR_WIN_Z
WIN_TOP = layout.WIN_TOP
floor_half = layout.floor_half

ALLOCATION: int = 359

WIN_FRONT_BOTTOM, WIN_SIDE_BOTTOM = 27.6, 25.8
DOOR_A, DOOR_B = (CHAMFER_X, CAB_FRONT + 0.5), (CAB_HALF - 0.5, CHAMFER_Z)
DOOR_HINGE = [-DOOR_B[0], 0.0, DOOR_B[1]]  # the door's rear edge


def door_rear(y):
    """The door's rear edge: upright down to the belt line, then leaning forward along the side
    body's front edge to the door's foot."""
    (z0, y0), (z1, y1) = DOOR_DIAGONAL
    if y >= y1:
        return z1
    return z0 + (z1 - z0) * (max(y, y0) - y0) / (y1 - y0)


def build() -> AreaCubes:
    glass, lamps = [], []
    cab = []
    # Floor pan and ribbed mat, both cut at the chamfered front corners
    cab += trapezoid(CHAMFER_X + 0.5, CAB_HALF, CAB_FRONT, CHAMFER_Z, CAB_REAR, CAB_SILL, CAB_FLOOR, "black")
    cab += trapezoid(CHAMFER_X, CAB_HALF - 0.6, CAB_FRONT + 1.0, CHAMFER_Z + 0.6, CAB_REAR - 1.0, CAB_FLOOR, CAB_FLOOR + 0.2, "interior_dark")
    # The mat's ribs run in arcs round the console's foot, as in the owner's floor photo. Each arc is
    # cut into short straight strips, kept inside the trapezoid floor.
    RIB_CENTER = (0.0, CAB_FRONT + 2.4)  # (x, z)

    for k in range(10):
        rr = 3.4 + k * 1.15
        n = 14
        for i in range(n):
            a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
            x0, z0 = RIB_CENTER[0] + rr * math.cos(a0), RIB_CENTER[1] + rr * math.sin(a0)
            x1, z1 = RIB_CENTER[0] + rr * math.cos(a1), RIB_CENTER[1] + rr * math.sin(a1)
            xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
            if zm > 18.6 or abs(xm) > floor_half(zm) - 0.5 or (abs(xm) < 2.6 and zm < CAB_FRONT + 4.8):
                continue
            length = math.hypot(x1 - x0, z1 - z0)
            angle = math.degrees(math.atan2(x1 - x0, z1 - z0))
            cab.append(box(xm - 0.2, CAB_FLOOR + 0.2, zm - length / 2, xm + 0.2, CAB_FLOOR + 0.26, zm + length / 2,
                           "interior", [0, round(angle, 3), 0], [round(xm, 3), CAB_FLOOR + 0.2, round(zm, 3)]))
    # Roof: a dark slab with the same chamfered front, overhanging all round
    ROOF_Z0, ROOF_Z1, ROOF_OVER = CAB_FRONT - 1.8, CAB_REAR + 0.4, 0.4
    ROOF_CORNER = CHAMFER_Z - (CAB_FRONT - ROOF_Z0) + ROOF_OVER
    # Roof, after the owner's roof drawing: a clean slab on the cab's trapezoid with a beveled top edge
    # and a few shallow grooves running across it at a slant; at the back a raised housing for the air
    # conditioner with two round fan grilles and a round pod at each end.
    BEVEL_TOP = 0.6
    cab += trapezoid(CHAMFER_X + ROOF_OVER + 0.6, CAB_HALF + ROOF_OVER, ROOF_Z0, ROOF_CORNER, ROOF_Z1,
                     CAB_ROOF, CAB_TOP - BEVEL_TOP, "black")
    cab += trapezoid(CHAMFER_X + ROOF_OVER, CAB_HALF + ROOF_OVER - BEVEL_TOP, ROOF_Z0 + BEVEL_TOP, ROOF_CORNER,
                     ROOF_Z1 - BEVEL_TOP, CAB_TOP - BEVEL_TOP, CAB_TOP, "black")
    for k in range(5):
        gz = ROOF_CORNER + 1.5 + k * 2.6
        cab.append(box(-6.0, CAB_TOP, gz - 0.12, 6.0, CAB_TOP + 0.05, gz + 0.12, "frame", [0, 15, 0], [0.0, CAB_TOP, gz]))
    AC_Z0, AC_TOP = 29.6, CAB_TOP + 0.9
    cab.append(box(-CAB_HALF, 42.4, CAB_REAR, CAB_HALF, CAB_TOP, 37.4, "black"))
    cab.append(box(-CAB_HALF + 0.4, CAB_TOP, AC_Z0, CAB_HALF - 0.4, AC_TOP, 37.0, "black"))
    for fx in (-2.8, 2.8):  # fan grilles: a dark ring of mesh round a hub
        cab += disc("y", fx, AC_TOP, 33.4, 2.2, 0.05, "interior_dark")
        for k, rr in enumerate((1.9, 1.4, 0.9)):
            cab += disc("y", fx, AC_TOP + 0.05, 33.4, rr, 0.03, "steel" if k % 2 == 0 else "frame")
        cab += disc("y", fx, AC_TOP + 0.08, 33.4, 0.4, 0.05, "black", STEPS_8)
    for px in (-9.9, 9.9):  # round pods at the ends
        cab += disc("y", px, AC_TOP, 33.6, 1.5, 0.9, "black")
        cab += disc("y", px, AC_TOP + 0.9, 33.6, 1.1, 0.05, "frame")
    # Seen from behind, small white work lamps shine at the roof box's top corners with an amber
    # beacon between them on the same face, as in the owner's night photo.
    lamps += both([box(10.0, 45.0, 37.4, 11.6, 46.1, 37.7, "lens"),
                   box(CAB_HALF, 42.0, 34.0, CAB_HALF + 0.3, 43.6, 36.4, "lens")])  # rear and side-facing
    cab += both([box(9.7, 44.7, 37.3, 11.9, 46.4, 37.5, "frame"),
                 box(CAB_HALF - 0.1, 41.7, 33.7, CAB_HALF + 0.2, 43.9, 36.7, "frame"),
                 # rear camera pod hanging under the roof box
                 box(9.6, 41.4, 34.8, 11.2, 42.4, 36.4, "frame"),
                 box(10.0, 40.9, 35.2, 10.8, 41.4, 36.0, "lens"),
                 ])
    # Four work lamps in a row under the roof's front edge, over the windshield, and an amber beacon
    # between the middle two.
    def roof_edge_z(x):
        """The z of the roof's front edge at x: flat in the middle, then back along the angled sides."""
        flat = CHAMFER_X + ROOF_OVER + 0.6
        if abs(x) <= flat:
            return ROOF_Z0
        return ROOF_Z0 + (abs(x) - flat) / (CAB_HALF + ROOF_OVER - flat) * (ROOF_CORNER - ROOF_Z0)

    for lx in (-6.4, 0.0, 6.4):  # work lamps at both front corners of the roof and in the middle
        lz = roof_edge_z(lx)
        cab.append(box(lx - 1.2, CAB_ROOF - 0.1, lz - 0.4, lx + 1.2, CAB_TOP - 0.2, lz + 0.4, "frame"))
        lamps.append(box(lx - 0.9, CAB_ROOF + 0.1, lz - 0.6, lx + 0.9, CAB_TOP - 0.4, lz - 0.4, "lens"))
    cab.append(box(-1.3, 44.9, 37.3, 1.3, 46.4, 37.5, "frame"))  # rear beacon
    beacon = [box(-1.0, 45.1, 37.4, 1.0, 46.2, 37.7, "amber")]
    cab.append(box(10.1, CAB_TOP, 27.0, 10.5, 51.0, 27.4, "black"))  # antenna on the right

    # Pillars and frames
    side_frame = [
        box(CENTER_GAP, CAB_FLOOR, CAB_FRONT, CENTER_GAP + POST, CAB_ROOF, CAB_FRONT + 1.0, "black"),  # center posts
        box(CAB_HALF - 1.0, CAB_FLOOR, CHAMFER_Z - 0.2, CAB_HALF, CAB_ROOF, B_PILLAR[1], "black"),
        box(CAB_HALF - 1.0, CAB_FLOOR, REAR_WIN_Z[1], CAB_HALF, CAB_ROOF, CAB_REAR, "black"),  # rear pillar
        box(CAB_HALF - 1.0, BELT_LINE, 23.6, CAB_HALF, CAB_ROOF, 24.2, "black"),  # sliding window divider
        box(CAB_HALF - 1.0, WIN_TOP, CHAMFER_Z, CAB_HALF, CAB_ROOF, REAR_WIN_Z[1], "black"),  # top rail
        box(CAB_HALF - 1.0, BELT_LINE - 0.1, REAR_WIN_Z[0], CAB_HALF, BELT_LINE + 0.5, REAR_WIN_Z[1], "black"),
        # rear wall frame beside the window
        box(CAB_HALF - 1.2, CAB_FLOOR, CAB_REAR - 1.0, CAB_HALF, CAB_ROOF, CAB_REAR, "black"),
        # chamfer corner panel frames
        corner_bar(CHAMFER_X, CAB_FRONT + 0.5, CAB_HALF - 0.5, CHAMFER_Z, WIN_TOP, CAB_ROOF, 1.0, "black"),
    ]
    cab += both(side_frame)
    # The doors. The right one stays shut; the left one, the driver's way in, swings out on a hinge at
    # its rear edge (the owner's request), so it lives in its own bones.
    # The door, after the owner's photos: a matte black frame with a narrow border round a tall pane
    # that reaches down near the floor. Halfway up, the border by the front edge bulges round an upright
    # grab handle, so the pane's front edge steps back there. It is built in rows along the angled side,
    # u measured from the center post.
    DOOR_LEN = math.dist(DOOR_A, DOOR_B)
    DOOR_BORDER = 0.9
    HANDLE_Y, HANDLE_BULGE = (29.6, 34.4), 1.1  # the handle's height, and how far the border bulges there
    HANDLE_EASE = 0.8  # the height over which the bulge eases in and out

    def along(u0, u1, y0, y1, depth, color, lift=0.0):
        """A panel on the door's line from u0 to u1, raised lift outward (negative: into the cab)."""
        (ax, az), (bx, bz) = DOOR_A, DOOR_B
        x0, z0 = ax + (bx - ax) * u0 / DOOR_LEN, az + (bz - az) * u0 / DOOR_LEN
        x1, z1 = ax + (bx - ax) * u1 / DOOR_LEN, az + (bz - az) * u1 / DOOR_LEN
        return corner_bar(x0, z0, x1, z1, y0, y1, depth, color, offset=lift)

    def pane_span(y):
        """The pane's (u0, u1) at height y, or None in the border."""
        if y < CAB_FLOOR + 1.0 or y > WIN_TOP - DOOR_BORDER:
            return None
        h0, h1 = HANDLE_Y
        bulge = min(max(min(y - (h0 - HANDLE_EASE), (h1 + HANDLE_EASE) - y) / HANDLE_EASE, 0.0), 1.0)
        return DOOR_BORDER + HANDLE_BULGE * bulge, DOOR_LEN - DOOR_BORDER

    door, door_glass = [], []
    # Rows with the same span are merged, so the pane shows no seams where see-through rows would overlap.
    rows, y = [], CAB_FLOOR
    while y < WIN_TOP - 1e-6:
        y1 = min(y + 0.4, WIN_TOP)
        span = pane_span((y + y1) / 2)
        span = span and (round(span[0], 2), round(span[1], 2))
        if rows and rows[-1][2] == span:
            rows[-1][1] = y1
        else:
            rows.append([y, y1, span])
        y = y1
    for y0, y1, span in rows:
        if span is None:
            door.append(along(0.0, DOOR_LEN, y0, y1, 1.0, "black"))
        else:
            g0, g1 = span
            door.append(along(0.0, g0, y0, y1, 1.0, "black"))
            door.append(along(g1, DOOR_LEN, y0, y1, 1.0, "black"))
            door_glass.append(along(g0, g1, y0, y1, 0.2, "glass"))
    door += [
        # The upright grab handle in the bulge by the front edge, with its lock at the top; hinges on
        # the rear edge
        along(0.6, 1.3, HANDLE_Y[0] + 0.4, HANDLE_Y[1] - 0.4, 0.4, "black", 0.6),
        along(0.75, 1.15, HANDLE_Y[1] - 1.0, HANDLE_Y[1] - 0.7, 0.1, "steel", 0.85),
        along(DOOR_LEN - 0.6, DOOR_LEN - 0.2, 29.0, 30.2, 0.3, "frame", 0.6),
        along(DOOR_LEN - 0.6, DOOR_LEN - 0.2, 40.0, 41.2, 0.3, "frame", 0.6),
    ]
    cab += door
    door_left = [mirrored(c) for c in door]
    cab.append(box(-CHAMFER_X, CAB_FLOOR, CAB_FRONT, CHAMFER_X, WIN_FRONT_BOTTOM, CAB_FRONT + 1.0, "black"))
    cab.append(box(-CHAMFER_X, WIN_TOP, CAB_FRONT, CHAMFER_X, CAB_ROOF, CAB_FRONT + 1.0, "black"))
    cab.append(box(-CAB_HALF + 1.2, CAB_FLOOR, CAB_REAR - 1.0, CAB_HALF - 1.2, BELT_LINE, CAB_REAR, "black"))
    cab.append(box(-CAB_HALF + 1.2, WIN_TOP, CAB_REAR - 1.0, CAB_HALF - 1.2, CAB_ROOF, CAB_REAR, "black"))
    cab.append(box(-0.4, BELT_LINE, CAB_REAR - 1.0, 0.4, WIN_TOP, CAB_REAR - 0.2, "black"))  # rear window mullion
    # Outside mirrors on arms from the doors' bend
    mirror_arm = [box(CAB_HALF, 37.4, CHAMFER_Z, CAB_HALF + 1.8, 37.8, CHAMFER_Z + 0.4, "black"),
                  box(CAB_HALF + 1.6, 34.0, CHAMFER_Z - 0.2, CAB_HALF + 2.0, 39.4, CHAMFER_Z + 1.0, "black"),
                  box(CAB_HALF + 1.55, 34.4, CHAMFER_Z + 1.0, CAB_HALF + 1.95, 39.0, CHAMFER_Z + 1.05, "steel")]
    cab += mirror_arm
    door_left += [mirrored(c) for c in mirror_arm]

    # Glass, in its own bone so only it is alpha-blended. The door glass is cut in rows so its rear
    # edge follows the door's leaning lower edge.
    glass.append(box(-CENTER_GAP, CONSOLE_TOP, CAB_FRONT + 0.3, CENTER_GAP, WIN_TOP, CAB_FRONT + 0.5, "glass"))
    glass += door_glass
    door_left_glass = [mirrored(c) for c in door_glass]
    glass += both([box(CAB_HALF - 0.6, BELT_LINE, REAR_WIN_Z[0], CAB_HALF - 0.4, WIN_TOP, REAR_WIN_Z[1], "glass")])
    glass.append(box(-CAB_HALF + 1.2, BELT_LINE, CAB_REAR - 0.6, CAB_HALF - 1.2, WIN_TOP, CAB_REAR - 0.4, "glass"))
    return AreaCubes(
        body=cab, headlights=lamps, beacon=beacon, door_l=door_left,
        glass=glass, door_glass=door_left_glass,
    )
