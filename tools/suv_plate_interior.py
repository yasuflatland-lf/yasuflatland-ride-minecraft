"""Fixed cabin surfaces and door trim from the approved interior prototype."""

from math import atan2, cos, floor, hypot, pi, sin
from typing import TYPE_CHECKING

import suv_plate_dims as D
from plate_kit import js_round

if TYPE_CHECKING:
    from suv_plate_model import SuvKit

ALLOCATION = 250
ASSEMBLIES = {
    "interior_bucket": 25,
    "interior_bench": 31,
    "interior_cage": 15,
    "interior_front_card": 6,
    "interior_rear_card": 10,
    "interior_dash": 7,
    "interior_steering": 16,
    "interior_console": 4,
}

BLACK, TRIM, RUBBER = (17, 19, 22), (38, 41, 45), (27, 29, 32)
STEEL, EDGE, RED = (140, 150, 156), (86, 93, 99), (192, 62, 41)
HIDE, PIPING, SHADOW = (73, 76, 80), (112, 114, 116), (49, 52, 56)


class Part:
    def __init__(self, kit, name):
        self.name = name
        self.assembly = "interior_" + name
        self.kit = kit.assembly(self.assembly)

    def solid(self, color):
        return self.kit.region(self.assembly + ".solid." + "_".join(map(str, color)))

    def panel(self, key, points, ink, res=3):
        paint = ink if callable(ink) else lambda p: ink
        self.kit.flat(points, paint, margin=0, region=f"interior.{self.name}.{key}", res=res)

    def shell(self, key, x0, x1, profile, inks, cap):
        a, b = ([(x, y, z) for z, y in profile] for x in (x0, x1))
        self.panel(key + "L", a, cap)
        if x1 != 0:  # The bench halves meet without a centre cap.
            self.panel(key + "R", b, cap)
        for i, ink in enumerate(inks):
            if ink is None:  # The tunnel already closes the lid.
                continue
            j = (i + 1) % len(a)
            self.panel(key + str(i), [a[i], b[i], b[j], a[j]], ink)


def stitch(d, v):
    if d > 4.18:
        return SHADOW
    if d > 3.02:
        return HIDE
    if d > 2.65:
        return PIPING if floor(v * 2) % 2 else SHADOW
    if d > 2.32 or abs(v - 1.9 * js_round(v / 1.9)) < 0.17:
        return SHADOW
    return (91, 94, 98)


def seat(kit, rear):
    k = Part(kit, "bench" if rear else "bucket")
    x, _, z = D.SEAT_PIVOTS["seat_3" if rear else "seat_1"]
    left, right = (-D.BENCH_HALF, 0) if rear else D.BUCKET_EDGES
    t = D.CUSHION_Y

    def pad(p):
        return stitch(abs(p[0] - x), p[2] - z)

    def face(p):
        return stitch(abs(p[0] - x), p[1] - t)

    k.shell("base", left, right, [(z - 5.9, 15), (z - 6.3, t - 0.55), (z - 5.6, t),
                                 (z + 2.55, t), (z + 2.55, 15)], [RUBBER, HIDE, pad, BLACK, BLACK], SHADOW)

    def front(y):
        return z + 2.55 + (y - t) * 0.18

    outer = D.BENCH_BACK_X if rear else left + 0.15
    inner = right if rear else right - 0.15

    def row(y):
        f = front(y)
        return [(outer, y, f), (inner, y, f), (inner, y, f + 2), (outer, y, f + 2)]

    rows = [t, D.WING_Y, D.BACK_TOP] if rear else [t, D.BACK_TOP]
    for i in range(1, len(rows)):
        a, b = row(rows[i - 1]), row(rows[i])
        for j, ink in enumerate([face, SHADOW, RUBBER, SHADOW]):
            if rear and (j == 1 or (i == 2 and j == 3)):
                continue
            n = (j + 1) % 4
            k.panel(f"back{i}{j}", [a[j], a[n], b[n], b[j]], ink)
    k.panel("shoulder", row(D.BACK_TOP), HIDE)
    if rear:
        # The shoulders can extend over the wheel tubs only above the shelf.
        low, high = row(D.WING_Y), row(D.BACK_TOP)
        seam = [low[0], high[0], high[3], low[3]]
        wing = [(D.WING_X, y, w) for _, y, w in seam]
        k.panel("wingEnd", wing, SHADOW)
        for i, ink in enumerate([face, HIDE, RUBBER, SHADOW]):
            j = (i + 1) % 4
            k.panel(f"wing{i}", [wing[i], wing[j], seam[j], seam[i]], ink)

    h = front(D.BACK_TOP)
    for dx in (-1.3, 1.3):
        k.solid(STEEL).box((x + dx - 0.15, D.BACK_TOP, h + 0.7), (x + dx + 0.15, 29.4, h + 1), STEEL)
    k.shell("rest", x - 2.18, x + 2.18, [(h + dz, y) for dz, y in D.HEADREST_PROFILE],
            [lambda p: PIPING if abs(p[0] - x) > 1.8 else HIDE, HIDE, HIDE, SHADOW, SHADOW, BLACK], SHADOW)


