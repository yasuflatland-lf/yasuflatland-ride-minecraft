"""Assemble the SUV in the prototype frame and retain source metadata for every pass."""

from collections import Counter
from copy import copy
import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import Cube, Kit, Tex, mirror_x, mul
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


def _reverse_u(tex: Tex | None) -> Tex | None:
    if tex is None:
        return None
    stride = 4 * tex.w
    return tex._replace(rgba=b"".join(
        tex.rgba[i:i+4] for row in range(0, len(tex.rgba), stride)
        for i in range(row + stride - 4, row - 1, -4)))


def _forward_depth(cube: Cube) -> Cube:
    # Bedrock decomposes a backward Z axis into two Euler turns. Reverse U
    # along with the basis so every painted texel stays at its source point.
    x, y, z = cube.basis
    return cube._replace(basis=(mul(x, -1), y, mul(z, -1)), tex=_reverse_u(cube.tex))


def _mirror(cube: Cube, assembled: bool) -> Cube:
    x, y, z = map(mirror_x, cube.basis)
    center = mirror_x(cube.center)
    # Reverse one local axis to preserve handedness. Reversing local X reverses the texels
    # too; the atlas still stores both sides once by flipping the UVs.
    # Local X keeps forward depth and horizontal plates from gaining a second turn,
    # and follows the endpoints of X bars.
    # Tilted plates retain their original in-plane axes by reversing depth.
    forward = z[:2] == (0, 0) and z[2] > 0
    horizontal = not assembled and (z[0], z[2]) == (0, 0)
    if forward or horizontal or (cube.tex is None and z[1:] == (0, 0)):
        return cube._replace(center=center, basis=(mul(x, -1), y, z), tex=_reverse_u(cube.tex))
    return cube._replace(center=center, basis=(x, y, mul(z, -1)))


class SuvKit(Kit):
    """A Kit that records the area, pass, region and texel density of every cube it appends."""

    def __init__(self, *, textures: bool = True):
        super().__init__(textures=textures)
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
        cube = self.cubes[-1]
        z = cube.basis[2]
        # Declared assemblies count rotations in their measured source frames.
        if not self._assembly and z[:2] == (0, 0) and z[2] < 0:
            cube = _forward_depth(cube)
        self.cubes[-1] = _mirror(cube, bool(self._assembly)) if self._mirrored else cube
        kind = self._pass if pass_ is None else Pass.parse(pass_)
        self.tags.append(Tag(self._area if area is None else area, self._assembly, kind,
                             self._region if region is None else region,
                             density))

    def box(self, a, b, color, basis=None):
        super().box(a, b, color, basis)
        self._tag(0)

    def bar(self, a, b, w, h, color):
        super().bar(a, b, w, h, color)
        if a[0] == b[0] and a[2] == b[2] and a[1] != b[1]:
            # Kit.bar uses world Z for vertical bars' width and X for their height.
            # Express those extents directly to avoid a two-axis rotation.
            cube = self.cubes[-1]
            self.cubes[-1] = cube._replace(size=(h, cube.size[2], w),
                                          basis=((1, 0, 0), (0, 1, 0), (0, 0, 1)))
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


def build_car(*, textures: bool = True) -> tuple[list[Cube], list[Tag]]:
    kit = SuvKit(textures=textures)
    for name, module in AREAS.items():
        module.build(copy(kit).area(name))
    area_budget.check_allocation(Counter(tag.area for tag in kit.tags), AREAS, "SUV")
    return kit.cubes, kit.tags
