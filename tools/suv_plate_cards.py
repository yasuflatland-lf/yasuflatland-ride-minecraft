from math import floor, hypot

import suv_plate_dims as D
from suv_plate_interior_kit import BLACK, EDGE, HIDE, RUBBER, STEEL, TRIM, Part

ALLOCATION = 22
ASSEMBLIES = {"interior_front_card": 5, "interior_rear_card": 9}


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


def build_side(kit, side) -> None:
    card(kit, False, side)
    card(kit, True, side)


def build(kit) -> None:
    build_side(kit, "l")
    build_side(kit.mirrored(), "r")
