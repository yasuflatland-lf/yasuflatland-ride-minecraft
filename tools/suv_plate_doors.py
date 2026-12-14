from suv_plate_door import build_door

ALLOCATION = 120
ASSEMBLIES = {"doors_fl": 17, "doors_rl": 20, "doors_fr": 16, "doors_rr": 19}


def build(kit) -> None:
    for side, suffix in ((kit, "l"), (kit.mirrored(), "r")):
        build_door(side, "f" + suffix)
        build_door(side, "r" + suffix)
