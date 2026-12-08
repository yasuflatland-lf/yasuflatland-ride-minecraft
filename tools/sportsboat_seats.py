"""Seating and painted upholstery in the build frame."""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import add, cross, dot, len as length, mul, norm, sub
from sportsboat_hull_form import BOW_FLOOR, FLOOR, section
from sportsboat_palette import U, deck_mat


def quilt(u, v):
    col = math.floor(u / 0.9)
    wave = 0.27 * math.sin(v / 1.5 * 2 * math.pi + (math.pi if col % 2 else 0))
    return U["stitch"] if abs(u - (col + 0.5) * 0.9 - wave) < 0.1 else U["tan"]


def seam(a, b, line, w, h, width=0.28):
    # Measure seams in pixels so their width stays constant across panel sizes.
    for p, q in zip(line, line[1:]):
        x0, y0, x1, y1 = p[0] * w / 2, p[1] * h, q[0] * w / 2, q[1] * h
        dx, dy = x1 - x0, y1 - y0
        t = max(0, min(1, ((a * w / 2 - x0) * dx + (b * h - y0) * dy) / (dx * dx + dy * dy)))
        if math.hypot(a * w / 2 - x0 - t * dx, b * h - y0 - t * dy) < width:
            return True
    return False


# For design(a, b, w, h), a spans -1..1, b spans 0..1, and w and h are
# measured in model pixels.
def shield_back(a, b, w, h):
    shield = [(-0.5, 0.97), (0.5, 0.97), (0.46, 0.73), (0, 0.6), (-0.46, 0.73), (-0.5, 0.97)]
    posts = [[(-0.46, 0.73), (-0.5, 0.02)], [(0.46, 0.73), (0.5, 0.02)]]
    if seam(a, b, shield, w, h, 0.32) or any(seam(a, b, line, w, h, 0.24) for line in posts):
        return U["navy"]
    return quilt(a * w / 2, b * h) if abs(a) < 0.45 and b < 0.58 else U["tan"]


def aft_back(a, b, w, h):
    m = abs(a)
    if seam(m, b, [(0.66, 1), (0.34, 0.52), (0.3, 0.02)], w, h, 0.36) or seam(
        m, b, [(0, 0.52), (0.34, 0.52)], w, h, 0.3
    ):
        return U["navy"]
    return quilt(a * w / 2, b * h) if m < 0.31 and b < 0.5 else U["tan"]


# On mirrored loungers, out maps a pad's a outboard. Inner and outer are the a
# positions of the two seams at b = 0, taken from the backrest seams by posts();
# join is where they meet at b = 0.5 and run on as one seam.
def lounge_seat(out, inner, outer, join):
    def design(a, b, w, h):
        u, elbow = a * out, min(outer + 0.2, 0.9)
        inner_line = [(inner, 0), (join, 0.5), (join, 1)]
        outer_line = [(outer, 0), (elbow, 0.27), (join, 0.5)]
        if seam(u, b, inner_line, w, h) or seam(u, b, outer_line, w, h):
            return U["navy"]

        def at(line, v):
            i = next((i for i, p in enumerate(line) if p[1] >= v), -1) or 1
            x0, y0 = line[i - 1]
            x1, y1 = line[i]
            return x0 + (x1 - x0) * (v - y0) / (y1 - y0)

        return (
            quilt(a * w / 2, b * h)
            if b < 0.5 and u > at(inner_line, b) and u < at(outer_line, b)
            else U["tan"]
        )

    return design


def twin(out, join):
    return lambda a, b, w, h: U["navy"] if abs(a * out - join) * w / 2 < 0.28 else U["tan"]


# Map a distance from the centerline to -1..1 across the pad, increasing outboard.
def across(x, x0, x1):
    return (2 * x - x0 - x1) / (x1 - x0)


# The shield backrest seams reach its foot a quarter width from its center.
def posts(x, width, x0, x1):
    return [across(v, x0, x1) for v in (x - width / 4, x + width / 4)]


def plain(a, b, w, h):
    return U["tanSide"] if (1 - abs(a)) * w / 2 < 0.3 else U["tan"]


