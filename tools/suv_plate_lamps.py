from suv_plate_lamp import front, rear

ALLOCATION = 40
ASSEMBLIES = {"lamps_head": 0, "lamps_fender": 2, "lamps_tail": 14}


def build(kit) -> None:
    for half in (kit, kit.mirrored()):
        front(half)
        rear(half)
