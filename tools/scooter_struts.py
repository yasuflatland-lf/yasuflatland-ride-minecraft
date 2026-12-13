"""Independent front and rear telescoping strut builders."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit
from tool_loader import load_tool

dims = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
plates = load_tool("scooter_plates")

ALLOCATION: int = 15
ASSEMBLIES: dict[str, int] = {}

REAR_ROD_HALF = 0.25
REAR_SLEEVE_HALF = 0.5
REAR_STEM_HALF = 0.3
# The rod top clears the collar bottom by REAR_SLIDE_OVERLAP after the fold drop,
# so the rod never leaves the collar in flight.
REAR_SLIDE_OVERLAP = 0.4
REAR_COLLAR_BOTTOM = 4.6


def _column(result, bone, lo, hi):
    column = plate_kit.Kit()
    column.box(lo, hi, plates.SHARED_REGION_PLACEHOLDER)
    plates.add_plates(result, bone, column.cubes, atlas.Material.CHROME, None, "struts", solid_region="chrome")


def _front(result):
    y, z = dims.AXLE_Y, dims.FRONT_AXLE_Z
    # The upper spring seat reaches x=0.92 and z=axle+1.088; the collar
    # overlaps it while remaining inside the wheel disc at rest.
    _column(result, "steer", (-1.0, y, z - 1.2), (1.0, y + 3.7, z + 1.2))
    # Leave 0.15 px engaged after the full drop and 0.05 px below the collar top.
    _column(result, dims.STRUT_BONES["front"], (-0.25, y, z - 0.25),
            (0.25, y + dims.FOLD_DROP + 0.15, z + 0.25))


def _rear(result):
    z = dims.REAR_AXLE_Z
    rod_top = REAR_COLLAR_BOTTOM + dims.FOLD_DROP + REAR_SLIDE_OVERLAP

    def column(bone, half, bottom, top):
        _column(result, bone, (-half, bottom, z - half), (half, top, z + half))

    # The wide sleeve stays inside the tyre at rest; the thin stem crosses the open wheel
    # well only in flight, scaled flat against the cowl on the ground.
    column("body", REAR_SLEEVE_HALF, REAR_COLLAR_BOTTOM, rod_top)
    column(dims.REAR_STEM_BONE, REAR_STEM_HALF, rod_top, dims.REAR_STEM_TOP)
    column(dims.STRUT_BONES["rear"], REAR_ROD_HALF, dims.AXLE_Y, rod_top)


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    _front(result)
    _rear(result)
    return result