def piped(a, b, w, h):
    return (
        U["navy"] if (1 - abs(a)) * w / 2 < 0.45 or b * h < 0.45 or (1 - b) * h < 0.45 else U["tan"]
    )


def tow_hook(k, point):
    x, y, z = point
    r = 0.9
    pts = [
        (x + r * math.cos(i / 14 * 2 * math.pi), y + r * math.sin(i / 14 * 2 * math.pi), z - 1.7)
        for i in range(14)
    ]
    k.flat(
        pts,
        lambda p: U["chrome"] if math.hypot(p[0] - x, p[1] - y) / r > 0.6 else U["cockpit"],
        res=9,
        bleed=0.02,
    )


# The body hangs behind the cushion face.
def pad(k, center, across_vec, along, thick, design, side=U["tanSide"]):
    w, h = length(across_vec), length(along)
    x, y = norm(across_vec), norm(along)
    n = norm(cross(x, y))
    body = sub(center, mul(n, thick / 2))
    k.box(
        sub(body, (w / 2, h / 2, thick / 2)), add(body, (w / 2, h / 2, thick / 2)), side, (x, y, n)
    )
    face = add(center, mul(n, 0.07))

    def corner(s, t):
        return add(face, add(mul(across_vec, s), mul(along, t)))

    def paint(p):
        d = sub(p, face)
        return design(dot(d, x) / (w / 2), dot(d, y) / h + 0.5, w, h)

    k.flat(
        [corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)],
        paint,
        res=7,
        bleed=0.04,
    )


# Direction sets which way b grows along the pad: toward -z for 1 and +z for -1.
def flat_pad(k, x0, x1, z0, z1, top, thick, design, direction=1, side=U["base"]):
    pad(
        k,
        ((x0 + x1) / 2, top, (z0 + z1) / 2),
        (direction * abs(x1 - x0), 0, 0),
        (0, 0, -direction * abs(z1 - z0)),
        thick,
        design,
        side,
    )


# Upright pads face +z for direction 1 and -z for direction -1.
def back_pad(k, x, width, foot, head, thick, design, direction):
    y0, z0 = foot
    y1, z1 = head
    pad(
        k,
        (x, (y0 + y1) / 2, (z0 + z1) / 2),
        (direction * width, 0, 0),
        (0, y1 - y0, z1 - z0),
        thick,
        design,
    )


# Side pads face inboard.
def side_pad(k, side, x, z0, z1, y0, y1, thick, design):
    pad(
        k,
        (side * x, (y0 + y1) / 2, (z0 + z1) / 2),
        (0, 0, side * (z1 - z0)),
        (0, y1 - y0, 0),
        thick,
        design,
    )


# Slope is how much the side wall closes in per unit of z.
def speaker(k, side, x, y, z, slope=0):
    r = 1.7
    pts = []
    for i in range(16):
        angle = i / 16 * 2 * math.pi
        dz = r * math.cos(angle)
        pts.append((side * (x - slope * dz), y + r * math.sin(angle), z + dz))
    # All 16 edges are equal up to rounding; the first longest edge sets the
    # plate texture axes. JavaScript and Python sin/cos can differ by an ulp,
    # selecting different edges, so lift the first point by 1e-12 pixels to
    # make the closing edge longest, as in the reference.
    if slope == 0:
        pts[0] = (pts[0][0], pts[0][1] + 1e-12, pts[0][2])

    def paint(p):
        d = math.hypot(p[1] - y, p[2] - z) / r
        spoke = abs(math.sin(math.atan2(p[1] - y, p[2] - z) * 3.5)) < 0.3
        return U["chrome"] if d > 0.82 or d < 0.28 or spoke else U["cockpit"]

    k.flat(pts, paint, res=8, bleed=0.02)


