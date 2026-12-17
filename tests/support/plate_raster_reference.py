"""Frozen copy of the rasterizer and mark tests from before #2888.

This is the oracle for tests/tools/plateRasterParity.test.ts.
Do not optimize it. Change it only when the intended output changes.
"""

from dataclasses import dataclass, field
from typing import NamedTuple, Sequence

from plate_geometry import Face, in_poly, js_round, seg_dist


class Tex(NamedTuple):
    w: int
    h: int
    rgba: bytes


Point = tuple[float, float]


@dataclass(frozen=True)
class Outline:
    points: Sequence[Point]
    bleed: float
    _edges: tuple[tuple[Point, Point], ...] = field(init=False, repr=False)

    def __post_init__(self):
        points = tuple(self.points)
        object.__setattr__(self, "points", points)
        object.__setattr__(self, "_edges", tuple(zip(points, points[1:] + points[:1])))

    def covers(self, u, v) -> bool:
        return in_poly(u, v, self.points) or any(
            seg_dist(u, v, a, b) <= self.bleed for a, b in self._edges
        )


@dataclass(frozen=True)
class Grid:
    u0: float
    v0: float
    width: float
    height: float
    columns: int
    rows: int

    def __post_init__(self):
        if self.columns < 1 or self.rows < 1:
            raise ValueError("grid must have at least one column and row")


def rasterize(face: Face, outline: Outline, grid: Grid, paint, samples=1) -> Tex:
    u0, v0, w, h = grid.u0, grid.v0, grid.width, grid.height
    tw, th = grid.columns, grid.rows
    rgba = bytearray(tw * th * 4)
    covers, at = outline.covers, face.at

    def mean_rgb(i, j, fallback):
        colors = []
        for y in range(samples):
            v = v0 + ((j + (y + 0.5) / samples) / th) * h
            for x in range(samples):
                u = u0 + ((i + (x + 0.5) / samples) / tw) * w
                color = paint(at(u, v)) if covers(u, v) else None
                if color is not None and (len(color) < 4 or color[3] != 0):
                    colors.append(color[:3])
        if not colors:
            return fallback
        return tuple(js_round(sum(channel) / len(colors)) for channel in zip(*colors))

    for j in range(th):
        v = v0 + ((j + 0.5) / th) * h
        for i in range(tw):
            u = u0 + ((i + 0.5) / tw) * w
            col = paint(at(u, v)) if covers(u, v) else None
            if col is not None:
                alpha = col[3] if len(col) > 3 and col[3] is not None else 255
                # Only the fixed pass can mix colours. Paint passes need exact palette greys.
                if samples > 1:
                    col = mean_rgb(i, j, col)
                offset = (j * tw + i) * 4
                # The prototype's Uint8Array truncates each channel and wraps it modulo 256.
                rgba[offset:offset + 4] = bytes(int(v) % 256 for v in (*col[:3], alpha))
    return Tex(tw, th, bytes(rgba))

import math
from typing import Callable, NamedTuple, Sequence

from pixel_font import FONT
from plate_geometry import Face, Vec3, seg_dist

RGB = tuple


class Rect(NamedTuple):
    u0: float
    v0: float
    u1: float
    v1: float
    radius: float = 0.0

    def contains(self, u: float, v: float) -> bool:
        left, right = sorted((self.u0, self.u1))
        bottom, top = sorted((self.v0, self.v1))
        if not (left <= u <= right and bottom <= v <= top):
            return False
        if self.radius <= 0:
            return True
        r = min(self.radius, (right - left) / 2, (top - bottom) / 2)
        du = max(left + r - u, u - (right - r), 0)
        dv = max(bottom + r - v, v - (top - r), 0)
        return math.hypot(du, dv) <= r


class Ring(NamedTuple):
    cu: float
    cv: float
    inner: float
    outer: float
    start: float = 0.0
    sweep: float = 360.0

    def contains(self, u: float, v: float) -> bool:
        du, dv = u - self.cu, v - self.cv
        r = math.hypot(du, dv)
        if not self.inner <= r <= self.outer:
            return False
        if r == 0 or self.sweep >= 360:
            return True
        angle = math.degrees(math.atan2(dv, du))
        return (angle - self.start) % 360 <= self.sweep


class Line(NamedTuple):
    a: tuple[float, float]
    b: tuple[float, float]
    width: float

    def contains(self, u: float, v: float) -> bool:
        return seg_dist(u, v, self.a, self.b) <= self.width / 2


class Label(NamedTuple):
    text: str
    cu: float
    cv: float
    height: float

    def contains(self, u: float, v: float) -> bool:
        for char in self.text:
            if char not in FONT:
                raise ValueError(f"Unknown glyph: {char}")
        pixel = self.height / 5
        width = len(self.text) * 4 - 1
        x = math.floor((u - self.cu) / pixel + width / 2)
        y = math.floor((v - self.cv) / pixel + 2.5)
        if not (0 <= x < width and 0 <= y < 5):
            return False
        index, col = divmod(x, 4)
        return col < 3 and FONT[self.text[index]][4 - y][col] == "#"


class Mark(NamedTuple):
    shape: Rect | Ring | Line | Label
    colour: RGB | None


def painter(face: Face, base: RGB | None, marks: Sequence[Mark]) -> Callable[[Vec3], RGB | None]:
    def paint(p):
        u, v = face.local(p)
        for mark in reversed(marks):
            if mark.shape.contains(u, v):
                return mark.colour
        return base

    return paint
