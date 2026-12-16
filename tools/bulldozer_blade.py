"""Standard and wide bulldozer blades (ADR 0180)."""

from tool_loader import load_tool

panels = load_tool("smooth_panels")
kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
box = kit.box
disc = kit.disc
BACK = layout.BACK
BLADE_FRONT = layout.BLADE_FRONT

ALLOCATION: int = 319

BLADE_HALF = 37.05  # 1.5 times the spec's 3272 mm, at the owner's request
BLADE_TOP = 19.3  # 1261 mm, plus the spill guard in the middle


GUARD = BLADE_HALF * 0.445  # the spill guard's half width
SIDE_PLATE_THICKNESS = 0.8
LIP_Y = 18.4
LIP_Z = BLADE_FRONT + 0.4
TOLERANCE = 0.08


def moldboard_front(y):
    t = (y - 8.5) / (LIP_Y - 8.5)
    return LIP_Z + 4.7 * (1 - t * t) if y < LIP_Y else LIP_Z


def moldboard_curve(offset):
    # Split at thirds before simplification so the parabola needs six chords within tolerance.
    steps = 52
    line = []
    for third in range(3):
        heights = (3.0 + (LIP_Y - 3.0) * (third + i / steps) / 3 for i in range(steps + 1))
        segment = [(moldboard_front(y) + offset(y), y) for y in heights]
        line.extend(panels.simplify(segment, TOLERANCE)[1 if third else 0:])
    return line


def blade_cubes(half: float) -> list:
    """The blade at half width `half` px: the plate spans it, the fittings keep their size (ADR 0180)."""
    face = moldboard_curve(lambda y: 0)
    blade = kit.painted(panels.edge_plates(face, 1.0, panels.Span(-half, half), "zy"), "yellow")
    shoulder = GUARD + 3.8
    lip = [(-half, LIP_Y), (half, LIP_Y), (half, BLADE_TOP), (shoulder, BLADE_TOP),
           (GUARD, 21.2), (-GUARD, 21.2), (-shoulder, BLADE_TOP), (-half, BLADE_TOP)]
    blade += kit.painted(panels.outline_plates(lip, 0.8, panels.Span(LIP_Z, LIP_Z + 1.0), "xy", "y"), "yellow")

    # Cutting edge in five bolted segments, end bits at the corners, painted like the moldboard
    edge_cuts = [f * half for f in (-1.0, -0.794, -0.393, 0.393, 0.794, 1.0)]
    for i, (x0, x1) in enumerate(zip(edge_cuts, edge_cuts[1:])):
        x0, x1 = x0 + (0.1 if i else 0.0), x1 - (0.1 if i < 4 else 0.0)
        blade.append(box(x0, 0.0, BLADE_FRONT, x1, 3.0, BLADE_FRONT + 1.4, "yellow"))
        strip_start = -half + SIDE_PLATE_THICKNESS if i == 0 else x0
        strip_end = half - SIDE_PLATE_THICKNESS if i == 4 else x1
        blade.append(box(strip_start, 0.6, BLADE_FRONT + 1.4, strip_end, 3.0, BLADE_FRONT + 4.6, "yellow_dark"))
        n = max(2, round((x1 - x0) / 2.2))
        for k in range(n):
            bx = x0 + (k + 0.5) * (x1 - x0) / n
            blade.append(box(bx - 0.25, 1.3, BLADE_FRONT - 0.1, bx + 0.25, 1.8, BLADE_FRONT, "bolt"))
    blade.append(box(-half + SIDE_PLATE_THICKNESS, 3.0, BLADE_FRONT + 0.6,
                     half - SIDE_PLATE_THICKNESS, 3.6, BLADE_FRONT + 2.2, "yellow_dark"))
    # The upright top vertex, 1 px ahead of the lip, is the foremost point (z -38.4) that the profile's reach depends on.
    front = moldboard_curve(lambda y: -1.0) + [(LIP_Z - 1.0, BLADE_TOP)]
    rear = moldboard_curve(lambda y: 2.6 + 3.0 * y / BLADE_TOP) + [(LIP_Z + 5.6, BLADE_TOP)]
    # Bury the lower front corner in the bottom box so the corner trim cannot leave a notch.
    bottom = 2.0
    end = [*reversed(front), (front[0][0], bottom), (BLADE_FRONT + 5.5, bottom),
           (BLADE_FRONT + 5.5, 3.0), *rear]
    for sx in (1, -1):
        x0, x1 = (half - SIDE_PLATE_THICKNESS, half) if sx > 0 else (-half, -half + SIDE_PLATE_THICKNESS)
        blade.append(box(x0, 0.0, BLADE_FRONT + 0.3, x1, 3.0, BLADE_FRONT + 6.0, "yellow"))
        blade += kit.painted(panels.outline_plates(end, SIDE_PLATE_THICKNESS, panels.Span(x0, x1), "zy", "z"), "yellow")
    # Back of the moldboard: vertical ribs and two horizontal box beams
    blade.append(box(-half + 0.8, 4.0, BACK - 1.6, half - 0.8, 7.0, BACK + 1.2, "yellow"))
    # Extend below the center pivot pin so their undersides do not share a plane.
    blade.append(box(-half + 0.8, 12.9, BACK - 1.0, half - 0.8, 16.0, BACK + 0.8, "yellow"))
    rib_count = int((half - 3.6) / 5.8) + 1
    for rx in [-2.4 - 5.8 * k for k in range(rib_count)] + [2.4 + 5.8 * k for k in range(rib_count)]:
        blade.append(box(rx - 0.4, 3.6, BACK - 0.6, rx + 0.4, 18.6, BACK + 1.4, "yellow_dark"))
    # Center pivot bracket where the C-frame meets the blade
    blade.append(box(-3.0, 4.0, BACK, 3.0, 13.0, BACK + 2.4, "yellow"))
    blade += disc("y", 0.0, 13.0, BACK + 1.2, 1.4, 1.0, "yellow_dark", STEPS_8)
    return blade


def build() -> AreaCubes:
    blade = blade_cubes(BLADE_HALF)
    blade_wide = blade_cubes(2 * BLADE_HALF)  # the domain rule BULLDOZER_WIDE_BLADE doubles the half width (ADR 0180)
    return AreaCubes(blade=blade, blade_wide=blade_wide)
