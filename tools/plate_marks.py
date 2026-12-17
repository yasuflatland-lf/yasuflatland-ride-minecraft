"""Paint shapes in the local coordinates of a flat plate."""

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
