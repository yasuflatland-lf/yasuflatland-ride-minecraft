"""Standard and wide bulldozer blades (ADR 0180)."""

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
box = kit.box
disc = kit.disc
BACK = layout.BACK
BLADE_FRONT = layout.BLADE_FRONT

ALLOCATION: int = 315

BLADE_HALF = 37.05  # 1.5 times the spec's 3272 mm, at the owner's request
BLADE_TOP = 19.3  # 1261 mm, plus the spill guard in the middle


def moldboard_front(y):
    # Concave face: 4.6 px deep at mid-height, the top lip curling forward.
    t = (y - 8.5) / 10.5
    return BLADE_FRONT + 0.5 + 4.6 * (1 - t * t) if y < 19.0 else BLADE_FRONT + 0.4


GUARD = BLADE_HALF * 0.445  # the spill guard's half width


def blade_top(x):
    # A spill guard rises in the middle third with sloped shoulders.
    ax = abs(x)
    if ax <= GUARD:
        return BLADE_TOP + 1.9
    if ax <= GUARD + 3.8:
        return BLADE_TOP + 1.9 * (GUARD + 3.8 - ax) / 3.8
    return BLADE_TOP


SIDE_PLATE_THICKNESS = 0.8


def blade_cubes(half: float) -> list:
    """The blade at half width `half` px: the plate spans it, the fittings keep their size (ADR 0180)."""
    blade = []
    y = 3.0
    while y < BLADE_TOP + 1.9 - 1e-6:
        y1 = min(y + 0.75, BLADE_TOP + 1.9)
        zf = moldboard_front((y + y1) / 2)
        if y1 <= BLADE_TOP + 1e-6:
            blade.append(box(-half, y, zf, half, y1, zf + 1.0, "yellow"))
        else:
            # Spill guard rows over the middle and the sloped shoulders
            x_half = GUARD + (BLADE_TOP + 1.9 - y1) / 1.9 * 3.8
            blade.append(box(-x_half, y, zf, x_half, y1, zf + 1.0, "yellow"))
        y = y1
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
    # Side plates, leaning forward at the top like the drawing
    for sx in (1, -1):
        x0, x1 = (half - SIDE_PLATE_THICKNESS, half) if sx > 0 else (-half, -half + SIDE_PLATE_THICKNESS)
        blade.append(box(x0, 0.0, BLADE_FRONT + 0.3, x1, 3.0, BLADE_FRONT + 6.0, "yellow"))
        y = 3.0
        while y < BLADE_TOP - 1e-6:
            y1 = min(y + 0.75, BLADE_TOP)
            zf = moldboard_front((y + y1) / 2)
            # The end plates follow the curve of the moldboard, a little ahead of it.
            blade.append(box(x0, y, zf - 1.0, x1, y1, zf + 2.6 + 3.0 * (y1 / BLADE_TOP), "yellow"))
            y = y1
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
