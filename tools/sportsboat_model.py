"""Assemble the sports boat cubes in AREA_MODULES order, in the build frame."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import Cube, Kit, to_json
from tool_loader import load_tool

AREA_MODULES = {
    "sportsboat_hull": ("hull",),
    "sportsboat_deck": ("deck", "stern"),
    "sportsboat_top": ("windshield", "tower", "canopy"),
    "sportsboat_seats": ("seats",),
    "sportsboat_helm": ("console", "helm"),
}
PIXELS_PER_BLOCK = 16
RIDER_FEET_DROP = 0.4  # ADR 0029
RIDER_EYE_HEIGHT = 1.62


def helm_eye(seat):
    """Convert the driver's rideable seat to an eye position in build pixels."""
    x, y, z = seat
    return (-x * PIXELS_PER_BLOCK,
            (y - RIDER_FEET_DROP + RIDER_EYE_HEIGHT) * PIXELS_PER_BLOCK,
            z * PIXELS_PER_BLOCK)


DISPLAY = {
    "center": (9.7, 25.91, 15.22),  # Reference point on the painted gauge face.
    "normal": (0.0, 0.358, -0.934),
    "width": 4.8,
    "height": 2.7,
}


def build_cubes() -> list[Cube]:
    kit = Kit()
    for module in AREA_MODULES:
        load_tool(module).build(kit)
    return kit.cubes


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(to_json(build_cubes())), encoding="utf-8")
