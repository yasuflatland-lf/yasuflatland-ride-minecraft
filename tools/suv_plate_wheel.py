"""Front-left wheel and tyre on the wheel_fl bone.

A 24-sided tread ring (tangent at the frozen tyre radius) and a 24-sided outer shoulder carry the tread
blocks in their texture; one sidewall plate carries the shoulder lugs, the beadlock ring and its bolts; the
five split spokes, hub and lug nuts are one alpha-cut plate recessed behind it, in front of a 12-sided barrel
and a back plate with the brake rotor. Every tread plate paints the same local pattern, so all 24 share one
texture region (as do the shoulders).
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import suv_plate_dims as dims
import suv_plate_palette as P
from suv_plate_shape import PI, atan2a, dir24, hash2

CX = dims.TYRE_CENTRE_X  # visible tyre centre plane (the bone stays at the frozen pivot x -16.9)
_, CY, CZ = dims.WHEEL_CENTRES["wheel_fl"]
OUT = -1  # outboard is -x
R = dims.TYRE_R  # 9.17
HALF = dims.TYRE_HALF_WIDTH  # half the tyre section width (6.6)
TREAD = 2.2  # half width of the tread face; the shoulders turn down from here
SHOULDER_DROP = 0.97  # radial drop over a shoulder
SIDEWALL_R = 8.25
BEAD_R = 5.25  # beadlock ring outer radius (04_side_left: about 0.56 of the tyre diameter)
LIP_R = 4.35  # wheel opening inside the beadlock ring
SPOKE_OFF = dims.SPOKE_OFFSET  # spoke face, outboard offset from the centre plane
BACK_OFF = 0.3
RES = 3  # the wheel is seen close in 03_cu_wheel_front_a and 12_cu_wheel_front_b
TWO_PI = 2 * PI


def at(off, r, direction):
    """Point at outboard offset `off`, radius r, direction (cos, sin) in the z-y plane."""
    c, s = direction
    return (CX + OUT * off, CY + r * s, CZ + r * c)


S5 = math.sqrt(5)
# Directions of the five spokes: up, then every 72 degrees.
C72 = (S5 - 1) / 4
S72 = math.sqrt(10 + 2 * S5) / 4
C144 = -(S5 + 1) / 4
S144 = math.sqrt(10 - 2 * S5) / 4
SPOKES = ((0, 1), (-S72, C72), (-S144, C144), (S144, C144), (S72, C72))
SPOKE_ANGLES = tuple(atan2a(s, c) for c, s in SPOKES)


def wrap(d):
    return d - TWO_PI * math.floor((d + PI) / TWO_PI)


def local(p):
    dz = p[2] - CZ
    dy = p[1] - CY
    return dz, dy, math.hypot(dz, dy), (p[0] - CX) * OUT


def facet_fraction(k, dz, dy):
    """Fraction (0..1) of the way round facet k, from the point's direction (chord projection)."""
    c0, s0 = dir24(k)
    c1, s1 = dir24(k + 1)
    r = math.hypot(dz, dy)
    ez = c1 - c0
    ey = s1 - s0
    f = ((dz / r - c0) * ez + (dy / r - s0) * ey) / (ez * ez + ey * ey)
    return 0 if f < 0 else 1 if f > 1 else f


def tread_colour(a, f):
    """Tread blocks in four rows across the face, staggered; two blocks per facet in the shoulder rows.

    `a` is the outboard offset (-HALF..HALF), `f` the fraction round the facet.
    """
    def shoulder_row(g):
        return (0.06 < g < 0.42) or (0.56 < g < 0.92)

    def middle(g):
        return 0.12 < g < 0.82

    if a > 1.3:
        return P.TYRE if shoulder_row(f) else P.TYRE_DEEP
    if a < -1.3:
        return P.TYRE if shoulder_row((f + 0.25) % 1) else P.TYRE_DEEP
    if 0.08 < a < 1.12:
        return P.TYRE if middle(f) else P.TYRE_DEEP
    if -0.12 > a > -1.12:
        return P.TYRE if middle((f + 0.5) % 1) else P.TYRE_DEEP
    return P.TYRE_DEEP


def tread_paint(k):
    def paint(p):
        dz, dy, _, off = local(p)
        return tread_colour(off, facet_fraction(k, dz, dy))

    return paint


def shoulder_paint(k, side):
    """Shoulders continue the shoulder rows of blocks down to the sidewall."""
    def paint(p):
        dz, dy, _, _ = local(p)
        return tread_colour(side * 2.5, facet_fraction(k, dz, dy))

    return paint


def sidewall_paint(p):
    dz, dy, r, _ = local(p)
    if r < LIP_R:
        return None
    phi = atan2a(dy, dz)
    if r < BEAD_R:
        # Beadlock ring with 24 bolts.
        j = math.floor(wrap(phi) / (PI / 12) + 0.5)
        bc, bs = dir24(j)
        br = (BEAD_R + LIP_R) / 2
        if math.hypot(dz - br * bc, dy - br * bs) < 0.19:
            return P.BOLT
        return P.RIM_DARK if r > BEAD_R - 0.12 or r < LIP_R + 0.12 else P.BEADLOCK
    if r > 7.45:
        # Shoulder lugs end on the sidewall at two lengths, following the shoulder blocks.
        k = math.floor((wrap(phi) + TWO_PI) / (PI / 12)) % 24
        f = facet_fraction(k, dz, dy)
        lug = (0.06 < f < 0.42) or (0.56 < f < 0.92)
        reach = 7.45 if f < 0.5 else 7.8
        return P.TYRE if lug and r > reach else P.TYRE_DEEP
    if 5.55 < r < 5.8:
        return P.TYRE_HI  # rim protector ridge
    return P.TYRE


