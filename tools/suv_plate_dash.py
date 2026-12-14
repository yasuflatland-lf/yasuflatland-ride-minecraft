from copy import copy
from math import exp, hypot, sqrt

from plate_marks import Face, Line, Mark, Rect, Ring, painter
from suv_plate_cockpit import DASH_FACE, DASH_FACE_Z, START_BUTTON
from suv_plate_dims import DASH_EDGES, DASH_PROFILE
from suv_plate_interior_kit import BLACK, RED, RUBBER, STEEL, TRIM

ALLOCATION = 18
ASSEMBLIES = {"interior_dash": 2}

DENSITY = 10
VENT_X, VENT_Y = 14.2, 24.3
VENT_INNER, VENT_OUTER = 1.25, 1.55
LID = Rect(-12.3, 20.15, -7.0, 22.7, 0.28)
GRIP = Rect(-12.0, 23.64, -7.4, 24.10)
FRONT = Face((0, 0, DASH_FACE_Z), (1, 0, 0), (0, 1, 0))


def shade(colour, amount):
    return tuple(round(channel + amount) for channel in colour)


def _plate(kit, key, points, paint, *, density=DENSITY, thick=0.12):
    kit.flat(
        points, paint, region=f"interior.dash.{key}", res=density,
        margin=0, bleed=0, thick=thick, samples=4 if density == DENSITY else 1,
    )


def _vent_well(x):
    well = Ring(x, VENT_Y, 0, VENT_OUTER)
    marks = []
    for offset in (-0.95, -0.57, -0.19, 0.19, 0.57, 0.95):
        v = VENT_Y + offset
        half = sqrt(1.37**2 - offset**2)
        marks.extend((
            Mark(Rect(x - half, v - 0.15, x + half, v + 0.07), (8, 10, 12)),
            Mark(Rect(x - half, v - 0.055, x + half, v + 0.07), (40, 44, 49)),
            Mark(Rect(x - half, v + 0.025, x + half, v + 0.09), (97, 105, 112)),
        ))
    marks.extend((
        Mark(Ring(x, VENT_Y, 0, 0.30), BLACK),
        Mark(Ring(x, VENT_Y + 0.025, 0, 0.21), STEEL),
        Mark(Line((x - 0.08, VENT_Y + 0.10), (x + 0.08, VENT_Y + 0.10), 0.07), (194, 200, 203)),
        Mark(Ring(x, VENT_Y, 1.37, VENT_OUTER), (23, 25, 28)),
    ))
    return well, painter(FRONT, (12, 14, 17), marks)


def _face_paint():
    start_x = (START_BUTTON.x0 + START_BUTTON.x1) / 2
    start_y = (START_BUTTON.y0 + START_BUTTON.y1) / 2
    button = painter(FRONT, None, (
        Mark(Ring(start_x, start_y, 0, 0.85), BLACK),
        Mark(Ring(start_x, start_y, 0.67, 0.85), STEEL),
        Mark(Ring(start_x, start_y, 0.73, 0.84, 15, 155), (190, 196, 200)),
        Mark(Ring(start_x, start_y, 0.31, 0.43, 128, 284), (202, 166, 160)),
        Mark(Line((start_x, start_y + 0.20), (start_x, start_y + 0.49), 0.12), (202, 166, 160)),
    ))
    seam_y = 24.9
    seam_start = -VENT_X + VENT_OUTER + 0.12
    seam_end = -6.55
    stitches = tuple(
        Mark(Rect(x, seam_y - 0.075, min(x + 0.22, seam_end), seam_y + 0.075, 0.04), RED)
        for x in (seam_start + i * 0.34 for i in range(18)) if x < seam_end
    )
    passenger = painter(FRONT, None, (
        Mark(Rect(LID.u0 - 0.10, LID.v0 - 0.09, LID.u1 + 0.10, LID.v1 + 0.09, 0.34), (24, 26, 29)),
        Mark(LID, (32, 35, 39)),
        Mark(Rect(GRIP.u0 - 0.13, GRIP.v0 - 0.22, GRIP.u1 + 0.10, GRIP.v1 - 0.03, 0.17), (28, 30, 33)),
        Mark(Line((seam_start, seam_y), (seam_end, seam_y), 0.19), (32, 32, 35)),
        *stitches,
    ))
    vents = [_vent_well(x) for x in (-VENT_X, VENT_X)]

    def paint(p):
        x, y, _ = p
        for well, ink in vents:
            if well.contains(x, y):
                return ink(p)
        if -12.65 <= x < -6.4:
            detail = passenger(p)
            if detail is not None:
                return detail
        if START_BUTTON.x0 <= x <= START_BUTTON.x1 and START_BUTTON.y0 <= y <= START_BUTTON.y1:
            detail = button(p)
            if detail is not None:
                return detail
        height = (y - DASH_FACE.y0) / (DASH_FACE.y1 - DASH_FACE.y0)
        band = max(0, min(1, (20.15 - y) / 0.22))
        return shade(TRIM, 18 * height - 8 - 8 * band)

    return paint


