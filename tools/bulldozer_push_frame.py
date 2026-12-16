"""Push arms, lift supports, C-frame, tilt cylinder and lift linkage."""

import math

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
bar = kit.bar
both = kit.both
box = kit.box
disc = kit.disc
mirrored = kit.mirrored
BACK = layout.BACK
DECK = layout.DECK
HOOD_FRONT = layout.HOOD_FRONT
SIDE_FRONT = layout.SIDE_FRONT

ALLOCATION: int = 196

# Push arms: long beams from trunnions on the main frame beside the cab front, running forward
# between the hood and the tracks and sloping down to the C-frame, a ring in front of the hood
# that carries the blade's center pivot. Angle cylinders ride on the arms' front halves. Each lift
# cylinder lies along the hood side from the cab front, pinned at its rear end, and its chrome rod
# reaches forward to the top of a triangular gusset that rises from the arm, as in the owner's
# reference photos.
# The rest of the push frame is blade_rig, and each lift cylinder and rod is its own bone, so the
# drive animation can raise the blade (ADR 0138).
ARM_IN, ARM_OUT = 7.5, 9.5
C_CENTER, C_OUTER, C_INNER = HOOD_FRONT - 9.6, 9.5, 6.9
ARM_FRONT, ARM_REAR = (C_CENTER, 8.0), (2.0, 12.0)  # (z, y) centerline, low behind the track
# The raised pose, drawn by the drive animation from yasu_ride:blade (ADR 0138): blade_rig moves
# BLADE_RAISE px up and ROD_RETRACT px rearward. Each lift cylinder swings up about its rear pin by
# LIFT_SWING degrees and its rod shortens by ROD_SHORTEN px, so the rod's end follows the gusset top.
# The owner chose this visible retraction over strict kinematics.
# The generator writes none of these values: bulldozer.anim.json and tests/packs/bulldozer.test.ts
# repeat them by hand, and bulldozerModel.test.ts fails when they differ from the animation's Molang.
BLADE_RAISE = 3.0
ROD_RETRACT = 3.0
LIFT_X, LIFT_Y = (ARM_IN + ARM_OUT) / 2, 21.4  # the cylinder's axis
LIFT_PIN, LIFT_MOUTH, LIFT_ROD_END = SIDE_FRONT - 0.6, -6.0, -13.0  # z of the rear pin, the barrel mouth, and the rod's end
ROD_LENGTH = LIFT_MOUTH - LIFT_ROD_END
_raised_end = (LIFT_ROD_END + ROD_RETRACT - LIFT_PIN, BLADE_RAISE)  # the rod's end seen from the pin, raised
LIFT_SWING = round(math.degrees(math.atan2(_raised_end[1], -_raised_end[0])), 2)
ROD_SHORTEN = round(ROD_LENGTH - (math.hypot(*_raised_end) - (LIFT_PIN - LIFT_MOUTH)), 2)
assert BLADE_RAISE > 0 and 0 < ROD_SHORTEN < ROD_LENGTH
GUSSET_TOP = (-13.9, 22.2)  # (z, y) of the apex, where the rod's end sits
ANGLE_CYLINDER_BOTTOM = 12.6


def gusset_corner(far, y):
    """The point at height y on the line from GUSSET_TOP to far, both (z, y)."""
    return (GUSSET_TOP[0] + (far[0] - GUSSET_TOP[0]) * (y - GUSSET_TOP[1]) / (far[1] - GUSSET_TOP[1]), y)


ARM_THICKNESS = 4.2


def arm_center_y(z):
    return ARM_FRONT[1] + (ARM_REAR[1] - ARM_FRONT[1]) * (z - ARM_FRONT[0]) / (ARM_REAR[0] - ARM_FRONT[0])


def arm_top_y(z):
    """The y of the push arm's top surface at depth z. bar() measures the thickness across the
    sloped arm, so half of it reaches 1 / cos(slope) times as far along y."""
    slope = math.atan2(ARM_REAR[1] - ARM_FRONT[1], ARM_REAR[0] - ARM_FRONT[0])
    return arm_center_y(z) + ARM_THICKNESS / 2 / math.cos(slope)


