from math import cos, floor, radians, sin

import suv_plate_dims as D
from plate_marks import Face, Label, Line, Mark, Rect, Ring, painter
from suv_plate_cockpit import CLUSTER, DASH_FACE_Z
from suv_plate_interior_kit import BLACK, EDGE, RUBBER, STEEL, TRIM, Part

ALLOCATION = 14
ASSEMBLIES = {"interior_cluster": 0}

LIGHT = (250, 248, 230)
ORANGE = (255, 125, 24)
INK = (9, 13, 18)
DENSITY = 12
FACE = Face(((CLUSTER.x0 + CLUSTER.x1) / 2, 24.75, D.CLUSTER_FACE_Z), (1, 0, 0), (0, 1, 0))
GAUGES = ((-22 / DENSITY, 0), (22 / DENSITY, 0))
DISPLAY = Rect(-0.65, -0.66, 0.65, 1.18, 0.1)

ZERO = 222
SWEEP = 264
LABEL_RADIUS = 7.05 / DENSITY


def angle(value, maximum):
    return ZERO - SWEEP * value / maximum


def numerals(centre, maximum, values):
    # Odd-width glyphs need half-texel centres. Leave zero clear for the needle.
    def snap(offset):
        return (floor(offset * DENSITY) + 0.5) / DENSITY

    x, y = centre
    labels = []
    for value in values:
        a = radians(angle(value, maximum))
        labels.append(Label(str(value), x + snap(LABEL_RADIUS * cos(a)),
                            y + snap(LABEL_RADIUS * sin(a)), 5 / DENSITY))
    return tuple(labels)


NUMERALS = (numerals(GAUGES[0], 8, (2, 4, 6, 8)),
            numerals(GAUGES[1], 100, (20, 50, 80)))


def dial(x, y, numbers, divisions, redline=None):
    def at(a, radius):
        return x + radius * cos(radians(a)), y + radius * sin(radians(a))

    marks = [
        Mark(Ring(x, y, 0, 1.19), STEEL),
        Mark(Ring(x, y, 0, 1.13), INK),
        Mark(Ring(x, y, 1.035, 1.12, ZERO - SWEEP, SWEEP), ORANGE),
    ]
    if redline is not None:
        marks.append(Mark(Ring(x, y, 1.035, 1.12, ZERO - SWEEP, redline - (ZERO - SWEEP)), (232, 48, 36)))
    for i in range(divisions + 1):
        a = angle(i, divisions)
        marks.append(Mark(Line(at(a, 0.96), at(a, 1.01), 0.067), LIGHT))
    marks.extend(Mark(label, LIGHT) for label in numbers)
    marks.extend([
        Mark(Line((x, y), at(ZERO, 1.05), 0.105), ORANGE),
        Mark(Ring(x, y, 0, 0.16), STEEL),
        Mark(Ring(x, y, 0, 0.09), BLACK),
    ])
    return painter(FACE, BLACK, marks)


def screen():
    marks = [
        Mark(DISPLAY, (19, 43, 52)),
        Mark(Label("D", 0, -2 / DENSITY, 10 / DENSITY), LIGHT),
        Mark(Line((0, 0.44), (0, 0.95), 0.15), LIGHT),
    ]
    for side, level in ((-1, 3), (1, 5)):
        marks.append(Mark(Line((side * 0.23, 0.7), (0, 0.98), 0.13), LIGHT))
        for i in range(7):
            y = -0.5 + i * 0.23
            if i == level:
                colour = ORANGE
            elif i < level:
                colour = LIGHT
            else:
                colour = EDGE
            marks.append(Mark(Rect(side * 0.41, y, side * 0.58, y + 0.13), colour))
    return painter(FACE, BLACK, marks)


def build(kit) -> None:
    k = Part(kit, "cluster")
    z = D.CLUSTER_FACE_Z
    left, right, bottom, top = CLUSTER
    # The 0.12 px dash plate extends 0.06 px towards the driver.
    back = DASH_FACE_Z + 0.08
    k.solid(RUBBER).box((left, bottom, back), (right, top - 0.23, z - 0.04), RUBBER)
    k.solid(TRIM).box((left + 0.02, top - 0.25, back + 0.02), (right - 0.02, top, z + 0.6), TRIM)
    k.solid(RUBBER).box((left + 0.04, top - 0.36, z + 0.5), (right - 0.04, top - 0.04, z + 0.7), RUBBER)

    tach = dial(*GAUGES[0], NUMERALS[0], 16, redline=angle(7, 8))
    speed = dial(*GAUGES[1], NUMERALS[1], 20)
    display = screen()

    def paint(p):
        u, _ = FACE.local(p)
        if u < DISPLAY.u0:
            return tach(p)
        if u > DISPLAY.u1:
            return speed(p)
        return display(p)

    # Keep the projected height just below 40 texels so ceil cannot add a row.
    bounds = FACE.quad(-46 / DENSITY, -17 / DENSITY, 46 / DENSITY, 22.999 / DENSITY)
    k.kit.flat(bounds, paint,
               region="interior.cluster.face", margin=0, res=DENSITY, samples=3)
