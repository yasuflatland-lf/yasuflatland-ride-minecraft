"""Independent front and rear telescoping strut builders."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

kit = load_tool("scooter_kit")

AREA = "struts"
ALLOCATION: int = 10
ASSEMBLIES: dict[str, int] = {}


def _front(result):
    dims = load_tool("scooter_dims")
    atlas = load_tool("scooter_atlas")
    chrome = atlas.faces("chrome")
    y, z = dims.AXLE_Y, dims.FRONT_AXLE_Z
    # The upper spring seat reaches x=0.92 and z=axle+1.088; the collar
    # overlaps it while remaining inside the wheel disc at rest.
    result.add("steer", kit.box((-1.0, y, z - 1.2), (1.0, y + 3.7, z + 1.2), chrome))
    # Leave 0.15 px engaged after the full drop and 0.05 px below the collar top.
    result.add("wheel_front_strut", kit.box((-0.25, y, z - 0.25),
                                             (0.25, y + dims.FOLD_DROP + 0.15, z + 0.25), chrome))


REAR_ROD_HALF = 0.25
REAR_SLEEVE_HALF = 0.5
REAR_STEM_HALF = 0.3
# The rod top clears the collar bottom by REAR_SLIDE_OVERLAP after the fold drop,
# so the rod never leaves the collar in flight.
REAR_SLIDE_OVERLAP = 0.4
REAR_COLLAR_BOTTOM = 4.6
# Ends inside the cowl underside plate (y 13.23..13.29 on x = 0), the nearest fixed
# body cube above the rear axle.
REAR_COLLAR_TOP = load_tool("scooter_dims").REAR_STEM_TOP


def _rear(result):
    dims = load_tool("scooter_dims")
    atlas = load_tool("scooter_atlas")
    chrome = atlas.faces("chrome")
    z = dims.REAR_AXLE_Z
    rod_top = REAR_COLLAR_BOTTOM + dims.FOLD_DROP + REAR_SLIDE_OVERLAP

    def column(half, bottom, top):
        return kit.box((-half, bottom, z - half), (half, top, z + half), chrome)

    # The wide sleeve stays inside the tyre at rest; the thin stem crosses the open wheel
    # well only in flight, scaled flat against the cowl on the ground.
    result.add("body", [column(REAR_SLEEVE_HALF, REAR_COLLAR_BOTTOM, rod_top)])
    result.add(dims.REAR_STEM_BONE, [column(REAR_STEM_HALF, rod_top, REAR_COLLAR_TOP)])
    result.add(dims.STRUT_BONES["rear"], column(REAR_ROD_HALF, dims.AXLE_Y, rod_top))


def build():
    result = kit.AreaCubes()
    _front(result)
    _rear(result)
    return result
