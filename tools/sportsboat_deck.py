"""Build the sports boat deck and stern in the prototype build frame."""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import both, lerp, mirror_x, seg_dist
from sportsboat_hull_form import AFT_Z, BOW_FLOOR, FLOOR, INNER, NOSE_Z, PLATFORM, inside, section
from sportsboat_palette import C, U, deck_mat


def _solid(color):
    return lambda point: color


def _deck_at(z):
    return section(z)["D"][1]


def _liner_foot(floor, z, x):
    return (max(0, min(x, inside(floor, z) - 0.3)), floor, z)


def _gunwale_and_liner(k):
    cap_z = (-47, -40, -33.7, -27, -20, -10, 0, 10, 16, 24, 29, 38, 45, 49, 51, 52.4)

    def sides(m):
        for z0, z1 in zip(cap_z, cap_z[1:]):
            d0, d1 = section(z0)["D"], section(z1)["D"]
            i0, i1 = (lerp(INNER, z0), d0[1], z0), (lerp(INNER, z1), d1[1], z1)
            k.quad(m(d0), m(d1), m(i1), m(i0), _solid(C["blue"]))
            floor = BOW_FLOOR if z0 >= 24 else FLOOR
            k.quad(
                m(i0), m(i1), m(_liner_foot(floor, z1, i1[0])), m(_liner_foot(floor, z0, i0[0])),
                _solid(U["cockpit"]), res=2,
            )
        # Wings continue the cap beside the swim platform.
        for z0, z1 in zip(AFT_Z, AFT_Z[1:]):
            d0, d1 = section(z0)["D"], section(z1)["D"]
            x0, x1 = max(0, d0[0] - 2.4), max(0, d1[0] - 2.4)
            k.quad(m(d0), m(d1), m((x1, d1[1], d1[2])), m((x0, d0[1], d0[2])), _solid(C["blue"]))
            k.quad(
                m((x0, d0[1], d0[2])), m((x1, d1[1], d1[2])),
                m((x1, PLATFORM, d1[2])), m((x0, PLATFORM, d0[2])), _solid(C["blue"]),
            )

    both(sides)


def _nose_plate(k):
    edge = [section(z)["D"] for z in NOSE_Z]
    groove = ((3.5, 57.9), (1.9, 58.25), (1.2, 59.05), (0, 59.4))

    def nose_paint(p):
        distance = min(seg_dist(abs(p[0]), p[2], a, b) for a, b in zip(groove, groove[1:]))
        return C["groove"] if distance < 0.14 else C["blue"]

    k.flat(edge + [mirror_x(p) for p in reversed(edge)], nose_paint, res=10, bleed=0.06)


def _bow_fittings(k):
    def bow(m):
        rim = [m((lerp(INNER, z), _deck_at(z) + 0.12, z)) for z in (24.4, 29, 38, 45, 49, 51, 52.4)]
        # The rim stops at the lid outline and never crosses the lid.
        rim.append(m((5.38, _deck_at(52.55) + 0.12, 52.55)))
        k.tube(rim, 0.5, U["coaming"])
        k.bar(
            m((section(38)["D"][0] + 0.4, _deck_at(38) + 0.35, 36.8)),
            m((section(40)["D"][0] + 0.4, _deck_at(40) + 0.35, 39.4)), 0.55, 0.55, C["chrome"],
        )

    both(bow)


def _anchor_locker(k):
    # The front edge is notched around the tongue holding the nose fitting.
    half = [(3.0, 48.8), (4.4, 49.3), (5.2, 52.2), (3.35, 57.6), (0.95, 58.2), (0.8, 57.35), (0.45, 57.0)]
    lid = half + [(0, 56.9)] + [(-x, z) for x, z in reversed(half)]

    def lid_at(x, z, lift):
        return (x, _deck_at(z) + lift, z)

    def lid_paint(p):
        x, _, z = p
        cap = math.hypot(x - 3.2, z - 53.7)
        if cap < 0.7:
            return C["gray"] if cap < 0.4 else C["chrome"]
        if abs(abs(x) - 3.4) < 0.09:
            return U["coaming"]
        return deck_mat(p)

    k.flat([lid_at(x, z, 0.45) for x, z in lid], lid_paint, res=10, bleed=0.02)
    k.tube([lid_at(x, z, 0.5) for x, z in lid + [lid[0]]], 0.28, U["coaming"])
    nose = [
        (0.5 * math.cos(i / 14 * 2 * math.pi), 57.75 + 0.68 * math.sin(i / 14 * 2 * math.pi))
        for i in range(14)
    ]
    k.flat(
        [lid_at(x, z, 0.5) for x, z in nose],
        lambda p: C["white"] if math.hypot(p[0] / 0.5, (p[2] - 57.75) / 0.68) < 0.55 else C["chrome"],
        res=12, bleed=0.02,
    )


