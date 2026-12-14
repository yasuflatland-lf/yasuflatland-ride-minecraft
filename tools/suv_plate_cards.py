from collections import defaultdict
from math import ceil, floor, hypot
from typing import NamedTuple

import suv_plate_dims as D
from plate_marks import Line, Mark, Rect, Ring
from suv_plate_interior_kit import BLACK, EDGE, HIDE, RED, RUBBER, SHADOW, STEEL, Part

ALLOCATION = 22
ASSEMBLIES = {"interior_front_card": 5, "interior_rear_card": 9}

UPPER_SEAM = ((0, 23.42), (7.45, 23.42), (9.05, 24.14), (20, 24.14))
TRIM_DENSITY = 10
STITCH_LENGTH = 0.4
STITCH_PITCH = 0.65
STITCH_WIDTH = 0.23


class AboveStep(NamedTuple):
    start: tuple[float, float]
    end: tuple[float, float]

    def contains(self, u, v):
        u0, v0 = self.start
        u1, v1 = self.end
        rise = min(1, max(0, (u - u0) / (u1 - u0)))
        return v >= v0 + (v1 - v0) * rise


def stitch_marks(start, end, texel, bottom, phase=0):
    u, v = start
    du, dv = end[0] - u, end[1] - v
    length = hypot(du, dv)
    tu, tv = texel

    def edge(x):
        return ceil(x / tu - 0.5 - 1e-9) * tu

    # Two full rows and whole columns keep the horizontal thread solid red.
    row = bottom + round((v - bottom) / tv) * tv
    offset = -(phase % STITCH_PITCH)
    while offset < length:
        a, b = max(0, offset), min(length, offset + STITCH_LENGTH)
        if a < b:
            if dv == 0:
                yield Mark(Rect(edge(u + a), row - tv, edge(u + b), row + tv), RED)
            else:
                # The round caps count toward the dash length on the slope.
                width = min(STITCH_WIDTH, b - a)
                a, b = a + width / 2, b - width / 2
                yield Mark(Line((u + a * du / length, v + a * dv / length),
                                (u + b * du / length, v + b * dv / length), width), RED)
        offset += STITCH_PITCH


def mark_bounds(shape, width, top):
    if isinstance(shape, Rect):
        u0, u1 = sorted((shape.u0, shape.u1))
        v0, v1 = sorted((shape.v0, shape.v1))
        return u0, v0, u1, v1
    if isinstance(shape, Ring):
        r = shape.outer
        return shape.cu - r, shape.cv - r, shape.cu + r, shape.cv + r
    if isinstance(shape, Line):
        (u0, v0), (u1, v1) = shape.a, shape.b
        r = shape.width / 2
        return min(u0, u1) - r, min(v0, v1) - r, max(u0, u1) + r, max(v0, v1) + r
    return 0, min(shape.start[1], shape.end[1]), width, top


