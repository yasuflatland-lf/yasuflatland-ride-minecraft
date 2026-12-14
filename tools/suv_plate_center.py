import suv_plate_dims as D
from suv_plate_fascia import fascia
from suv_plate_interior_kit import RUBBER, TRIM, Part

ALLOCATION = 36
ASSEMBLIES = {"interior_center": 3}


def build(kit) -> None:
    k = Part(kit, "dash", assembly="interior_center")
    k.shell("stack", *D.STACK_EDGES, D.STACK_PROFILE, [RUBBER, TRIM, fascia, RUBBER], TRIM)
