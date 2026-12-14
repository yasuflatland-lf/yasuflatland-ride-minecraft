import suv_plate_dims as D
from suv_plate_interior_kit import EDGE, RUBBER, SHADOW, TRIM, Part

ALLOCATION = 19
ASSEMBLIES = {"interior_cage": 15}


def build_side(kit) -> None:
    k = Part(kit, "cage")
    k.panel("kick", D.KICK_PANEL, TRIM, 2.5)
    b, c = D.CAGE_RAIL[-2:]
    k.solid(SHADOW).tube(D.CAGE_RAIL, 1.1, SHADOW)
    k.solid(SHADOW).bar(b, *D.CAGE_POST, SHADOW)
    k.solid(SHADOW).bar(c, *D.CAGE_BRACE, SHADOW)
    k.solid(EDGE).bar(c, *D.CAGE_DIAGONAL, EDGE)


def build_crossbars_and_mirror(kit) -> None:
    k = Part(kit, "cage")
    k.solid(SHADOW).box(*D.FRONT_CROSSBAR, SHADOW)
    k.solid(SHADOW).box(*D.REAR_CROSSBAR, SHADOW)
    k.solid(TRIM).bar(*D.REAR_MIRROR_ARM, TRIM)
    k.solid(RUBBER).box(*D.REAR_MIRROR_CASE, RUBBER)
    k.panel("mirror", D.REAR_MIRROR_FACE, EDGE, 2.5)


def build(kit) -> None:
    build_side(kit)
    build_side(kit.mirrored())
    build_crossbars_and_mirror(kit)
