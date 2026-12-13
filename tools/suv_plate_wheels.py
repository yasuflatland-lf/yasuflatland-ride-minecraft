from suv_plate_wheel import build_wheel

ALLOCATION = 400
ASSEMBLIES = {"wheels_wheel_fl": 76}


def build(kit) -> None:
    build_wheel(kit.assembly("wheels_wheel_fl"))
