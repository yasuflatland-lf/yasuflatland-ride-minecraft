"""Vector, plane and polygon operations for plates."""

import math
from typing import NamedTuple

Vec3 = tuple[float, float, float]


def js_round(x) -> int:
    # Python rounds ties to even. The JS prototype uses Math.round, which rounds ties up.
    return math.floor(x + 0.5)


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mul(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


def length(a):
    return math.hypot(*a)


def norm(a):
    return mul(a, 1 / (length(a) or 1))


def in_poly(x, y, poly):
    inside = False
    for i, (xi, yi) in enumerate(poly):
        xj, yj = poly[i - 1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
    return inside


def seg_dist(x, y, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    squared = dx * dx + dy * dy
    t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / squared)) if squared else 0
    return math.hypot(x - ax - t * dx, y - ay - t * dy)


class Face(NamedTuple):
    origin: Vec3
    u: Vec3
    v: Vec3

    def local(self, p: Vec3) -> tuple[float, float]:
        delta = sub(p, self.origin)
        return dot(delta, self.u), dot(delta, self.v)

    def at(self, u: float, v: float) -> Vec3:
        return add(self.origin, add(mul(self.u, u), mul(self.v, v)))

    def quad(self, u0, v0, u1, v1) -> list[Vec3]:
        return [self.at(u0, v0), self.at(u1, v0), self.at(u1, v1), self.at(u0, v1)]
