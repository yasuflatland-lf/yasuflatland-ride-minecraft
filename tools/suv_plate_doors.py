from suv_plate_door import build_door

ALLOCATION = 120
ASSEMBLIES = {"doors_fl": 15, "doors_rl": 18, "doors_fr": 14, "doors_rr": 17}


def build(kit) -> None:
    for side, suffix in ((kit, "l"), (kit.mirrored(), "r")):
        build_door(side, "f" + suffix)
        build_door(side, "r" + suffix)
