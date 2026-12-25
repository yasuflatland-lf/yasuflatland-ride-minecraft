"""Paint shapes in the local coordinates of a flat plate."""

import math
from math import inf, nextafter
from typing import Callable, NamedTuple, Sequence

from pixel_font import FONT
from plate_geometry import Face, Vec3, seg_dist
from rgb import Rgb


class Rect(NamedTuple):
    u0: float
    v0: float
    u1: float
    v1: float
    radius: float = 0.0

    def contains(self, u: float, v: float) -> bool:
        left, bottom, right, top, radius = self
        if left > right:
            left, right = right, left
        if bottom > top:
            bottom, top = top, bottom
        if not (left <= u <= right and bottom <= v <= top):
            return False
        return _inside_corners(u, v, left, right, bottom, top, radius)


def _inside_corners(u, v, left, right, bottom, top, radius):
    if radius <= 0:
        return True
    r = min(radius, (right - left) / 2, (top - bottom) / 2)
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
    colour: Rgb | None


def _extent(origin, delta, radius):
    # Invert the rounded subtractions in (point - origin) - t * delta.
    # t is clamped to [0, 1]. Round outwards at each step, including before
    # adding the origin, where cancellation can magnify an earlier rounding.
    if not (math.isfinite(origin) and math.isfinite(delta) and math.isfinite(radius)):
        return -inf, inf
    radius = nextafter(radius, inf)
    low = nextafter(min(0, delta) - radius, -inf)
    high = nextafter(max(0, delta) + radius, inf)
    return nextafter(origin + low, -inf), nextafter(origin + high, inf)


# Keep label subtraction and division finite so a rejected point cannot hide
# an error from floor. Coordinates and pixel reciprocals below this bound
# have a product well inside the binary64 range.
_LIMIT = 1e100


def _prepare(shape):
    if type(shape) is Rect:
        left, right = sorted((shape.u0, shape.u1))
        bottom, top = sorted((shape.v0, shape.v1))

        def inside(u, v):
            return _inside_corners(u, v, left, right, bottom, top, shape.radius)

        return left, right, bottom, top, None if shape.radius <= 0 else inside
    if type(shape) is Ring:
        return (*_extent(shape.cu, 0, shape.outer),
                *_extent(shape.cv, 0, shape.outer), shape.contains)
    if type(shape) is Line:
        (x, y), (u, v) = shape.a, shape.b
        return (*_extent(x, u - x, shape.width / 2),
                *_extent(y, v - y, shape.width / 2), shape.contains)
    if type(shape) is Label and all(c in FONT for c in shape.text):
        pixel = abs(shape.height / 5)
        if (pixel >= 1 / _LIMIT and abs(shape.cu) <= _LIMIT and abs(shape.cv) <= _LIMIT):
            # Allow a spare half cell beyond the glyph grid for rounding.
            return (*_extent(shape.cu, 0, len(shape.text) * 2 * pixel),
                    *_extent(shape.cv, 0, 3 * pixel), shape.contains)
    # Invalid labels must still raise only when reached in drawing order.
    return -inf, inf, -inf, inf, shape.contains


def painter(face: Face, base: Rgb | None, marks: Sequence[Mark]) -> Callable[[Vec3], Rgb | None]:
    layers = [(*_prepare(mark.shape), mark.colour) for mark in reversed(marks)]

    def paint(p):
        u, v = face.local(p)
        if not (abs(u) <= _LIMIT and abs(v) <= _LIMIT):
            for mark in reversed(marks):
                if mark.shape.contains(u, v):
                    return mark.colour
            return base
        for left, right, bottom, top, contains, colour in layers:
            if left <= u <= right and bottom <= v <= top:
                if contains is None or contains(u, v):
                    return colour
        return base

    return paint
