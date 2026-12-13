from suv_plate_door import build_door

ALLOCATION = 120
ASSEMBLIES = {"doors_door_fl": 9}


def build(kit) -> None:
    build_door(kit.assembly("doors_door_fl"))
