"""Assemble the SUV in the prototype frame and retain source metadata for every pass."""

from collections import Counter
from copy import copy
import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import Cube, Kit, mirror_x, mul
from plate_passes import Pass
import area_budget

AREA_ORDER = ("wheels", "body", "front", "doors", "interior", "forms", "lamps")
AREAS = area_budget.load_areas("suv_plate_", AREA_ORDER)
DEFAULT_RES = 4


class Tag(NamedTuple):
    area: str
    assembly: str
    pass_: Pass
    region: str
    density: float


class SuvKit(Kit):
    """A Kit that records the area, pass, region and texel density of every cube it appends."""

    def __init__(self):
        super().__init__()
        self.tags: list[Tag] = []
        self._area = "unassigned"
        self._assembly = ""
        self._density = None
        self._mirrored = False
        self._pass = Pass.FIXED
        self._region = ""

    def area(self, name: str) -> "SuvKit":
        self._area = name
        return self

    def assembly(self, name: str) -> "SuvKit":
        self._assembly = name
        return self

    def pass_(self, p: Pass) -> "SuvKit":
        self._pass = Pass.parse(p)
        return self

    def region(self, name: str, density: float | None = None) -> "SuvKit":
        self._region = name
        self._density = density
        return self

    def mirrored(self) -> "SuvKit":
        view = copy(self)
        view._mirrored = not self._mirrored
        return view

    def _tag(self, density, area=None, pass_=None, region=None):
        if self._mirrored:
            cube = self.cubes[-1]
            x, y, z = map(mirror_x, cube.basis)
            # Reverse local depth to keep handedness and identical UVs on both broad faces.
            self.cubes[-1] = cube._replace(center=mirror_x(cube.center), basis=(x, y, mul(z, -1)))
        kind = self._pass if pass_ is None else Pass.parse(pass_)
        self.tags.append(Tag(self._area if area is None else area, self._assembly, kind,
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
        if self._density is not None:
            opt.setdefault("res", self._density)
        super().flat(pts, paint, **opt)
        if len(self.cubes) == appended:
            return
        if density is None:
            limit = opt.get("density_limit")
            res = opt.get("res", DEFAULT_RES)
            density = res if limit is None else min(res, limit)
        self._tag(density, area, pass_, region)


def build_car() -> tuple[list[Cube], list[Tag]]:
    kit = SuvKit()
    for name, module in AREAS.items():
        module.build(copy(kit).area(name))
    area_budget.check_allocation(Counter(tag.area for tag in kit.tags), AREAS, "SUV")
    return kit.cubes, kit.tags
