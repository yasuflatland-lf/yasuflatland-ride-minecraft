"""Shared bulldozer dimensions and profiles in pixels."""

import math

# Overall extents (spec, converted at 15.1 px per meter)
LENGTH_HALF = 37.8  # 5000 mm with the blade
TRACK_IN, TRACK_OUT = 9.8, 18.8  # 1890 mm gauge, 600 mm shoes, 2490 mm overall
CAB_HALF = 12.6
CAB_FLOOR, CAB_SILL, CAB_ROOF, CAB_TOP = 25.0, 23.9, 45.3, 46.6  # roof top 3085 mm
CAB_FRONT, CAB_REAR = 7.4, 32.3
POST = 0.9
CENTER_GAP = 2.86  # half the gap between the two center posts of the windshield
CONSOLE_TOP = 34.2
HOOD_FRONT = -13.3
BLADE_FRONT = -LENGTH_HALF
BACK = BLADE_FRONT + 6.6

# Wheel centers (z, y) and the track's outer radius around each, traced from the side view.
FRONT_IDLER = (-13.5, 5.6, 3.2, 5.6)
SPROCKET = (21.5, 15.8, 4.3, 6.7)
REAR_IDLER = (30.4, 5.6, 3.2, 5.6)


def hull(points):
    pts = sorted(set(points))

    def turn(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and turn(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and turn(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]  # counterclockwise in (z, y)


loop_points = []
for cz, cy, _, r in (FRONT_IDLER, SPROCKET, REAR_IDLER):
    for i in range(96):
        a = 2 * math.pi * i / 96
        loop_points.append((round(cz + r * math.cos(a), 4), round(cy + r * math.sin(a), 4)))
LOOP = hull(loop_points)


def loop_top(z):
    best = None
    for (az, ay), (bz, by) in zip(LOOP, LOOP[1:] + LOOP[:1]):
        if min(az, bz) <= z <= max(az, bz) and az != bz:
            y = ay + (by - ay) * (z - az) / (bz - az)
            best = y if best is None else max(best, y)
    return best


DECK, BELT_LINE = 24.5, 32.5
DOOR_REAR, DOOR_DIAGONAL = 16.2, ((13.2, DECK), (16.2, BELT_LINE))  # (z, y) from the side view
# The side bodies start at the cab front: the owner had the step ahead of it cut away, so the lift
# cylinders reach back to the cab front.
SIDE_FRONT = CAB_FRONT
WIN_TOP = 44.7
# Seen from above the cab is a trapezoid: one pane on each side runs from the center post back to
# the door's front pillar, with no corner post between (the owner's request).
# The cut runs back to the door's rear post at about 45 degrees, so the whole door is the angled pane
# (the owner's top-view drawing).
CHAMFER_X, CHAMFER_Z = CENTER_GAP + POST, DOOR_REAR - POST
DOOR_FRONT = CHAMFER_Z  # the door wraps round the corner: the angled pane is part of it
B_PILLAR = (DOOR_REAR, DOOR_REAR + 0.5)
REAR_WIN_Z = (B_PILLAR[1], 29.4)


def floor_half(z):
    if z >= CHAMFER_Z:
        return CAB_HALF - 1.0
    return CHAMFER_X + (CAB_HALF - 1.0 - CHAMFER_X) * (z - CAB_FRONT) / (CHAMFER_Z - CAB_FRONT)
