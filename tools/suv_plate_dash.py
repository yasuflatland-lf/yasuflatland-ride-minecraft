import suv_plate_dims as D
from suv_plate_fascia import fascia
from suv_plate_interior_kit import BLACK, RUBBER, TRIM, Part

ALLOCATION = 18
ASSEMBLIES = {"interior_dash": 2}


def build(kit) -> None:
    k = Part(kit, "dash")
    k.shell("dash", *D.DASH_EDGES, D.DASH_PROFILE, [BLACK, RUBBER, fascia, BLACK], TRIM)
