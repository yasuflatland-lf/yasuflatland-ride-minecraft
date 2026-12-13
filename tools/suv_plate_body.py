from suv_plate_fender import build_fender

ALLOCATION = 420
ASSEMBLIES = {"body_fender_fl": 48}


def build(kit) -> None:
    build_fender(kit.assembly("body_fender_fl"))
