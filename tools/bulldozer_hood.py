"""Engine hood, access door, radiator guard, intake, exhaust and handrails."""

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
panels = load_tool("smooth_panels")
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

ALLOCATION: int = 99

HOOD_REAR, HOOD_BOTTOM = CAB_FRONT, 15.0
# The engine compartment is narrow, leaving room for the push arms between it and the tracks.
HOOD_HALF = 7.2
# Keep the old limit for the intake, sensor and exhaust. Using HOOD_HALF would
# shift them in the driver's view (#2858).
EQUIPMENT_HALF_WIDTH = 6.4
# The hood top falls gently toward the radiator, about 12 degrees, as measured on the three-view.
HOOD_TOP_FRONT, HOOD_TOP_REAR = 30.6, 35.2


def hood_top(z):
    return HOOD_TOP_FRONT + (HOOD_TOP_REAR - HOOD_TOP_FRONT) * (z - HOOD_FRONT) / (HOOD_REAR - HOOD_FRONT)


def hood_shoulder(z):
    return hood_top(z) - 1.9


def build() -> AreaCubes:
    body, lamps = [], []
    hood_outline = [(HOOD_FRONT, 22.0), (HOOD_REAR, 22.0),
                    (HOOD_REAR, hood_top(HOOD_REAR) + 0.1), (HOOD_FRONT, hood_top(HOOD_FRONT) + 0.1)]
    hood = panels.outline_plates(hood_outline, 1.0, panels.Span(-HOOD_HALF, HOOD_HALF), "zy", "y")
    body += kit.painted(hood, "yellow")
    # The 1 px plate stops 0.217 px short at the acute corner. Inset the cap
    # so its sides do not coincide with the sloping plate where they overlap.
    last_strip = hood[-1]
    cap_base = last_strip.origin[1] + last_strip.size[1]
    body.append(box(-HOOD_HALF + 0.02, cap_base, HOOD_REAR - 0.23,
                    HOOD_HALF - 0.02, hood_top(HOOD_REAR) + 0.1, HOOD_REAR, "yellow"))
    body.append(box(-HOOD_HALF, HOOD_BOTTOM, HOOD_FRONT, HOOD_HALF, 22.0, HOOD_REAR, "yellow"))

    # The owner's side photo shows a dark access panel with a front edge that leans back
    # and one raised diagonal brace from the upper front to the lower rear.
    access_outline = [(-7.0, 22.9), (2.6, 22.9), (2.6, 29.1), (-5.3, 29.1)]
    access = kit.painted(panels.outline_plates(access_outline, 0.4, panels.Span(7.07, 7.25),
                                               "zy", "z"), "yellow_dark")
    access.append(bar(access_outline[3], access_outline[1], 7.08, 7.28, 0.56, "yellow"))

    body.append(bar((-9.0, hood_top(-9.0)), (6.4, hood_top(6.4)), -5.4, 5.4, 0.15, "frame", offset=0.18))
    for zl in (-6.0, -2.0, 2.0):
        body.append(bar((zl, hood_top(zl)), (zl + 0.3, hood_top(zl + 0.3)), -5.4, 5.4, 0.1, "black", offset=0.3))
    FRONT_TOP = hood_top(HOOD_FRONT)
    # The photo shows seams along the front, bottom and rear of the door, with hinge
    # plates along the front seam and a recessed latch near the cab.
    ACCESS_FRONT, ACCESS_REAR, ACCESS_BOTTOM = -8.0, CAB_FRONT - 0.5, 22.6

    def on_hood_side(y0, y1, z0, z1, color, rise=0.06):
        return box(HOOD_HALF - 0.05, y0, z0, HOOD_HALF + rise, y1, z1, color)

    for z in (ACCESS_FRONT, ACCESS_REAR):
        access.append(on_hood_side(ACCESS_BOTTOM, hood_shoulder(z) - 0.4, z - 0.08, z + 0.08, "yellow_dark"))
    # Set the bottom seam back 0.03 px where it passes under the brace's lower end.
    access.append(on_hood_side(ACCESS_BOTTOM, ACCESS_BOTTOM + 0.16, ACCESS_FRONT, ACCESS_REAR, "yellow_dark", 0.05))
    for hy in (23.4, 27.2):
        access.append(on_hood_side(hy, hy + 1.6, ACCESS_FRONT - 0.35, ACCESS_FRONT + 0.25, "yellow_dark", 0.12))
        for by in (hy + 0.35, hy + 1.05):
            access.append(on_hood_side(by, by + 0.3, ACCESS_FRONT - 0.25, ACCESS_FRONT + 0.05, "bolt", 0.2))
    LATCH_Z, LATCH_Y = 3.4, 25.6  # the latch recess's front lower corner
    access.append(on_hood_side(LATCH_Y, LATCH_Y + 1.6, LATCH_Z, LATCH_Z + 1.6, "yellow_dark"))
    access.append(on_hood_side(LATCH_Y + 0.2, LATCH_Y + 1.4, LATCH_Z + 0.2, LATCH_Z + 0.55, "black", 0.2))
    access.append(on_hood_side(LATCH_Y + 0.6, LATCH_Y + 0.9, LATCH_Z + 1.0, LATCH_Z + 1.3, "bolt", 0.12))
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
    # EQUIPMENT_HALF_WIDTH allows, so from the seat it hides behind the post or close to it (the owner's
    # earlier request). The eye is at z 21.6 px; the posts are centered at x +-(CENTER_GAP + POST / 2), z 7.9.
    DRIVER_EYE_Z, POST_Z = 21.6, CAB_FRONT + 0.5

    def behind_post(z, half_width):
        sight = (CENTER_GAP + POST / 2) * (DRIVER_EYE_Z - z) / (DRIVER_EYE_Z - POST_Z)
        return min(sight, EQUIPMENT_HALF_WIDTH - half_width - 0.3)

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