def trim_paint(origin_z, rear, width, bottom, top):
    height = top - bottom
    texel = (width / ceil(width * TRIM_DENSITY), height / ceil(height * TRIM_DENSITY))
    arm_end, pocket_end = (14.96, 11.87) if rear else (19.52, 18.65)
    trim_top = (56, 59, 63)
    panel = (31, 34, 38)
    marks = [
        Mark(Rect(0, 19.05, 20, 26.6), (44, 47, 51)),
        Mark(Rect(0, 19.05, 20, 19.34), (26, 28, 32)),
        Mark(Rect(0, 19.34, 20, 19.49), SHADOW),
        Mark(AboveStep(UPPER_SEAM[1], UPPER_SEAM[2]), trim_top),
        Mark(Rect(0, 25.83, 20, 26.6), SHADOW),
        Mark(Rect(0, 25.82, 20, 26.03), (65, 68, 72)),
    ]
    stitches = list(stitch_marks((2.84, 22.76), (arm_end - 0.17, 22.76), texel, bottom))
    phase = 0
    for start, end in zip(UPPER_SEAM, UPPER_SEAM[1:]):
        marks.append(Mark(Line(start, end, 0.27), (30, 32, 36)))
        stitches.extend(stitch_marks((start[0], start[1] + 0.25), (end[0], end[1] + 0.25),
                                     texel, bottom, phase))
        phase += hypot(end[0] - start[0], end[1] - start[1])

    bezel_left, bezel_right = (4.14, 5.83) if rear else (3.04, 6.88)
    marks.extend([
        # The moulded cup is matte. The lever is the only bright metal in it.
        Mark(Rect(2.45, 24.00, 7.18, 25.65, 0.72), (37, 40, 44)),
        Mark(Rect(2.55, 24.08, 7.09, 25.61, 0.64), (68, 72, 77)),
        Mark(Rect(2.76, 24.17, 6.93, 25.43, 0.53), BLACK),
        Mark(Rect(3.19, 24.24, 6.61, 24.92, 0.32), (10, 12, 15)),
        Mark(Ring(6.21, 24.82, 0, 0.35), (93, 102, 109)),
        Mark(Line((3.55, 24.91), (6.13, 24.82), 0.43), STEEL),
        Mark(Line((3.59, 25.04), (6.1, 24.95), 0.14), (222, 229, 231)),
        # A narrow highlight rolls over the padded top onto the darker face.
        Mark(Rect(2.54, 20.29, arm_end, 22.89, 0.37), (41, 44, 48)),
        Mark(Rect(2.59, 20.47, arm_end, 22.93, 0.34), (33, 36, 40)),
        Mark(Rect(2.65, 20.65, arm_end, 22.96, 0.29), SHADOW),
        Mark(Rect(2.65, 21.43, arm_end, 22.96, 0.29), HIDE),
        Mark(Rect(2.74, 21.42, arm_end - 0.08, 21.58, 0.08), (96, 99, 103)),
        # Rocker bodies sit between a raised rim and the dark switch wells.
        Mark(Rect(bezel_left, 21.57, bezel_right, 22.65, 0.24), (103, 106, 110)),
        Mark(Rect(bezel_left + 0.06, 21.63, bezel_right - 0.06, 22.63, 0.22), BLACK),
    ])
    for u in ((4.4,) if rear else (3.52, 5.19)):
        marks.extend([
            Mark(Rect(u, 21.75, u + 1.17, 22.52, 0.16), (58, 62, 67)),
            Mark(Rect(u + 0.05, 22.31, u + 1.12, 22.53, 0.09), EDGE),
            Mark(Rect(u + 0.08, 22.43, u + 1.09, 22.54, 0.05), (128, 133, 138)),
        ])

    marks.extend([
        # The lip overlaps the lower half of the cavity.
        Mark(Rect(5.69, 14.91, pocket_end, 18.13, 0.70), (25, 28, 32)),
        Mark(Rect(5.83, 15.09, pocket_end - 0.08, 17.98, 0.60), (48, 51, 56)),
        Mark(Rect(6.05, 16.30, pocket_end - 0.30, 17.77, 0.41), (12, 14, 17)),
        Mark(Rect(5.97, 15.23, pocket_end - 0.22, 16.85, 0.50), (57, 60, 65)),
        Mark(Rect(6.13, 16.52, pocket_end - 0.39, 16.88, 0.18), (78, 82, 87)),
        Mark(Rect(6.23, 15.34, pocket_end - 0.47, 15.63, 0.14), (50, 53, 58)),
        Mark(Ring(3.1, 17.9, 0, 2.12), BLACK),
        Mark(Ring(3.1, 17.9, 0, 2.00), SHADOW),
        Mark(Ring(3.1, 17.9, 1.79, 1.99, 30, 140), (75, 78, 82)),
        Mark(Ring(3.1, 17.9, 0, 1.78), (25, 27, 30)),
        Mark(Ring(3.1, 17.9, 0, 1.70), (65, 68, 72)),
    ])
    pitch, radius = 0.51, 0.15
    holes = [
        Mark(Ring(3.1 + x * pitch, 17.9 + y * pitch, 0, radius), BLACK)
        for x in range(-3, 4)
        for y in range(-3, 4)
        if hypot(x, y) * pitch <= 1.70 - radius
    ]
    buckets = defaultdict(list)
    # Pad bounds for floating-point roundoff and keep the last mark on top.
    epsilon = 1e-9
    for shape, colour in reversed(marks + holes + stitches):
        u0, v0, u1, v1 = mark_bounds(shape, width, top)
        for row in range(floor(2 * (v0 - epsilon)), floor(2 * (v1 + epsilon)) + 1):
            for column in range(floor(2 * (u0 - epsilon)), floor(2 * (u1 + epsilon)) + 1):
                buckets[column, row].append((shape.contains, colour))

    def paint(p):
        _, v, z = p
        u = z - origin_z
        for contains, colour in buckets.get((floor(2 * u), floor(2 * v)), ()):
            if contains(u, v):
                return colour
        return panel

    return paint


def card(kit, rear, side):
    k = Part(kit, "rear_card" if rear else "front_card")
    kit.group(("door_r" if rear else "door_f") + side)
    outline = D.REAR_CARD if rear else D.FRONT_CARD
    inner, outer = ([(x, y, z) for z, y in outline] for x in D.CARD_PLANES)
    zs, ys = zip(*outline)
    paint = trim_paint(outline[0][0], rear, max(zs) - min(zs), min(ys), max(ys))
    k.kit.flat(inner, paint, margin=0, res=TRIM_DENSITY, samples=3,
               region=f"interior.{k.name}.trim")
    for i in range(len(inner)):
        j = (i + 1) % len(inner)
        k.panel(f"return{i}", [inner[i], inner[j], outer[j], outer[i]], RUBBER)
    kit.group("body")


def build_side(kit, side) -> None:
    card(kit, False, side)
    card(kit, True, side)


def build(kit) -> None:
    build_side(kit, "l")
    build_side(kit.mirrored(), "r")
