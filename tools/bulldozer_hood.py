"""Engine hood, access door, radiator guard, intake, exhaust and handrails."""

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
bar = kit.bar
both = kit.both
box = kit.box
disc = kit.disc
CAB_FRONT = layout.CAB_FRONT
CENTER_GAP = layout.CENTER_GAP
HOOD_FRONT = layout.HOOD_FRONT
POST = layout.POST

ALLOCATION: int = 240

HOOD_REAR, HOOD_BOTTOM = CAB_FRONT, 15.0
# The engine compartment is narrow, leaving room for the push arms between it and the tracks.
HOOD_HALF, HOOD_LEAN = 7.2, 0.07  # half width at y 22, and the inward lean per px of height
HOOD_HALF_TOP = 6.4
# The hood top falls gently toward the radiator, about 12 degrees, as measured on the three-view.
HOOD_TOP_FRONT, HOOD_TOP_REAR = 30.6, 35.2


def hood_top(z):
    return HOOD_TOP_FRONT + (HOOD_TOP_REAR - HOOD_TOP_FRONT) * (z - HOOD_FRONT) / (HOOD_REAR - HOOD_FRONT)


def hood_shoulder(z):
    return hood_top(z) - 1.9


def hood_half(y, z):
    # A tall box whose sides lean in evenly by a few degrees.
    return HOOD_HALF if y <= 22.0 else max(HOOD_HALF - (y - 22.0) * HOOD_LEAN, HOOD_HALF_TOP)


# The side panel's access door, from the owner's side photo: a recessed panel whose front edge
# leans back, crossed corner to corner by a raised brace from its upper front to its lower rear.
INSET_BOTTOM, INSET_TOP = 22.9, 29.1
INSET_FRONT_BOTTOM, INSET_FRONT_TOP, INSET_REAR = -7.0, -5.3, 2.6
BRACE = 0.9  # the brace's width along z


def hood_color(y, z):
    if not INSET_BOTTOM <= y <= min(INSET_TOP, hood_shoulder(z) - 0.9):
        return "yellow"
    t = (y - INSET_BOTTOM) / (INSET_TOP - INSET_BOTTOM)
    if not INSET_FRONT_BOTTOM + (INSET_FRONT_TOP - INSET_FRONT_BOTTOM) * t <= z <= INSET_REAR:
        return "yellow"
    brace_z = INSET_REAR + (INSET_FRONT_TOP - INSET_REAR) * t
    return "yellow" if abs(z - brace_z) <= BRACE / 2 else "yellow_dark"


HOOD_SEGMENTS = [HOOD_FRONT + i * (HOOD_REAR - HOOD_FRONT) / 48 for i in range(49)]


