from suv_plate_lamp import front, rear

ALLOCATION = 40
ASSEMBLIES = {"lamps_head": 6, "lamps_fender": 3, "lamps_tail": 17}


def build(kit) -> None:
    for half in (kit, kit.mirrored()):
        front(half)
        rear(half)