def face_paint(p):
    """Five split spokes: each leaves the hub as one bar and splits into two blades towards the rim, swept a
    little; a machined face with one dark edge."""
    dz, dy, r, _ = local(p)
    if r > LIP_R + 0.07:
        return P.RIM_DARK
    if r < 0.5:
        return P.RIM if r < 0.3 else P.HUB  # plain centre cap, no emblem
    if r < 1.3:
        for c, s in SPOKES:
            if math.hypot(dz + 0.9 * s, dy - 0.9 * c) < 0.22:
                return P.RIM_HI  # nuts between the spokes
        return P.RIM_DARK if r > 1.15 else P.HUB
    phi = atan2a(dy, dz)
    t = min(1, (r - 1.3) / (LIP_R - 1.3))
    sweep = 0.22 * t
    width = 0.5 + 0.3 * t  # half width of the spoke envelope, px
    notch = 0.06 + (0.3 * (t - 0.3)) / 0.7 if t > 0.3 else 0  # the split between the two blades
    for a in SPOKE_ANGLES:
        lateral = r * wrap(phi - a - sweep)
        if lateral <= -width or lateral >= width:
            continue
        if -notch < lateral < notch:
            return None
        return P.RIM_DARK if lateral > width - 0.26 else P.RIM
    return None


def inner_paint(p):
    dz, dy, r, _ = local(p)
    if r > BEAD_R:
        return P.TYRE
    if r > LIP_R:
        return (100, 102, 106)
    if r < 1.5:
        return P.HUB if r < 1.1 else P.TYRE_HI
    phi = atan2a(dy, dz)
    for a in SPOKE_ANGLES:
        if abs(r * wrap(phi - a)) < 0.65:
            return P.RIM_DARK
    return (132, 135, 139)


def back_paint(p):
    dz, dy, r, _ = local(p)
    if r < 0.9:
        return P.HUB
    if dz < -0.9 and dy > 1.6 and 2.4 < r < 4.0:
        return P.RIM_DEEP  # caliper
    if 2.2 < r < 3.95:
        return (52, 52, 54) if hash2(math.floor(r * 6), 3) < 0.5 else (46, 46, 48)
    return P.RIM_DEEP


def solid(colour):
    return lambda p: colour


def ring(off, r):
    return [at(off, r, dir24(k)) for k in range(24)]


def shoulder(kit, k, side):
    """Shoulder plate k on one side (+1 outboard, -1 inboard): a rectangle hung from the tread facet's edge, so
    its edges run along the texel grid (a trapezoid's slanted edges would stair-step on the silhouette)."""
    a = dir24(k)
    b = dir24(k + 1)
    mz = a[0] + b[0]
    my = a[1] + b[1]
    ml = math.hypot(mz, my)
    drop = (OUT * side * (HALF - TREAD), (-SHOULDER_DROP * my) / ml, (-SHOULDER_DROP * mz) / ml)
    p0 = at(side * TREAD, R, a)
    p1 = at(side * TREAD, R, b)

    def q(p):
        return (p[0] + drop[0], p[1] + drop[1], p[2] + drop[2])

    kit.flat([p0, q(p0), q(p1), p1], shoulder_paint(k, side), res=RES,
             region="wheel.shoulder" if side > 0 else "wheel.shoulder_in")


def build_wheel(kit):
    kit.group("wheel_fl")
    kit.pass_("fixed")
    for k in range(24):
        a = dir24(k)
        b = dir24(k + 1)
        kit.flat([at(-TREAD, R, a), at(TREAD, R, a), at(TREAD, R, b), at(-TREAD, R, b)], tread_paint(k),
                 res=RES, region="wheel.tread")
        shoulder(kit, k, 1)
        shoulder(kit, k, -1)
    kit.flat(ring(HALF, SIDEWALL_R), sidewall_paint, res=RES, region="wheel.sidewall")
    kit.flat(ring(-HALF, SIDEWALL_R), inner_paint, res=2.5, region="wheel.inner")
    # Barrel inside the beadlock ring, 12 sides, from the ring back to the rotor plate.
    for k in range(0, 24, 2):
        a = dir24(k)
        b = dir24(k + 2)
        r = LIP_R + 0.05
        kit.flat([at(HALF - 0.05, r, a), at(BACK_OFF, r, a), at(BACK_OFF, r, b), at(HALF - 0.05, r, b)],
                 solid(P.RIM_DARK), res=2.5, region="wheel.barrel")
    # The thin blades need 4 texels per px to stay unbroken (the fixed-pass target is 2.5).
    kit.flat(ring(SPOKE_OFF, LIP_R + 0.07), face_paint, res=4, region="wheel.face")
    kit.flat(ring(BACK_OFF, LIP_R + 0.07), back_paint, res=2.5, region="wheel.back")
