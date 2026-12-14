from math import cos, hypot, pi, sin

import suv_plate_dims as D
from suv_plate_interior_kit import BLACK, EDGE, RUBBER, STEEL, TRIM, Part

ALLOCATION = 28
ASSEMBLIES = {"interior_steering": 16}


def build(kit) -> None:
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