# The owner had the slopes cut off level with the angle cylinder's underside, so no yellow hangs
# below it over the track (ADR 0151).
GUSSET_BOTTOM = gusset_corner((-19.5, 9.5), ANGLE_CYLINDER_BOTTOM)  # lower end of the sloped front face
GUSSET_REAR = gusset_corner((-10.0, 9.5), ANGLE_CYLINDER_BOTTOM)
GUSSET_THICKNESS = 0.4


def build() -> AreaCubes:
    body = []
    arms = [bar(ARM_FRONT, ARM_REAR, ARM_IN, ARM_OUT, ARM_THICKNESS, "yellow"),
            bar(ARM_FRONT, ARM_REAR, ARM_IN - 0.2, ARM_OUT + 0.2, 0.6, "yellow_dark", offset=1.6),
            *disc("x", ARM_OUT, ARM_REAR[1], ARM_REAR[0], 2.0, 0.5, "yellow_dark", STEPS_8),
            *disc("x", ARM_OUT + 0.5, ARM_REAR[1], ARM_REAR[0], 0.8, 0.3, "bolt", STEPS_8),
            box(ARM_IN - 0.2, ANGLE_CYLINDER_BOTTOM, -25.4, ARM_OUT + 0.2, 15.0, -15.6, "black"),  # angle cylinder
            box(ARM_IN + 0.4, 13.2, -30.2, ARM_OUT - 0.4, 14.4, -25.4, "chrome")]
    # Keep the former stepped front face as one thin plate, with its thickness behind that face.
    arms.append(bar(GUSSET_BOTTOM, GUSSET_TOP, ARM_IN, ARM_OUT,
                    GUSSET_THICKNESS, "yellow", offset=-GUSSET_THICKNESS / 2))
    # The side skins close the triangular space below the lift rod. Short strips keep the
    # two sloping edges within 0.2 px of their straight lines while presenting flat sides.
    for side_x0, side_x1 in ((ARM_IN - 0.4, ARM_IN), (ARM_OUT, ARM_OUT + 0.4)):
        z = GUSSET_BOTTOM[0]
        while z < GUSSET_REAR[0] - 1e-6:
            z1 = min(z + 0.4, GUSSET_REAR[0])
            mid = (z + z1) / 2
            lower = GUSSET_BOTTOM[1] + (GUSSET_REAR[1] - GUSSET_BOTTOM[1]) * (mid - GUSSET_BOTTOM[0]) / (GUSSET_REAR[0] - GUSSET_BOTTOM[0])
            edge0, edge1 = ((GUSSET_BOTTOM, GUSSET_TOP) if mid < GUSSET_TOP[0]
                            else (GUSSET_TOP, GUSSET_REAR))
            upper = edge0[1] + (edge1[1] - edge0[1]) * (mid - edge0[0]) / (edge1[0] - edge0[0])
            arms.append(box(side_x0, lower, z, side_x1, upper, z1, "yellow"))
            z = z1
    # These two rectangular plates close the rear slope and underside across the arm.
    arms.append(bar(GUSSET_TOP, GUSSET_REAR, ARM_IN, ARM_OUT, GUSSET_THICKNESS, "yellow"))
    arms.append(bar(GUSSET_REAR, GUSSET_BOTTOM, ARM_IN, ARM_OUT, GUSSET_THICKNESS, "yellow"))
    # The arm slopes down under that flat underside, so a foot of short strips fills the gap: each
    # strip stands on the arm's top at its higher rear end and rises into the plate, leaving at most
    # 0.07 px of daylight at its front end and nothing below the arm's top line (ADR 0151).
    z = GUSSET_BOTTOM[0]
    while z < GUSSET_REAR[0] - 1e-6:
        z1 = min(z + 0.4, GUSSET_REAR[0])
        arms.append(box(ARM_IN, arm_top_y(z1), z, ARM_OUT, ANGLE_CYLINDER_BOTTOM, z1, "yellow"))
        z = z1
    arms += disc("x", ARM_OUT, LIFT_Y, LIFT_ROD_END, 1.1, 0.4, "steel", STEPS_8)  # the rod's end flange
    for zb in (-17.0, -6.0, 3.6):  # yellow clamp brackets along the arms
        yb = arm_center_y(zb)
        arms.append(box(ARM_IN - 0.4, yb + 1.6, zb - 0.6, ARM_OUT + 0.4, yb + 2.6, zb + 0.6, "yellow_dark"))
    arms += [box(ARM_IN + 0.4, 10.4, -27.6, ARM_IN + 0.6, 12.2, -26.2, "steel"),  # lifting eye
             box(ARM_OUT - 0.6, 10.4, -27.6, ARM_OUT - 0.4, 12.2, -26.2, "steel"),
             box(ARM_IN + 0.4, 12.0, -27.6, ARM_OUT - 0.4, 12.2, -26.2, "steel")]
    lift_cylinder = [box(LIFT_X - 1.2, LIFT_Y - 1.5, LIFT_MOUTH, LIFT_X + 1.2, LIFT_Y + 1.5, SIDE_FRONT, "black"),  # barrel
                     box(LIFT_X - 1.3, LIFT_Y - 1.6, LIFT_MOUTH - 0.4, LIFT_X + 1.3, LIFT_Y + 1.6, LIFT_MOUTH, "frame"),
                     *disc("x", LIFT_X + 1.2, LIFT_Y, LIFT_PIN, 0.7, 0.3, "steel", STEPS_8)]  # rear pin
    lift_rod = box(LIFT_X - 0.5, LIFT_Y - 0.6, LIFT_ROD_END, LIFT_X + 0.5, LIFT_Y + 0.6, LIFT_MOUTH, "chrome")
    # The mount over the rear pin, on the cab front at deck height
    body += both([box(LIFT_X - 1.1, LIFT_Y + 1.5, LIFT_PIN - 1.0, LIFT_X + 1.1, DECK, SIDE_FRONT, "black")])
    blade_rig = both(arms)
    # The C-frame's front half circle, closed at the back by the arms
    ring = 16
    for i in range(ring):
        a0, a1 = math.pi * i / ring, math.pi * (i + 1) / ring
        r = (C_OUTER + C_INNER) / 2
        p = (r * math.cos(a0), C_CENTER - r * math.sin(a0))
        q = (r * math.cos(a1), C_CENTER - r * math.sin(a1))
        dx, dz = q[0] - p[0], q[1] - p[1]
        length = math.hypot(dx, dz) + 0.3
        cx, cz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        angle = math.degrees(math.atan2(dx, dz))
        blade_rig.append(box(cx - (C_OUTER - C_INNER) / 2, 5.8, cz - length / 2, cx + (C_OUTER - C_INNER) / 2, 10.2,
                             cz + length / 2, "yellow", [0, round(angle, 3), 0], [round(cx, 3), 8.0, round(cz, 3)]))
    blade_rig.append(box(-3.4, 5.4, BACK - 0.4, 3.4, 11.0, C_CENTER - C_INNER + 0.6, "yellow"))  # pivot block
    blade_rig += disc("y", 0.0, 11.0, C_CENTER - C_INNER - 1.2, 1.6, 0.6, "yellow_dark", STEPS_8)
    # Tilt cylinder on the right, from the C-frame to the top of the blade
    blade_rig.append(bar((C_CENTER - C_OUTER + 1.0, 10.2), (BACK + 0.4, 15.6), 3.0, 4.6, 1.8, "black"))
    return AreaCubes(
        body=body, blade_rig=blade_rig,
        lift_cylinder_r=lift_cylinder, lift_cylinder_l=[mirrored(c) for c in lift_cylinder],
        lift_rod_r=[lift_rod], lift_rod_l=[mirrored(lift_rod)],
    )
