"""Scooter centre stand."""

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
ASSEMBLIES: dict[str, int] = {"stand_legs": 2}
BONE = "stand"

STAND_FLOOR_Y = 5.29
STAND_LUG_X = 1.6
STAND_LUG_HALF_THICKNESS = 0.09
STAND_BRACKET = (1.92, 5.17, 5.34, (-0.83, 0.43))
STAND_PAD_HALF = (0.23, 0.9, (-0.95, -0.25))
STAND_LEG_SIZE, STAND_BAR_SIZE, STAND_PIVOT_SIZE = 0.32, 0.3, 0.28
STAND_PIVOT_HALF_LENGTH = 0.24


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    mount, lugs, legs, pads = plate_kit.Kit(), plate_kit.Kit(), plate_kit.Kit(), plate_kit.Kit()
    pivot_z, pivot_y = dims.i2m(*dims.STAND_PIXEL)
    bar_z = dims.STAND_PIVOT[2]
    placeholder = plates.SHARED_REGION_PLACEHOLDER
    half_x, floor_lo, floor_hi, (back, front) = STAND_BRACKET
    mount.box((-half_x, floor_lo, pivot_z + back), (half_x, floor_hi, pivot_z + front), placeholder)
    foot_x, foot_y, foot_z = dims.STAND_FOOT
    pad_x, pad_height, (pad_back, pad_front) = STAND_PAD_HALF
    for sign in (-1, 1):
        x = sign * STAND_LUG_X
        lugs.box((x - STAND_LUG_HALF_THICKNESS, pivot_y - 0.2, pivot_z - 0.725),
                 (x + STAND_LUG_HALF_THICKNESS, STAND_FLOOR_Y, pivot_z + 0.325), placeholder)
        mount.tube([(x - STAND_PIVOT_HALF_LENGTH, pivot_y, bar_z),
                    (x + STAND_PIVOT_HALF_LENGTH, pivot_y, bar_z)], STAND_PIVOT_SIZE, placeholder)
        legs.tube([(x, pivot_y, bar_z), (sign * foot_x, foot_y, foot_z)], STAND_LEG_SIZE, placeholder)
        pads.box((sign * foot_x - pad_x, 0, pad_back),
                 (sign * foot_x + pad_x, pad_height, pad_front), placeholder)
    mount.tube([(-STAND_LUG_X, pivot_y, bar_z), (STAND_LUG_X, pivot_y, bar_z)], STAND_BAR_SIZE, placeholder)

    # One pale chrome texel gives the concealed lugs their solid metal finish.
    plates.add_plates(result, BONE, lugs.cubes, atlas.Material.CHROME, None, "stand",
                      solid_region="chrome", solid_rect=(0, 1, 1, 1))
    plates.add_plates(result, BONE, mount.cubes, atlas.Material.CHROME, None, "stand", solid_region="chrome")
    plates.add_plates(result, BONE, legs.cubes, atlas.Material.CHROME, "stand_legs", "stand", solid_region="chrome")
    plates.add_plates(result, BONE, pads.cubes, atlas.Material.RUBBER, None, "stand", solid_region="rubber")
    return result
