import suv_plate_dims as D
from suv_plate_fascia import fascia
from suv_plate_interior_kit import RUBBER, TRIM, Part

ALLOCATION = 14
ASSEMBLIES = {"interior_cluster": 2}


def build(kit) -> None:
    k = Part(kit, "dash", assembly="interior_cluster")
    k.shell("cluster", *D.CLUSTER_EDGES, D.CLUSTER_PROFILE, [RUBBER, TRIM, fascia, RUBBER], RUBBER)
