from math import atan2, cos, hypot, pi, sin, tan

import suv_plate_dims as D
from plate_kit import add, cross, length, mul, norm, sub
from plate_marks import Face, Line, Mark, Rect, Ring, painter
from suv_plate_interior_kit import BLACK, EDGE, RUBBER, SHADOW, STEEL, TRIM, Part

ALLOCATION = 28
ASSEMBLIES = {"interior_steering": 24}

LIGHT = (230, 236, 236)
THREAD = (138, 103, 68)
STITCHES = 64
UP = norm((0, 1, -D.STEERING_SLOPE))
NORMAL = cross((1, 0, 0), UP)
WHEEL = Face(D.STEERING_CENTRE, (1, 0, 0), UP)
RX, RY = D.STEERING_RADII[0], D.STEERING_RADII[1] / UP[1]


def _geometry_trig(value):
    # Libm trig can differ by an ulp across platforms. With correctly rounded IEEE
    # arithmetic and sqrt, rounding the trig results keeps the cube records identical.
    return round(value, 12)


def rim(k):
    step = pi / D.STEERING_SEGMENTS
    # Extend chords to the outer corners. Stagger the depth at overlapping joints.
    half = D.STEERING_RIM / 2
    points = [WHEEL.at(RX * _geometry_trig(cos(2 * i * step)), RY * _geometry_trig(sin(2 * i * step)))
              for i in range(D.STEERING_SEGMENTS + 1)]
    for i, (a, b) in enumerate(zip(points, points[1:])):
        centre = mul(add(a, b), 0.5)
        tangent = norm(sub(b, a))
        axes = (cross(tangent, NORMAL), tangent, NORMAL)
        extent = (half, length(sub(b, a)) / 2 + half * _geometry_trig(tan(step)) + 0.005,
                  D.STEERING_DEPTH / 2 + 0.02 * (i % 2))
        k.solid(RUBBER).box(sub(centre, extent), add(centre, extent), RUBBER, axes)

    face = WHEEL._replace(origin=add(WHEEL.origin, mul(NORMAL, D.STEERING_DEPTH / 2 + 0.06)))

    def leather(p):
        u, v = face.local(p)
        r = hypot(u, v * RX / RY) - RX
        if not -0.21 <= r <= 0.18:
            return None
        if -0.17 <= r <= -0.09 and (atan2(v * RX / RY, u) * STITCHES / (2 * pi)) % 1 < 2 / 3:
            return THREAD
        return SHADOW if -0.04 < r < 0.11 else TRIM

    edge = max(RX, RY) + half
    k.kit.flat(face.quad(-edge, -edge, edge, edge), leather, axis=face.u, margin=0, thick=0.04,
               region="interior.steering.stitches", res=16, samples=4)


def controls(side):
    def pad(a, b, bottom, top, colour):
        return Mark(Rect(side * a, bottom, side * b, top, 0.16), colour)

    marks = [
        pad(0.7, 3.36, -0.78, 0.35, RUBBER),
        pad(0.86, 3.15, -0.68, 0.3, STEEL),
        pad(0.93, 3.06, -0.59, 0.22, BLACK),
        pad(1.2, 1.84, -0.5, 0.14, SHADOW),
        pad(1.94, 2.95, -0.5, 0.14, TRIM),
        Mark(Line((side * 1.37, -0.18), (side * 1.67, -0.18), 0.12), LIGHT),
    ]
    if side < 0:
        marks.append(Mark(Line((-1.52, -0.33), (-1.52, -0.03), 0.12), LIGHT))
    for direction in (-1, 1):
        x = side * 2.45 + direction * 0.32
        for dy in (-0.16, 0.16):
            marks.append(Mark(Line((x, -0.18), (x - direction * 0.14, -0.18 + dy), 0.1), LIGHT))
    return marks


def build(kit) -> None:
    k = Part(kit, "steering")
    k.solid(BLACK).bar(*D.STEERING_COLUMN, BLACK)
    rim(k)
    marks = []
    for width, colour in ((0.43, BLACK), (0.27, STEEL)):
        for side in (-1, 1):
            marks.append(Mark(Line((side * 0.87, -0.5), (side * 0.48, -3.04), width), colour))
        marks.append(Mark(Line((-0.48, -3.04), (0.48, -3.04), width), colour))
    for side in (-1, 1):
        marks.extend(controls(side))
    for inset, colour in ((0, BLACK), (0.08, EDGE), (0.17, TRIM), (0.29, RUBBER)):
        marks.append(Mark(Ring(0, 0, 0, D.STEERING_HUB - inset), colour))
    k.kit.flat(WHEEL.quad(*D.SPOKE_BOUNDS), painter(WHEEL, None, marks),
               region="interior.steering.spokes", axis=WHEEL.u, margin=0, res=10, samples=3)