def fascia(p):
    x, y, _ = p
    d = abs(x)
    for u in (5.7, 8.9):
        a, b = x - u, y - 26.95
        r = hypot(a, b)
        if r < 1.53:
            if r > 1.25:
                return STEEL
            if abs(b - (1 if u < 7 else -1) * a) < 0.21 and b < 0.24:
                return RED
            if r > 0.88 and abs(sin(8 * atan2(b, a))) < 0.62:
                return (233, 238, 237)
            return BLACK
    for u in (-13.95, -5.1, 13.95):
        r = hypot(x - u, y - 24.25)
        if r < 1.55:
            return STEEL if r > 1.22 else BLACK if floor(y * 3) % 2 else EDGE
    if d < 3.6:
        if 24.7 < y < 28.1:
            if d > 3.15 or y < 25.1 or y > 27.75:
                return STEEL
            if abs(x + 0.7 * (y - 26)) < 0.22 or abs(y - 26.35) < 0.18:
                return (118, 176, 182)
            return (27, 53, 67)
        if 21.3 < y < 23.7:
            r = hypot(d - 2.25, y - 22.5)
            if r < 1:
                return STEEL if r > 0.6 else BLACK
        if 20 < y < 20.7 and floor(x * 1.5) % 2 == 0:
            return RED if d < 0.5 else EDGE
        return RUBBER
    if x < 0 and d < 12 and abs(y - 21.8) < 0.22:
        return BLACK
    return EDGE if 25 < y < 25.42 else TRIM


def dash(kit):
    k = Part(kit, "dash")
    k.shell("dash", *D.DASH_EDGES, D.DASH_PROFILE, [BLACK, RUBBER, fascia, BLACK], TRIM)
    k.shell("cluster", *D.CLUSTER_EDGES, D.CLUSTER_PROFILE, [RUBBER, TRIM, fascia, RUBBER], RUBBER)
    k.shell("stack", *D.STACK_EDGES, D.STACK_PROFILE, [RUBBER, TRIM, fascia, RUBBER], TRIM)
    k = Part(kit, "steering")
    x, y, z = D.STEERING_CENTRE
    k.solid(BLACK).bar(*D.STEERING_COLUMN, BLACK)

    def point(u, v):
        return (x + u, y + v, z - D.STEERING_SLOPE * v)

    rx, ry = D.STEERING_RADII
    rim = [point(rx * cos(i * pi / 8), ry * sin(i * pi / 8)) for i in range(17)]
    k.solid(RUBBER).tube(rim, D.STEERING_RIM, RUBBER)

    def spokes(p):
        u, v = abs(p[0] - x), p[1] - y
        if hypot(u, v) < 1.23:
            return TRIM
        if abs(v + 0.25) < 0.5 and u < 3.4:
            return STEEL if v < -0.45 else EDGE
        return EDGE if u < 0.45 and v < 0 else None

    k.panel("spokes", [point(u, v) for u, v in D.SPOKE_BOUNDS], spokes)


