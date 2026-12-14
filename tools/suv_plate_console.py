from math import hypot

import suv_plate_dims as D
from suv_plate_interior_kit import BLACK, EDGE, HIDE, PIPING, RUBBER, SHADOW, TRIM, Part

ALLOCATION = 15
ASSEMBLIES = {"interior_console": 4}


def build(kit) -> None:
    k = Part(kit, "console")

    def cups(p):
        x, _, z = p
        d = hypot(abs(x) - 1.1, z + 5)
        if d < 0.95:
            return EDGE if d > 0.65 else BLACK
        return BLACK if abs(x) < 1.6 and z < -6.5 else TRIM

    k.shell("tunnel", *D.TUNNEL_EDGES, D.TUNNEL_PROFILE, [BLACK, TRIM, cups, BLACK, BLACK], RUBBER)
    k.shell("lid", *D.LID_EDGES, D.LID_PROFILE,
            [SHADOW, lambda p: PIPING if abs(p[0]) > 2 else HIDE, SHADOW, None], SHADOW)
    k.solid(EDGE).bar(*D.SHIFTER, EDGE)
    k.solid(RUBBER).box(*D.SHIFT_KNOB, RUBBER)
