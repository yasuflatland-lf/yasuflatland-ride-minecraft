"""Plate-built scooter wheels, leading-link suspension and brake pedal."""

import math
from collections import defaultdict
from functools import cache

from tool_loader import load_tool

dims = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
plates = load_tool("plate_kit")
adapter = load_tool("scooter_plates")
M = atlas.Material

ALLOCATION: int = 420
ASSEMBLIES: dict[str, int] = {
    "running_wheel_front": 160,
    "running_wheel_rear": 160,
    "running_fork": 28,
    "running_spring": 59,
    "running_pedal": 3,
}

TYRE_FACETS = 24
REAR_WHEEL_SCALE = 0.96
WALL_RADIUS = 3.71
NUT_CENTRES = tuple(
    (0.82 * math.cos(a), 0.82 * math.sin(a)) for a in (math.pi / 4 + i * math.pi / 2 for i in range(4))
)
SCREW_AXES = tuple((math.cos(i * math.tau / 6), math.sin(i * math.tau / 6)) for i in range(6))
CHROME = (170, 183, 190)
NUT_FACE = (237, 242, 244)
WASHER = (113, 125, 130)
SHADOW = (70, 79, 81)
SCREW = (101, 110, 115)
LINK = (
    (-11.45, 3.65),
    (-11.04, 3.75),
    (-10.99, 4.13),
    (-13.45, 6.03),
    (-13.85, 6.02),
    (-14.02, 5.69),
    (-13.77, 5.32),
    (-11.82, 3.73),
)
LEG = (
    (-11.47, 8.55),
    (-12.15, 8.55),
    (-12.53, 7.5),
    (-13.45, 5.2),
    (-13.37, 5.32),
    (-13.03, 5.03),
    (-12.67, 5.37),
    (-11.95, 7.3),
)