def console(kit):
    k = Part(kit, "console")

    def cups(p):
        x, _, z = p
        d = hypot(abs(x) - 1.1, z + 5)
        if d < 0.95:
            return EDGE if d > 0.65 else BLACK
        return BLACK if abs(x) < 1.6 and z < -6.5 else TRIM

    k.shell("tunnel", *D.TUNNEL_EDGES, D.TUNNEL_PROFILE, [BLACK, TRIM, cups, BLACK, BLACK], RUBBER)
    k.shell("lid", *D.LID_EDGES, D.LID_PROFILE,
            [SHADOW, lambda p: PIPING if abs(p[0]) > 2 else HIDE, SHADOW, None], SHADOW)
    k.solid(EDGE).bar(*D.SHIFTER, EDGE)
    k.solid(RUBBER).box(*D.SHIFT_KNOB, RUBBER)


def card(kit, rear, side):
    k = Part(kit, "rear_card" if rear else "front_card")
    kit.group(("door_r" if rear else "door_f") + side)
    outline = D.REAR_CARD if rear else D.FRONT_CARD
    start, end = outline[0][0], outline[-2][0]
    inner, outer = ([(x, y, z) for z, y in outline] for x in D.CARD_PLANES)

    def trim(p):
        _, y, z = p
        u = z - start
        if y > 26 or abs(y - 23.3) < 0.18:
            return EDGE
        if 23.8 < y < 25.3 and 3 < u < 7:
            return STEEL if y > 24.6 else BLACK
        d = hypot(u - 3.1, y - 17.9)
        if d < 2.12:
            if d > 1.8:
                return EDGE
            return BLACK if (floor(u * 3) + floor(y * 3)) % 2 else TRIM
        if y < 17 and u > 6 and z < end - 1:
            return EDGE if y > 16.6 else BLACK
        if 21 < y < 22.9 and u > 4 and z < end - 1:
            return HIDE if y > 22.5 else RUBBER
        return TRIM if y > 19 else RUBBER

    k.panel("trim", inner, trim)
    for i in range(len(inner)):
        j = (i + 1) % len(inner)
        k.panel(f"return{i}", [inner[i], inner[j], outer[j], outer[i]], RUBBER)
    kit.group("body")


def cage(kit):
    k = Part(kit, "cage")
    k.panel("kick", D.KICK_PANEL, TRIM, 2.5)
    b, c = D.CAGE_RAIL[-2:]
    k.solid(SHADOW).tube(D.CAGE_RAIL, 1.1, SHADOW)
    k.solid(SHADOW).bar(b, *D.CAGE_POST, SHADOW)
    k.solid(SHADOW).bar(c, *D.CAGE_BRACE, SHADOW)
    k.solid(EDGE).bar(c, *D.CAGE_DIAGONAL, EDGE)


def build(kit: "SuvKit") -> None:
    for view, side in [(kit, "l"), (kit.mirrored(), "r")]:
        seat(view, False)
        seat(view, True)
        cage(view)
        card(view, False, side)
        card(view, True, side)
    k = Part(kit, "cage")
    k.solid(SHADOW).box(*D.FRONT_CROSSBAR, SHADOW)
    k.solid(SHADOW).box(*D.REAR_CROSSBAR, SHADOW)
    k.solid(TRIM).bar(*D.REAR_MIRROR_ARM, TRIM)
    k.solid(RUBBER).box(*D.REAR_MIRROR_CASE, RUBBER)
    k.panel("mirror", D.REAR_MIRROR_FACE, EDGE, 2.5)
    dash(kit)
    console(kit)
