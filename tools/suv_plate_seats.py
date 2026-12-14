from math import floor

import suv_plate_dims as D
from plate_kit import js_round
from suv_plate_interior_kit import BLACK, HIDE, PIPING, RUBBER, SHADOW, STEEL, Part

ALLOCATION = 98
ASSEMBLIES = {"interior_bucket": 23, "interior_bench": 29}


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


def build_side(kit) -> None:
    seat(kit, False)
    seat(kit, True)


def build(kit) -> None:
    build_side(kit)
    build_side(kit.mirrored())