def _blend(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def _hex(y, z):
    return max(abs(y), abs(0.5 * y + 0.8660254 * z), abs(0.5 * y - 0.8660254 * z))


def _disc_color(y, z, exposed):
    r = math.hypot(y, z)
    if r > 3:
        return _blend((230, 228, 221), (193, 192, 185), max(0, min(1, (r - 3.53) / 0.18)))
    if r > 2.91:
        return (55, 59, 57)
    if r > 2.72:
        if not exposed:
            return (219, 220, 212)
        return _blend((241, 243, 236), (255, 255, 251), (r - 2.72) / 0.19)
    if r > 2.65:
        return CHROME if exposed else (55, 59, 57)
    if r > 2.20:
        for c, s in SCREW_AXES:
            radial, tangent = z * c + y * s - 2.43, y * c - z * s
            if math.hypot(radial, tangent) < 0.19:
                return SHADOW if abs(tangent) < 0.045 else SCREW
        return (151, 145, 128)
    if not exposed:
        if r > 2.05 or 1.72 < r < 1.8:
            return (115, 113, 103)
        if r > 1.8:
            return (183, 174, 152)
        if r > 1.58:
            return (219, 220, 212)
        return CHROME
    if r > 1.65:
        return CHROME
    for cy, cz in NUT_CENTRES:
        dy, dz = y - cy, z - cz
        if _hex(dy, dz) <= 0.16:
            return NUT_FACE
        if _hex(dy, dz) <= 0.22:
            return SHADOW
        if math.hypot(dy, dz) <= 0.32:
            return WASHER
    if r < 0.32:
        return SHADOW if _hex(y, z) > 0.20 else (102, 106, 101)
    if r < 0.44:
        return (143, 157, 164)
    if r < 0.55:
        return WASHER
    return CHROME


def _panel(sheet, points, color, density, outward, axis, bleed=0):
    edges = zip(points, (*points[1:], points[0]))
    normal = tuple(map(sum, zip(*(plates.cross(a, b) for a, b in edges))))
    if plates.dot(normal, outward) < 0:
        points = points[::-1]
    sheet.flat(points, color, res=density, thick=0.016, axis=axis, bleed=bleed, margin=0)
    c = sheet.cubes[-1]
    pixel = c.tex.rgba[:4]
    if c.tex.rgba == pixel * (c.tex.w * c.tex.h):
        c = c._replace(tex=plates.Tex(1, 1, pixel))
    sheet.cubes[-1] = c._replace(center=plates.sub(c.center, plates.mul(c.basis[2], 0.008)))


def _wheel(groups, side, axle, scale, boss_x):
    bone = "wheel_" + side
    assembly = "running_" + bone
    tyre = groups[bone, assembly, M.RUBBER]
    disc = groups[bone, assembly, M.WHITEWALL]
    hub = groups[bone, assembly, M.CHROME]
    half = dims.TYRE_HALF_WIDTH

    def ring(x, r, facets=TYRE_FACETS):
        return [
            (
                x,
                dims.AXLE_Y + scale * r * math.cos(a * math.tau / facets),
                axle + scale * r * math.sin(a * math.tau / facets),
            )
            for a in range(facets)
        ]

    def join(sheet, first, second, color):
        for i in range(len(first)):
            j = (i + 1) % len(first)
            points = [first[i], first[j], second[j], second[i]]
            y, z = first[i][1:]
            tint = color(y, z) if callable(color) else color
            _panel(
                sheet,
                points,
                lambda p: tint,
                3,
                (0, y - dims.AXLE_Y, z - axle),
                plates.sub(first[j], first[i]),
            )

    # The revolving shoulders meet the disc circumference and the tread on shared rings.
    profile = [
        ring(x, r)
        for x, r in (
            (-half, WALL_RADIUS),
            (-0.70, dims.TYRE_RADIUS),
            (0.70, dims.TYRE_RADIUS),
            (half, WALL_RADIUS),
        )
    ]
    for a, b in zip(profile, profile[1:]):
        join(tyre, a, b, atlas.RUBBER)

    def face(sheet, x, radius, sign, density, inner=0, facets=TYRE_FACETS, quadrant=None, bead=False):
        def pixel(point):
            # Equal front and rear samples must land on the same side of a radial boundary.
            y = round((point[1] - dims.AXLE_Y) / scale, 9)
            z = round((point[2] - axle) / scale, 9)
            r = math.hypot(y, z)
            if bead and not 2.65 < r <= 2.91:
                return None
            if inner <= r:
                # Average colour within each texel while leaving the silhouette alpha binary.
                offset = 0.25 / density
                samples = [_disc_color(y + dy, z + dz, sign < 0)
                           for dy in (-offset, offset) for dz in (-offset, offset)]
                return tuple(round(sum(channel) / 4) for channel in zip(*samples))
            return None

        points = ring(x, radius, facets)
        if quadrant is not None:
            start = quadrant * facets // 4
            points = [(x, dims.AXLE_Y, axle), *(points + points[:1])[start:start + facets // 4 + 1]]
        # Cover the half-cell rounding at a disc edge where it meets the tilted shoulder.
        _panel(sheet, points, pixel, density / scale, (sign, 0, 0), (0, 1, 0), bleed=0.055 * scale)

    for sign in (-1, 1):
        # Quadrants share mirrored tiles. The raised bead uses the disc lattice to
        # keep its polished edge aligned with the dark line beneath it.
        for quadrant in range(4):
            face(disc, sign * half, WALL_RADIUS, sign, 34, inner=1.57, quadrant=quadrant)
            if sign < 0:
                face(hub, -half - 0.04, WALL_RADIUS, sign, 34, inner=1.57, quadrant=quadrant, bead=True)
        if sign < 0:
            face(hub, -1.18, 2.24, sign, 24, inner=1.56, facets=48)
        radius = 1.83 if sign < 0 else 1.65
        x = 1.18 if sign < 0 else half
        end = 1.63 if sign < 0 else 1.32

        def reflection(y, z):
            t = 0.5 - 0.5 * (y - dims.AXLE_Y) / (radius * scale)
            return _blend((149, 163, 170), (202, 214, 221), t) if sign < 0 else (225, 225, 215)

        join(hub, ring(sign * x, radius), ring(sign * 1.40, end), reflection)
        face(hub, sign * 1.40, end, sign, 32 if sign < 0 else 16, inner=0.50 if sign < 0 else 0)

    # The axle ends fix the hover disc locators through scooter_glow.
    neck = ring(boss_x + 0.16, 0.43, 12)
    join(hub, ring(-1.40, 0.55, 12), neck, CHROME)
    join(hub, neck, ring(boss_x, 0.43, 12), CHROME)
    face(hub, boss_x, 0.43, -1, 24, facets=12)


def _fork(groups):
    assembly = "running_fork"
    chrome = groups["steer", assembly, M.CHROME]
    paint = groups["steer", assembly, M.PAINT]
    spring = groups["steer", "running_spring", M.CHROME]

    def shell(outline, lo, hi, sheet, surface):
        rows = [[(x, y, z) for z, y in outline] for x in (lo, hi)]
        for sign, row in zip((-1, 1), rows):
            surface(row, sign)
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            a, b = rows[0][i], rows[0][j]
            # The (z,y) outlines wind counterclockwise around the outside.
            outward = (0, -(b[2] - a[2]), b[1] - a[1])
            _panel(
                sheet,
                [a, b, rows[1][j], rows[1][i]],
                lambda p: atlas.PAINT_IVORY if sheet is paint else dims.LINK_COLOR,
                6,
                outward,
                (1, 0, 0),
            )

    def leg(row, sign):
        def pigment(p):
            t = min(
                1,
                max(
                    0, (p[1] - 5) / 3.55 * 0.6 + 0.4 * (p[2] + 13.05 - 0.4 * (p[1] - 5.35) + 0.38) / 0.68
                ),
            )
            return tuple(
                round(v * (atlas.PAINT_EDGE_FACTOR + (1 - atlas.PAINT_EDGE_FACTOR) * t))
                for v in atlas.PAINT_IVORY
            )

        def rivet(p):
            return math.hypot(p[1] - 5.35, p[2] + 13.05) < 0.18

        for sheet, trim in ((paint, False), (chrome, True)):
            _panel(
                sheet,
                row,
                lambda p: (CHROME if trim else pigment(p)) if rivet(p) == trim else None,
                7,
                (sign, 0, 0),
                (0, 1, 0),
            )

    def link(row, sign):
        def color(p):
            z, y = p[2], p[1]
            return (
                SHADOW
                if sign > 0 and 4.02 < y < 5.78 and abs(z + 11.39 + 1.32 * (y - 4.02)) < 0.13
                else dims.LINK_COLOR
            )

        _panel(chrome, row, color, 7, (sign, 0, 0), (0, 1, 0))

    shell(LEG, 0.98, 1.66, paint, leg)
    shell(LINK, 1.94, 2.14, chrome, link)
    for y, z in ((4.3, -11.8), (5.35, -13.05)):
        chrome.bar((1.20, y, z), (2.22, y, z), 0.23, 0.23, CHROME)
        chrome.box((2.14, y - 0.27, z - 0.27), (2.25, y + 0.27, z + 0.27), CHROME)
    for x, y, w in ((1.5, 8.45, 0.25), (1.18, 7.98, 0.51)):
        z = -13.05 + 0.4 * (y + 0.08 - 5.35)
        chrome.box((x, y, z - 0.12), (x + w, y + 0.15, z + 0.12), CHROME)

    def rod_z(y):
        return dims.FRONT_AXLE_Z + 0.4 * (y - dims.AXLE_Y)

    # The lower turns clear the hub while the upper seat tucks beneath the fender.
    def rod_x(y):
        return 1.22 + 0.34 * (8.05 - y) / 3.75

    spring.bar((rod_x(4.3), 4.3, rod_z(4.3)), (rod_x(8.05), 8.05, rod_z(8.05)), 0.18, 0.18, CHROME)
    points = []
    for i in range(57):
        a = -i * math.tau / 8
        y = 4.45 + 3.5 * i / 56
        points.append(
            (
                rod_x(y) + 0.31 * math.cos(a),
                y - 0.31 * 0.3714 * math.sin(a),
                rod_z(y) + 0.31 * 0.9285 * math.sin(a),
            )
        )
    spring.group("coil")
    for a, b in zip(points, points[1:]):
        spring.bar(a, b, 0.13, 0.13, CHROME)
    spring.group("seat")
    for y in (4.38, 8.02):
        z = rod_z(y)
        spring.box((rod_x(y) - 0.3, y - 0.12, z - 0.4), (rod_x(y) + 0.3, y + 0.12, z + 0.4), CHROME)


@cache
def _surfaces():
    groups = defaultdict(plates.Kit)
    _wheel(groups, "front", dims.FRONT_AXLE_Z, 1, -1.833)
    _wheel(groups, "rear", dims.REAR_AXLE_Z, REAR_WHEEL_SCALE, -1.818)
    _fork(groups)
    chrome = groups["body", "running_pedal", M.CHROME]
    rubber = groups["body", "running_pedal", M.RUBBER]
    z0, y = dims.i2m(465, 415)
    z1, _ = dims.i2m(515, 415)
    chrome.box((1.4, 5.32, z0 - 0.6), (1.9, y + 0.02, z0), CHROME)
    chrome.box((1.3, y - 0.15, z1), (2, y + 0.25, z0), CHROME)
    rubber.box((1.25, y + 0.2, z1 + 0.2), (2.05, y + 0.45, z1 + 1.4), atlas.RUBBER)
    return groups


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    for (bone, assembly, material), sheet in _surfaces().items():
        adapter.add_plates(result, bone, sheet.cubes, material, assembly, assembly)
        for source, cube in zip(sheet.cubes, result[bone][-len(sheet.cubes) :], strict=True):
            if source.tex:
                del cube["uv"]["north"]
            elif source.group == "coil":
                cube["uv"] = atlas.faces("chrome", v=3, h=8)
            elif material is M.CHROME:
                cube["uv"] = atlas.faces("chrome")
    return result