def _floors_and_platform(k):
    def teak(p):
        return C["floorLine"] if abs(math.fmod(math.fmod(p[0], 1.8) + 1.8, 1.8) - 0.9) < 0.09 else C["floor"]

    k.flat([(17.6, FLOOR, -40), (18, FLOOR, 10), (-18, FLOOR, 10), (-17.6, FLOOR, -40)], teak, res=6)
    k.flat([(5, FLOOR, 10), (5, FLOOR, 24), (-5, FLOOR, 24), (-5, FLOOR, 10)], deck_mat, res=8)
    k.flat(
        [(15, BOW_FLOOR, 24), (13.4, BOW_FLOOR, 40), (10.8, BOW_FLOOR, 45),
         (8.4, BOW_FLOOR, 47), (5.4, BOW_FLOOR, 49), (2.4, BOW_FLOOR, 51),
         (-2.4, BOW_FLOOR, 51), (-5.4, BOW_FLOOR, 49), (-8.4, BOW_FLOOR, 47),
         (-10.8, BOW_FLOOR, 45), (-13.4, BOW_FLOOR, 40), (-15, BOW_FLOOR, 24)],
        deck_mat, res=8,
    )
    k.box((-5, FLOOR, 23.6), (5, BOW_FLOOR, 24), U["cockpit"])
    k.flat(
        [(17.5, PLATFORM, -47), (17, PLATFORM, -56), (13, PLATFORM, -59.5),
         (-13, PLATFORM, -59.5), (-17, PLATFORM, -56), (-17.5, PLATFORM, -47)],
        deck_mat, res=5,
    )
    k.box((-13, 7.4, -59.6), (13, PLATFORM - 0.1, -59), C["char"])
    k.box((-17.5, 6.7, -47.4), (17.5, PLATFORM, -46.8), C["black"])
    k.box((-17, PLATFORM, -47), (17, FLOOR + 3, -45.5), U["cockpit"])


def _ring(k, x, y, z, r, d, color):
    for a in (0, math.pi / 4):
        c, sn, h = math.cos(a), math.sin(a), r * 0.92
        k.box(
            (x - h, y - h, z - d / 2 - (0.01 if a else 0)), (x + h, y + h, z + d / 2),
            color, ((c, sn, 0), (-sn, c, 0), (0, 0, 1)),
        )


def _jet_drives(k):
    for side in (-1, 1):
        def side_x(value):
            return side * value

        k.box((side_x(2.7), 3.2, -47.35), (side_x(7.1), 6.7, -47.05), C["liner"])
        k.tube(
            [(side_x(2.7), 3.2, -47.5), (side_x(2.7), 6.6, -47.5),
             (side_x(7.1), 6.6, -47.5), (side_x(7.1), 3.2, -47.5), (side_x(2.7), 3.2, -47.5)],
            0.18, C["gray"],
        )
        _ring(k, side_x(4.75), 4.8, -48.2, 1.35, 1.8, C["seam"])
        _ring(k, side_x(4.75), 4.8, -49.2, 0.95, 0.4, C["char"])
        k.box((side_x(3.1), 3.05, -49.4), (side_x(6.4), 3.65, -47.4), C["gray"])
        for y, a, b in ((6.05, 3.55, 5.95), (5.35, 3.05, 6.45), (4.6, 3.0, 6.5), (3.9, 3.1, 6.4)):
            k.bar((side_x(a), y, -50.2), (side_x(b), y, -50.2), 0.28, 0.28, C["chrome"])
            for x in (a, b):
                k.bar((side_x(x), y, -50.2), (side_x(x), y, -48.6), 0.22, 0.22, C["gray"])
        for x in (3.35, 4.75, 6.15):
            k.bar((side_x(x), 3.8, -50.25), (side_x(x), 6.1, -50.25), 0.2, 0.2, C["gray"])
        k.bar((side_x(4.75), 3.05, -49.2), (side_x(4.75), 2.45, -49.2), 0.3, 0.3, C["chrome"])
        k.tube(
            [(side_x(16.3), 7.7, -57.4), (side_x(16.3), 6.9, -57.4),
             (side_x(17.2), 6.9, -57.4), (side_x(17.2), 7.7, -57.4)], 0.28, C["chrome"],
        )


def _pylon_and_steering(k):
    def pylon(z):
        return [(-2.3, 6.7, z), (2.4, 6.7, z), (1.9, 1.4, z), (0.6, 0.8, z), (-0.6, 0.8, z), (-1.9, 1.4, z)]

    aft_face, root = pylon(-48.4), pylon(-47)
    k.flat(aft_face, _solid(C["liner"]))
    for i, p in enumerate(aft_face):
        k.quad(p, aft_face[(i + 1) % 6], root[(i + 1) % 6], root[i], _solid(C["char"]), res=2)
    _ring(k, -1.5, 5.9, -48.5, 0.6, 0.2, C["chrome"])
    _ring(k, -1.5, 5.9, -48.62, 0.34, 0.1, C["gloss"])
    k.box((-0.65, 0.9, -49.1), (0.65, 2.9, -48.4), C["char"])
    k.bar((0, 0.15, -49.4), (0, 2.75, -49.4), 0.36, 0.36, C["chrome"])
    k.bar((0, 2.55, -49.5), (4.75, 2.4, -49.5), 0.24, 0.24, C["chrome"])
    _ring(k, 0, 2.55, -49.55, 0.34, 0.3, C["gray"])
    _ring(k, 4.75, 2.4, -49.55, 0.34, 0.3, C["gray"])


def _ladder_and_molding(k):
    for y in (8.25, 7.3):
        k.bar((-2.6, y, -60.3), (2.6, y, -60.3), 0.34, 0.34, C["chrome"])
    for x in (-2.85, 2.85):
        k.box((x - 0.25, 6.9, -60.35), (x + 0.25, 8.6, -59.6), C["gray"])
        _ring(k, x, 8.0, -60.45, 0.24, 0.15, C["chrome"])
    k.tube([(-13.5, 8.9, -59.9), (13.5, 8.9, -59.9)], 0.55, C["chrome"])
    k.box((-0.6, 8.7, -60.4), (0.6, 9.7, -59.9), C["gloss"])


def build(kit):
    kit.group("deck")
    _gunwale_and_liner(kit)
    _nose_plate(kit)
    _bow_fittings(kit)
    _anchor_locker(kit)
    _floors_and_platform(kit)
    kit.group("stern")
    _jet_drives(kit)
    _pylon_and_steering(kit)
    _ladder_and_molding(kit)
