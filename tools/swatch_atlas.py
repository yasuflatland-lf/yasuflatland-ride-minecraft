"""Pack swatches and rectangular texture regions into an atlas."""

from dataclasses import dataclass
from typing import NamedTuple, Sequence

from tool_loader import load_tool

shapes = load_tool("shapes")


@dataclass(frozen=True, slots=True)
class SwatchGrid:
    count: int
    cell: int = 1
    inset: int = 0
    columns: int | None = None

    def __post_init__(self):
        if type(self.count) is not int or self.count < 1:
            raise ValueError("Swatch count must be a positive integer")
        if (type(self.cell) is not int or self.cell < 1
                or type(self.inset) is not int or self.inset < 0 or self.cell - 2 * self.inset < 1):
            raise ValueError("Invalid swatch cell or inset")
        if self.columns is None:
            object.__setattr__(self, "columns", self.count)
        elif type(self.columns) is not int or self.columns < 1:
            raise ValueError("Swatch columns must be a positive integer")

    @property
    def width(self) -> int:
        return self.columns * self.cell

    @property
    def rows(self) -> int:
        return (self.count + self.columns - 1) // self.columns

    @property
    def height(self) -> int:
        return self.rows * self.cell

    def origin(self, index: int) -> tuple[int, int]:
        if not 0 <= index < self.count:
            raise IndexError("Swatch index out of range")
        row, column = divmod(index, self.columns)
        return column * self.cell, row * self.cell

    def sample_rect(self, index: int) -> tuple[int, int, int, int]:
        x, y = self.origin(index)
        size = self.cell - 2 * self.inset
        return x + self.inset, y + self.inset, size, size

    def index_at(self, x: int, y: int) -> int | None:
        if not (0 <= y < self.height and 0 <= x < self.width):
            return None
        index = int(y // self.cell) * self.columns + int(x // self.cell)
        return index if index < self.count else None


class Region(NamedTuple):
    name: str
    x: int
    y: int
    w: int
    h: int

    @property
    def rect(self) -> shapes.Rect:
        return shapes.Rect.of_size(self.x, self.y, self.w, self.h)


def _check_dimensions(w, h):
    if any(type(n) is not int or n <= 0 for n in (w, h)):
        raise ValueError("Region dimensions must be positive texel counts")


def _region_at(regions, x, y):
    return next((r for r in regions if r.rect.contains_point(x, y)), None)


class Block:
    def __init__(self, region, atlas):
        self.region = region
        self._atlas = atlas
        self._regions = []
        self._x = region.x
        self._y = region.y
        self._shelf_height = 0

    @property
    def regions(self):
        return tuple(self._regions)

    def allocate(self, name, w, h):
        _check_dimensions(w, h)
        self._atlas._check_name(name)
        x, y = self._x, self._y
        shelf_height = self._shelf_height
        if x + w > self.region.x + self.region.w:
            x = self.region.x
            y += shelf_height
            shelf_height = 0
        region = Region(name, x, y, w, h)
        if not self.region.rect.contains(region.rect):
            raise ValueError("Region exceeds block bounds")
        self._regions.append(region)
        self._atlas._claim_name(name)
        self._x, self._y = x + w, y
        self._shelf_height = max(shelf_height, h)
        return region


class Atlas:
    def __init__(self, swatches: Sequence[str], cell: int = 1, inset: int = 0,
                 width: int | None = None, height: int | None = None,
                 fill: tuple[int, int, int, int] = (0, 0, 0, 0), *,
                 columns: int | None = None):
        self.swatches = tuple(swatches)
        if not self.swatches or len(set(self.swatches)) != len(self.swatches):
            raise ValueError("Swatches must be nonempty and unique")
        self.grid = SwatchGrid(len(self.swatches), cell, inset, columns)
        if width is not None and (type(width) is not int or width < self.grid.width):
            raise ValueError("Swatches exceed atlas width")
        if height is not None and (type(height) is not int or height < self.grid.height):
            raise ValueError("Swatches exceed atlas height")
        self._width = width
        self._height = height
        self.fill = tuple(fill)
        self._regions = []
        self._blocks = {}
        self._names = set(self.swatches)

    @property
    def regions(self):
        return tuple(self._regions)

    @property
    def swatch_rows(self):
        return self.grid.height

    @property
    def width(self):
        return self._width if self._width is not None else max(
            [self.grid.width, *(r.x + r.w for r in self._regions)])

    @property
    def height(self):
        return self._height if self._height is not None else self._bottom()

    def _bottom(self):
        return max([self.swatch_rows, *(r.y + r.h for r in self._regions)])

    def _check_name(self, name):
        if name in self._names:
            raise ValueError("Atlas names must be unique")

    def _claim_name(self, name):
        self._names.add(name)

    def allocate(self, name, w, h):
        return self.place(name, 0, self._bottom(), w, h)

    def place(self, name, x, y, w, h):
        _check_dimensions(w, h)
        self._check_name(name)
        if type(x) is not int or type(y) is not int or x < 0 or y < self.swatch_rows:
            raise ValueError("Region exceeds atlas bounds")
        region = Region(name, x, y, w, h)
        rect = region.rect
        bounds = shapes.Rect(0, self.swatch_rows, self._width or x + w, self._height or y + h)
        if not bounds.contains(rect):
            raise ValueError("Region exceeds atlas bounds")
        if any(rect.overlaps(r.rect) for r in self._regions):
            raise ValueError("Regions must not overlap")
        self._regions.append(region)
        self._claim_name(name)
        return region

    def block(self, name, x, y, w, h):
        region = self.place(name, x, y, w, h)
        block = Block(region, self)
        self._blocks[name] = block
        return block

    def swatch_uv(self, name):
        return list(self.grid.origin(self.swatches.index(name)))

    def swatch_at(self, x, y):
        return self.grid.index_at(x, y)

    def face(self, target, offset=(0, 0), uv_size=None):
        if isinstance(target, str):
            x, y, w, h = self.grid.sample_rect(self.swatches.index(target))
            return {"uv": [x, y], "uv_size": [w, h]}
        dx, dy = offset
        w, h = uv_size if uv_size is not None else (target.w - dx, target.h - dy)
        if dx < 0 or dy < 0 or w <= 0 or h <= 0 or dx + w > target.w or dy + h > target.h:
            raise ValueError("Face must stay within its region")
        return {"uv": [target.x + dx, target.y + dy], "uv_size": [w, h]}

    def pixel(self, colors, x, y, region_pixel=None):
        slot = self.swatch_at(x, y)
        if slot is not None:
            return colors[self.swatches[slot]]
        region = _region_at(self._regions, x, y)
        if region is not None and region.name in self._blocks:
            region = _region_at(self._blocks[region.name].regions, x, y)
        if region is None:
            return self.fill
        return region_pixel(region, x - region.x, y - region.y)