def bow_loungers(k):
    bow_seat = 17.5
    for s in (-1, 1):

        def mirror(v):
            return s * v

        back_pad(k, mirror(10.1), 10.2, (bow_seat, 31), (24.2, 27.4), 1.7, shield_back, 1)
        # Wing turning forward from the outer edge of the backrest.
        pad(
            k,
            (mirror(15), (bow_seat + 23.6) / 2, 31),
            mul((mirror(-0.9), 0, -3.4), s),
            (0, 23.6 - bow_seat, 0),
            0.2,
            plain,
        )
        # The inboard seam continues over both cushions.
        join = 8.4
        flat_pad(
            k,
            mirror(4.9),
            mirror(14),
            31,
            41.4,
            bow_seat,
            1.6,
            lounge_seat(-s, *posts(10.1, 10.2, 4.9, 14), across(join, 4.9, 14)),
            -1,
        )
        flat_pad(
            k,
            mirror(4.9),
            mirror(10.6),
            41.7,
            48.4,
            bow_seat,
            1.6,
            twin(-s, across(join, 4.9, 10.6)),
            -1,
        )
        k.box((mirror(4.8), BOW_FLOOR, 29), (mirror(12.8), bow_seat - 1.5, 41.4), U["hullBlue"])
        # The hull closes in under the forward cushion, so its base is shallow.
        k.box((mirror(4.7), 14.8, 41.4), (mirror(9.4), bow_seat - 1.5, 47.8), U["hullBlue"])
        # Thin panel up the side under the coaming.
        run = [(31.5, 15.8), (38, 14.3), (45, 12.4), (49, 11)]
        for (z0, x0), (z1, x1) in zip(run, run[1:]):
            y0, y1 = bow_seat - 0.4, section((z0 + z1) / 2)["D"][1] - 0.3
            pad(
                k,
                (mirror((x0 + x1) / 2 - 0.3), (y0 + y1) / 2, (z0 + z1) / 2),
                mul((mirror(x1 - x0), 0, z1 - z0), s),
                (0, y1 - y0, 0),
                0.2,
                plain,
            )
        # Chrome grab rail just outside the coaming.
        rail = [
            (mirror(v), section(z)["D"][1] + 0.9, z)
            for v, z in [(15.5, 36), (13.9, 42.5), (12.3, 48)]
        ]
        k.tube(rail, 0.35, U["chrome"])
        for p in (rail[0], rail[2]):
            k.bar(p, sub(p, (0, 0.8, 0)), 0.35, 0.35, U["chrome"])
        speaker(k, s, 14.36, 19.6, 36, 0.23)
    # Low step with two cup holders under the nose.
    k.box((-4.4, BOW_FLOOR, 43.5), (4.4, 17, 48.2), U["hullBlue"])

    def cup_paint(p):
        cup = math.hypot(abs(p[0]) - 3, p[2] - 46)
        return U["cockpit"] if cup < 0.7 else U["chrome"] if cup < 1.0 else deck_mat(p)

    k.flat(
        [(-4.4, 17.2, 43.5), (4.4, 17.2, 43.5), (4.4, 17.2, 48.2), (-4.4, 17.2, 48.2)],
        cup_paint,
        res=8,
    )


def cockpit_seats(k):
    for s in (-1, 1):

        def mirror(v):
            return s * v

        back_pad(k, mirror(9.1), 11.6, (FLOOR + 7, -31.4), (FLOOR + 13, -33.8), 1.8, shield_back, 1)
        flat_pad(
            k,
            mirror(3.3),
            mirror(15),
            -31.4,
            -25,
            FLOOR + 7,
            1.8,
            lounge_seat(s, *posts(9.1, 11.6, 3.3, 15), across(7.9, 3.3, 15)),
            1,
        )
        k.box((mirror(3.3), FLOOR, -31.4), (mirror(15), FLOOR + 5.2, -25.4), U["cockpit"])
        end = -13 if s > 0 else -9
        flat_pad(k, mirror(9), mirror(17.2), -25, end, FLOOR + 7, 1.8, piped, 1)
        k.box((mirror(9.3), FLOOR, -25), (mirror(17), FLOOR + 5.2, end), U["cockpit"])
        side_pad(k, s, 16.2, -31, end, FLOOR + 7.3, FLOOR + 12.6, 1.3, shield_back)
        side_pad(
            k,
            s,
            17.6 if s > 0 else 17.8,
            -8,
            7,
            FLOOR + 3.5,
            FLOOR + 9,
            0.3,
            lambda a, b, w, h: (
                U["navy"] if b > 0.3 and b < 0.8 and a > -0.65 and a < 0.75 - b * 0.4 else U["tan"]
            ),
        )
        speaker(k, s, 16.9, FLOOR + 3.4, -37)
    flat_pad(k, -3.1, 3.1, -31.4, -25, FLOOR + 7, 1.8, piped, 1)
    k.box((-3.1, FLOOR, -31.4), (3.1, FLOOR + 5.2, -25.4), U["cockpit"])


