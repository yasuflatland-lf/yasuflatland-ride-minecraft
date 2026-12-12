"""Wheel-local hover discs on the side that faces down after the game fold."""

import math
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


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    count = dims.GLOW_PLATES_PER_WHEEL
    half_angle = math.pi / (2 * count)
    apothem = dims.TYRE_RADIUS * math.cos(half_angle)
    half_edge = dims.TYRE_RADIUS * math.sin(half_angle)
    for side, z in (("front", dims.FRONT_AXLE_Z), ("rear", dims.REAR_AXLE_Z)):
        disc = plate_kit.Kit()
        x = dims.HOVER_LOCATOR_X[side]
        y = dims.AXLE_Y
        # Each plate joins opposite edges of the same polygon. All contain the
        # centre, so their union fills the disc without alpha in the emissive pass.
        for i in range(count):
            angle = (2 * i + 1) * half_angle
            c, s = math.cos(angle), math.sin(angle)
            disc.box((x, y - apothem, z - half_edge),
                     (x + dims.GLOW_DEPTH, y + apothem, z + half_edge),
                     atlas.GLOW_RGB, basis=((1, 0, 0), (0, c, s), (0, -s, c)))
        plates.add_plates(result, "glow_" + side, disc.cubes, atlas.Material.LENS, None, "glow")
    return result
