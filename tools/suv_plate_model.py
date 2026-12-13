"""Assemble the SUV plate pilot quarter (front-left wheel, fender, door and headlight) in the build frame."""

import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import Cube, Kit
from plate_passes import Pass
from suv_plate_door import build_door
from suv_plate_fender import build_fender
from suv_plate_lamp import build_lamps
from suv_plate_wheel import build_wheel

# Cube allocations of the pilot quarter by area.
ALLOCATION = {"wheel_fl": 100, "door_fl": 30, "fender_fl": 60, "headlight_l": 10}
DEFAULT_RES = 4


class Tag(NamedTuple):
    area: str
    pass_: Pass
    region: str
    density: float


class SuvKit(Kit):
    """A Kit that records the area, pass, region and texel density of every cube it appends."""

    def __init__(self):
        super().__init__()
        self.tags: list[Tag] = []
        self._area = "unassigned"
        self._pass = Pass.FIXED
        self._region = ""

    def area(self, name):
        self._area = name

    def pass_(self, name):
        self._pass = Pass.parse(name)

    def region(self, name):
        self._region = name

    def _tag(self, density, area=None, pass_=None, region=None):
        kind = self._pass if pass_ is None else Pass.parse(pass_)
        self.tags.append(Tag(self._area if area is None else area, kind,
                             self._region if region is None else region,
                             density))

    def box(self, a, b, color, basis=None):
        super().box(a, b, color, basis)
        self._tag(0)

    def bar(self, a, b, w, h, color):
        super().bar(a, b, w, h, color)
        self._tag(0)

    def flat(self, pts, paint, *, area=None, pass_=None, region=None, density=None, **opt):
        appended = len(self.cubes)
        super().flat(pts, paint, **opt)
        if len(self.cubes) == appended:
            return
        if density is None:
            limit = opt.get("density_limit")
            res = opt.get("res", DEFAULT_RES)
            density = res if limit is None else min(res, limit)
        self._tag(density, area, pass_, region)


def build_pilot() -> tuple[list[Cube], list[Tag]]:
    kit = SuvKit()
    build_wheel(kit)
    build_fender(kit)
    build_door(kit)
    build_lamps(kit)
    return kit.cubes, kit.tags


def build_pilot_cubes() -> list[Cube]:
    return build_pilot()[0]