def _pad_paint(p):
    _, _, z = p
    # Broad padding roll with a narrow sewn groove near the windscreen edge.
    crown = exp(-((z + 16.75) / 0.93)**2)
    seam = exp(-((z + 17.63) / 0.09)**2)
    return shade(TRIM, 11 + 11 * crown - 13 * seam)


def _shell(kit):
    left, right = ([(x, y, z) for z, y in DASH_PROFILE] for x in DASH_EDGES)
    _plate(kit, "dashL", left, lambda _: TRIM, density=3)
    _plate(kit, "dashR", right, lambda _: TRIM, density=3)
    for i, (paint, density) in enumerate((
        (lambda _: BLACK, 3), (_pad_paint, DENSITY), (_face_paint(), DENSITY), (lambda _: BLACK, 3),
    )):
        j = (i + 1) % len(left)
        _plate(kit, f"dash{i}", [left[i], right[i], right[j], left[j]], paint, density=density)


def _vent_rims(kit):
    face = FRONT._replace(origin=(0, 0, DASH_FACE_Z + 0.22))
    rim = Ring(VENT_X, VENT_Y, VENT_INNER, VENT_OUTER)

    def paint(p):
        x, y = face.local(p)
        if not rim.contains(x, y):
            return None
        r = hypot(x - VENT_X, y - VENT_Y)
        bevel = max(0, 1 - abs(r - 1.44) / 0.18)
        return shade(STEEL, 66 * bevel - 49 + 23 * (y - VENT_Y) / VENT_OUTER)

    points = face.quad(VENT_X - VENT_OUTER, VENT_Y - VENT_OUTER, VENT_X + VENT_OUTER, VENT_Y + VENT_OUTER)
    for view in (kit, kit.mirrored()):
        _plate(view, "vent_rim", points, paint)


def _glovebox(kit):
    face = FRONT._replace(origin=(0, 0, DASH_FACE_Z + 0.19))
    paint = painter(face, (29, 31, 35), (
        Mark(LID, (55, 58, 63)),
        Mark(Rect(-12.23, 20.22, -7.07, 22.60, 0.24), (48, 51, 56)),
        Mark(Rect(-10.46, 21.80, -8.84, 22.35, 0.13), BLACK),
        Mark(Rect(-10.16, 22.03, -9.14, 22.20, 0.06), STEEL),
    ))
    _plate(kit, "glovebox", face.quad(*LID[:4]), paint, thick=0.24)


def _grab_bar(kit):
    bar_front = DASH_FACE_Z + 0.56
    kit.region("interior.dash.grab_posts")
    for x in (GRIP.u0 + 0.08, GRIP.u1 - 0.52):
        kit.box((x, 23.69, DASH_FACE_Z + 0.07), (x + 0.44, 24.02, bar_front - 0.12), BLACK)
    kit.region("interior.dash.grab_core").box(
        (GRIP.u0, GRIP.v0, DASH_FACE_Z + 0.34),
        (GRIP.u1, GRIP.v1, bar_front),
        RUBBER,
    )
    face = FRONT._replace(origin=(0, 0, bar_front + 0.02))
    highlight = painter(face, None, (Mark(Rect(GRIP.u0, 23.96, GRIP.u1, 24.06), (72, 76, 80)),))

    def paint(p):
        x, y, _ = p
        grain = (int(x * 90) ^ int(y * 137)) % 9 - 4
        return shade(highlight(p) or RUBBER, grain + 13 * (y - GRIP.v0))

    # The textured face sits just ahead of the solid bar to avoid coplanar UV faces.
    _plate(kit, "grab_bar", face.quad(*GRIP[:4]), paint, thick=0.02)


def build(kit) -> None:
    kit = copy(kit)
    _shell(kit.assembly("interior_dash"))
    kit.assembly("")
    _vent_rims(kit)
    _glovebox(kit)
    _grab_bar(kit)
