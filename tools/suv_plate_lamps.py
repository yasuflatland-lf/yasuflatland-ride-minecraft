from suv_plate_lamp import build_lamps

ALLOCATION = 40
ASSEMBLIES = {"lamps_headlight_l": 2}


def build(kit) -> None:
    build_lamps(kit.assembly("lamps_headlight_l"))