def stern_loungers(k):
    for s in (-1, 1):

        def mirror(v):
            return s * v

        back_pad(k, mirror(9.4), 12, (17.2, -38.8), (24.4, -35), 2.0, aft_back, -1)
        flat_pad(
            k,
            mirror(3.5),
            mirror(15.3),
            -48.4,
            -39,
            17.2,
            1.9,
            lambda a, b, w, h: U["navy"] if (1 - abs(a)) * w / 2 < 0.7 else U["tan"],
            -1,
            U["tanSide"],
        )
        k.box((mirror(3.8), 14.2, -47), (mirror(15), 15.4, -39), U["cockpit"])
        back_pad(k, mirror(8.8), 8.4, (10.6, -47.9), (14.6, -47.9), 0.9, plain, -1)
        # Reboarding grip beside the center strip.
        grip = [
            (mirror(3), 10.4, -47.4),
            (mirror(3), 11.2, -48.6),
            (mirror(3), 14.2, -48.6),
            (mirror(3), 15, -47.4),
        ]
        k.tube(grip, 0.45, (78, 82, 92))
    # Ski tow hook.
    tow_hook(k, (0, 13.6, -47.15))


def bucket_seats(k):
    for x, z in [(9.8, 3.2), (-10.5, -1.9)]:
        foot = [
            (
                x + 2.1 * math.cos(i / 16 * 2 * math.pi),
                FLOOR + 0.45,
                z + 2.1 * math.sin(i / 16 * 2 * math.pi),
            )
            for i in range(16)
        ]
        k.flat(
            foot,
            lambda p: U["chrome"] if math.hypot(p[0] - x, p[2] - z) > 1.5 else (150, 156, 166),
            res=7,
            thick=0.45,
            bleed=0.02,
        )
        k.box((x - 0.7, FLOOR, z - 0.7), (x + 0.7, FLOOR + 4, z + 0.7), U["chrome"])
        # Navy base, tan center, raised side bolsters.
        k.box((x - 4, FLOOR + 3.9, z - 3.2), (x + 4, FLOOR + 6, z + 3.6), U["base"])
        flat_pad(k, x - 2.7, x + 2.7, z - 3, z + 3.7, FLOOR + 6.9, 0.9, plain, 1, U["base"])
        for s in (-1, 1):
            flat_pad(
                k, x + s * 2.8, x + s * 4.2, z - 3.2, z + 3.4, FLOOR + 7.7, 1.8, plain, 1, U["base"]
            )
        # One tall backrest leans aft, with a painted shield headrest and narrow side wings.
        back_pad(k, x, 5.8, (FLOOR + 7, z - 3), (FLOOR + 16.6, z - 5.35), 1.6, shield_back, 1)
        for s in (-1, 1):

            def wing(a, b, w, h):
                return U["navy"] if a * s * w / 2 > w / 2 - 0.35 else U["tan"]

            back_pad(k, x + s * 3.5, 1.4, (FLOOR + 7, z - 2.5), (FLOOR + 15, z - 4.5), 1.5, wing, 1)
            # Armrest, tan over navy.
            k.box(
                (x + s * 4.5 - 0.6, FLOOR + 10.4, z - 3.6),
                (x + s * 4.5 + 0.6, FLOOR + 11.3, z + 0.8),
                U["tan"],
            )
            k.box(
                (x + s * 4.5 - 0.5, FLOOR + 9.9, z - 3.6),
                (x + s * 4.5 + 0.5, FLOOR + 10.4, z + 0.4),
                U["navy"],
            )


def build(kit):
    kit.group("seats")
    bow_loungers(kit)
    cockpit_seats(kit)
    stern_loungers(kit)
    bucket_seats(kit)
