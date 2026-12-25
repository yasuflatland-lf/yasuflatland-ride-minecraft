"""Texel bounds, model bounds and Bedrock geometry records."""

from dataclasses import dataclass
from typing import NotRequired, TypedDict


@dataclass(frozen=True, slots=True)
class Rect:
    """Half-open texel cells [x0, x1) by [y0, y1)."""

    x0: int
    y0: int
    x1: int
    y1: int

    def __post_init__(self):
        if not (self.x0 <= self.x1 and self.y0 <= self.y1):
            raise ValueError("Rectangle corners must be ordered")

    @classmethod
    def of_size(cls, x: int, y: int, w: int, h: int) -> "Rect":
        return cls(x, y, x + w, y + h)

    @property
    def w(self) -> int:
        return self.x1 - self.x0

    @property
    def h(self) -> int:
        return self.y1 - self.y0

    @property
    def area(self) -> int:
        return self.w * self.h

    def intersect(self, other: "Rect") -> "Rect | None":
        x0, y0 = max(self.x0, other.x0), max(self.y0, other.y0)
        x1, y1 = min(self.x1, other.x1), min(self.y1, other.y1)
        return Rect(x0, y0, x1, y1) if x0 < x1 and y0 < y1 else None

    def overlaps(self, other: "Rect") -> bool:
        return self.intersect(other) is not None

    def contains(self, other: "Rect") -> bool:
        return (self.x0 <= other.x0 and other.x1 <= self.x1
                and self.y0 <= other.y0 and other.y1 <= self.y1)

    def contains_point(self, x: int, y: int) -> bool:
        return self.x0 <= x < self.x1 and self.y0 <= y < self.y1


class FaceRecord(TypedDict):
    uv: list[float]
    uv_size: list[float]


class CubeRecord(TypedDict):
    origin: list[float]
    size: list[float]
    uv: dict[str, FaceRecord]
    rotation: NotRequired[list[float]]
    pivot: NotRequired[list[float]]


@dataclass(frozen=True, slots=True)
class Cuboid:
    """Axis-aligned bounds in model pixels."""

    lo: tuple[float, float, float]
    hi: tuple[float, float, float]

    def __post_init__(self):
        for axis, low, high in zip("xyz", self.lo, self.hi, strict=True):
            if high - low < -1e-9:
                raise ValueError(f"{axis} axis: minimum {low} exceeds maximum {high}")
        if any(high < low for low, high in zip(self.lo, self.hi)):
            object.__setattr__(self, "hi", tuple(map(max, self.lo, self.hi)))

    @classmethod
    def from_corners(cls, x0, y0, z0, x1, y1, z1) -> "Cuboid":
        return cls((x0, y0, z0), (x1, y1, z1))

    @classmethod
    def from_cube(cls, cube: CubeRecord) -> "Cuboid":
        """Read unrotated bounds for queries only. Recomputing size can lose precision."""
        origin = cube["origin"]
        return cls.from_corners(*origin, *(x + d for x, d in zip(origin, cube["size"], strict=True)))

    @property
    def origin(self) -> list[float]:
        return list(self.lo)

    @property
    def size(self) -> list[float]:
        return [max(0, high - low) for low, high in zip(self.lo, self.hi)]

    def contains(self, other: "Cuboid", tolerance: float = 0.0) -> bool:
        return all(other.lo[i] >= self.lo[i] - tolerance and other.hi[i] <= self.hi[i] + tolerance
                   for i in range(3))

    def overlaps(self, other: "Cuboid", tolerance: float = 0.0) -> bool:
        return all(self.lo[i] < other.hi[i] - tolerance and self.hi[i] > other.lo[i] + tolerance
                   for i in range(3))