def build() -> AreaCubes:
    body, lamps = [], []
    y = 22.0
    while y < hood_top(HOOD_REAR) - 1e-6:
        y1 = y + 0.5
        run = None  # merge neighbouring segments with the same width and color
        for z0, z1 in zip(HOOD_SEGMENTS, HOOD_SEGMENTS[1:]):
            zm = (z0 + z1) / 2
            if y1 > hood_top(z0) - 0.3:  # stay under the smooth top skin
                continue
            key = (round(hood_half(y + 0.25, zm), 1), hood_color(y + 0.25, zm))
            if run and run[0] == key and abs(run[2] - z0) < 1e-6:
                run[2] = z1
            else:
                if run:
                    body.append(box(-run[0][0], y, run[1], run[0][0], y1, run[2], run[0][1]))
                run = [key, z0, z1]
        if run:
            body.append(box(-run[0][0], y, run[1], run[0][0], y1, run[2], run[0][1]))
        y = y1
    body.append(box(-HOOD_HALF, HOOD_BOTTOM, HOOD_FRONT, HOOD_HALF, 22.0, HOOD_REAR, "yellow"))
    # A smooth top skin over the stepped slices, then the dark top covers with their seams.
    TOP_FRONT, TOP_REAR = (HOOD_FRONT, hood_top(HOOD_FRONT)), (HOOD_REAR, hood_top(HOOD_REAR))
    body.append(bar(TOP_FRONT, TOP_REAR, -HOOD_HALF_TOP, HOOD_HALF_TOP, 1.4, "yellow", offset=-0.6))
    body.append(bar((-9.0, hood_top(-9.0)), (6.4, hood_top(6.4)), -5.4, 5.4, 0.15, "frame", offset=0.18))
    for zl in (-6.0, -2.0, 2.0):
        body.append(bar((zl, hood_top(zl)), (zl + 0.3, hood_top(zl + 0.3)), -5.4, 5.4, 0.1, "black", offset=0.3))
    # Thin side skins along the top edge hide the steps the slices leave on the sides.
    for sx in (1, -1):
        skin_x = hood_half(hood_top(HOOD_FRONT) - 1.0, 0.0)
        body.append(bar(TOP_FRONT, TOP_REAR, min(sx * skin_x, sx * (skin_x - 0.3)), max(sx * skin_x, sx * (skin_x - 0.3)),
                        2.0, "yellow", offset=-1.0))
    FRONT_TOP = hood_top(HOOD_FRONT)
    # The access door's outline on each hood side, from the owner's photo: a seam down its front edge
    # with two hinge plates of two bolts each, a seam along its bottom and up its rear edge by the cab,
    # and a recessed latch handle near the rear edge.
    ACCESS_FRONT, ACCESS_REAR, ACCESS_BOTTOM = -8.0, CAB_FRONT - 0.5, 22.6

    def on_hood_side(y0, y1, z0, z1, color, rise=0.06):
        """A thin plate on the right hood side from y0 to y1, following its lean, in 0.5 px rows."""
        out, y = [], y0
        while y < y1 - 1e-6:
            y2 = min(y + 0.5, y1)
            x = hood_half((y + y2) / 2, 0.0)
            out.append(box(x - 0.05, y, z0, x + rise, y2, z1, color))
            y = y2
        return out

    access = []
    for z in (ACCESS_FRONT, ACCESS_REAR):
        access += on_hood_side(ACCESS_BOTTOM, hood_shoulder(z) - 0.4, z - 0.08, z + 0.08, "yellow_dark")
    access.append(box(HOOD_HALF - 0.05, ACCESS_BOTTOM, ACCESS_FRONT, HOOD_HALF + 0.06, ACCESS_BOTTOM + 0.16,
                      ACCESS_REAR, "yellow_dark"))
    for hy in (23.4, 27.2):  # hinge plates
        access += on_hood_side(hy, hy + 1.6, ACCESS_FRONT - 0.35, ACCESS_FRONT + 0.25, "yellow_dark", 0.12)
        for by in (hy + 0.35, hy + 1.05):
            x = hood_half(by, 0.0)
            access.append(box(x, by, ACCESS_FRONT - 0.25, x + 0.2, by + 0.3, ACCESS_FRONT + 0.05, "bolt"))
    LATCH_Z, LATCH_Y = 3.4, 25.6  # the latch recess's front lower corner
    access += on_hood_side(LATCH_Y, LATCH_Y + 1.6, LATCH_Z, LATCH_Z + 1.6, "yellow_dark")
    access += on_hood_side(LATCH_Y + 0.2, LATCH_Y + 1.4, LATCH_Z + 0.2, LATCH_Z + 0.55, "black", 0.2)
    x = hood_half(LATCH_Y + 0.7, 0.0)
    access.append(box(x, LATCH_Y + 0.6, LATCH_Z + 1.0, x + 0.12, LATCH_Y + 0.9, LATCH_Z + 1.3, "bolt"))  # lock
    body += both(access)

    # Radiator guard: a black grille with bars, two square work lamps, side grab handles.
    body.append(box(-6.6, HOOD_BOTTOM, HOOD_FRONT - 1.1, 6.6, FRONT_TOP - 0.6, HOOD_FRONT, "black"))
    gy = 16.0
    while gy + 0.5 < FRONT_TOP - 2.8:
        body.append(box(-5.8, gy, HOOD_FRONT - 1.3, 5.8, gy + 0.5, HOOD_FRONT - 1.1, "frame"))
        gy += 1.5
    body += both([box(5.8, 15.6, HOOD_FRONT - 1.4, 6.6, FRONT_TOP - 0.8, HOOD_FRONT - 1.1, "frame")])
    LAMP_Y = FRONT_TOP - 2.6
    lamps += both([box(2.4, LAMP_Y, HOOD_FRONT - 1.5, 4.2, LAMP_Y + 1.6, HOOD_FRONT - 1.1, "lens")])
    body += both([box(2.1, LAMP_Y - 0.3, HOOD_FRONT - 1.4, 4.5, LAMP_Y + 1.9, HOOD_FRONT - 1.2, "frame"),
                  # grab handle loops at the radiator corners
                  box(7.0, 22.0, HOOD_FRONT - 3.1, 7.6, FRONT_TOP - 0.6, HOOD_FRONT - 2.5, "black"),
                  box(7.0, FRONT_TOP - 1.2, HOOD_FRONT - 3.1, 7.6, FRONT_TOP - 0.6, HOOD_FRONT, "black"),
                  box(7.0, 22.0, HOOD_FRONT - 3.1, 7.6, 22.6, HOOD_FRONT, "black")])

    # On the hood, front to rear as in the owner's side photo: a sensor box on a post near the front,
    # the air intake (a capped can on a stalk) at mid hood, and the tall exhaust stack, with a handrail
    # beside them. Each stands on the driver's line of sight past a windshield center post as far as
    # the narrow hood allows, so from the seat it hides behind the post or close to it (the owner's
    # earlier request). The eye is at z 21.6 px; the posts are centered at x +-(CENTER_GAP + POST / 2), z 7.9.
    DRIVER_EYE_Z, POST_Z = 21.6, CAB_FRONT + 0.5

    def behind_post(z, half_width):
        sight = (CENTER_GAP + POST / 2) * (DRIVER_EYE_Z - z) / (DRIVER_EYE_Z - POST_Z)
        return min(sight, HOOD_HALF_TOP - half_width - 0.3)

    CAN_Z, CAN_R = -5.5, 1.5
    CAN_X = behind_post(CAN_Z, CAN_R)
    CAN = hood_top(CAN_Z) - 0.3
    body += disc("y", CAN_X, CAN, CAN_Z, 0.8, 2.8, "frame", STEPS_8)
    body += disc("y", CAN_X, CAN + 2.8, CAN_Z, CAN_R, 3.0, "black", STEPS_8)
    body += disc("y", CAN_X, CAN + 5.8, CAN_Z, CAN_R * 0.75, 0.5, "black", STEPS_8)
    SENSOR_Z = -11.1
    SENSOR_X = -behind_post(SENSOR_Z, 1.6)
    SENSOR = hood_top(SENSOR_Z) - 0.3
    body.append(box(SENSOR_X - 0.5, SENSOR, SENSOR_Z - 0.5, SENSOR_X + 0.5, SENSOR + 2.2, SENSOR_Z + 0.5, "frame"))
    body.append(box(SENSOR_X - 1.6, SENSOR + 2.2, SENSOR_Z - 1.4, SENSOR_X + 1.6, SENSOR + 5.0, SENSOR_Z + 1.4, "black"))
    STACK_Z = -0.7
    STACK_X = -behind_post(STACK_Z, 1.05)
    STACK = hood_top(STACK_Z) - 0.3
    body += disc("y", STACK_X, STACK, STACK_Z, 0.85, 45.4 - STACK, "black", STEPS_8)
    body += disc("y", STACK_X, 45.4, STACK_Z, 0.95, 0.3, "frame", STEPS_8)
    RAIL = 1.4  # handrail height over the hood top; the rails run from the intake back past the stack
    RAIL_REAR = 2.0
    body += both([box(5.4, hood_top(-8.1) - 0.3, -8.1, 5.9, hood_top(-8.1) + RAIL, -7.6, "black"),
                  box(5.4, hood_top(RAIL_REAR) - 0.3, RAIL_REAR - 0.5, 5.9, hood_top(RAIL_REAR) + RAIL, RAIL_REAR, "black"),
                  bar((-8.1, hood_top(-8.1) + RAIL - 0.25), (RAIL_REAR, hood_top(RAIL_REAR) + RAIL - 0.25), 5.4, 5.9, 0.5, "black")])
    return AreaCubes(body=body, headlights=lamps)
