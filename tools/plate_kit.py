"""Build oriented solids and textured polygon plates in model pixels."""

import base64
import math
from functools import reduce
from typing import NamedTuple


class Tex(NamedTuple):
    w: int
    h: int
    rgba: bytes


class Cube(NamedTuple):
    group: str
    center: tuple
    size: tuple
    basis: tuple
    color: tuple | None
    tex: Tex | None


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


def mirror_x(p):
    return (-p[0], p[1], p[2])


def both(fn):
    fn(lambda p: p)
    fn(mirror_x)


def lerp(table, t):
    if t <= table[0][0]:
        return table[0][1]
    for (t0, v0), (t1, v1) in zip(table, table[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return table[-1][1]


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


class Kit:
    def __init__(self, *, textures: bool = True):
        self.textures = textures
        self.cubes: list[Cube] = []
        self._group = "body"

    def group(self, name):
        self._group = name

    def box(self, a, b, color, basis=None):
        axes = ((1, 0, 0), (0, 1, 0), (0, 0, 1)) if basis is None else tuple(map(tuple, basis))
        size = tuple(abs(v) for v in sub(b, a))
        self.cubes.append(Cube(self._group, mul(add(a, b), 0.5), size, axes, tuple(color), None))

    def bar(self, a, b, w, h, color):
        d = sub(b, a)
        ez = norm(d)
        ref = (1, 0, 0) if abs(ez[1]) > 0.95 else (0, 1, 0)
        ex = norm(cross(ref, ez))
        size = (w, h, length(d) + min(w, h) * 0.5)
        self.cubes.append(Cube(self._group, mul(add(a, b), 0.5), size,
                               (ex, cross(ez, ex), ez), tuple(color), None))

    def tube(self, pts, w, color):
        for a, b in zip(pts, pts[1:]):
            self.bar(a, b, w, w, color)

    def flat(self, pts, paint, res=4, thick=0.12, bleed=0.12, axis=None, margin=None, min_extent=0,
             density_limit=None, min_area=0.025, *, samples: int = 1):
        if type(samples) is not int or samples < 1:
            raise ValueError("samples must be a positive integer")
        edges = [(p, pts[(i + 1) % len(pts)]) for i, p in enumerate(pts)]
        n = (0, 0, 0)
        for p, q in edges:
            n = add(n, cross(p, q))
        # Small bevels and end caps can disappear without an error when their area is below min_area.
        if length(n) < 2 * min_area:
            return
        ez = norm(n)
        direction = axis or max((sub(q, p) for p, q in edges), key=length)
        ex = norm(sub(direction, mul(ez, dot(direction, ez))))
        ey = cross(ez, ex)
        c = mul(reduce(add, pts), 1 / len(pts))
        poly = [(dot(sub(p, c), ex), dot(sub(p, c), ey)) for p in pts]
        us, vs = zip(*poly)
        # The default bleed can paint beyond the outline and make a small silhouette ragged.
        margin = bleed if margin is None else margin
        u0, u1 = min(us) - margin, max(us) + margin
        v0, v1 = min(vs) - margin, max(vs) + margin
        # Keeping the padding symmetric preserves the lattice centre on narrow bevels.
        pu = max(0, min_extent-(u1-u0))/2
        pv = max(0, min_extent-(v1-v0))/2
        u0, u1, v0, v1 = u0-pu, u1+pu, v0-pv, v1+pv
        w, h = u1 - u0, v1 - v0
        tw, th = max(2, math.ceil(w * res)), max(2, math.ceil(h * res))
        if density_limit is not None:
            tw = min(tw, max(1, math.floor(w * density_limit)))
            th = min(th, max(1, math.floor(h * density_limit)))
        rgba = bytearray(tw * th * 4)
        outline = list(zip(poly, poly[1:] + poly[:1]))

        def sample(u, v):
            if in_poly(u, v, poly) or any(seg_dist(u, v, a, b) <= bleed for a, b in outline):
                return paint(add(c, add(mul(ex, u), mul(ey, v))))
            return None

        def mean_rgb(i, j, fallback):
            colors = []
            for y in range(samples):
                v = v0 + ((j + (y + 0.5) / samples) / th) * h
                for x in range(samples):
                    u = u0 + ((i + (x + 0.5) / samples) / tw) * w
                    color = sample(u, v)
                    if color is not None and (len(color) < 4 or color[3] != 0):
                        colors.append(color[:3])
            if not colors:
                return fallback
            return tuple(js_round(sum(channel) / len(colors)) for channel in zip(*colors))

        if self.textures:
            for j in range(th):
                v = v0 + ((j + 0.5) / th) * h
                for i in range(tw):
                    u = u0 + ((i + 0.5) / tw) * w
                    col = sample(u, v)
                    if col is not None:
                        alpha = col[3] if len(col) > 3 and col[3] is not None else 255
                        # Only the fixed pass can mix colours. Paint passes need exact palette greys.
                        if samples > 1:
                            col = mean_rgb(i, j, col)
                        offset = (j * tw + i) * 4
                        # The prototype's Uint8Array truncates each channel and wraps it modulo 256.
                        rgba[offset:offset + 4] = bytes(int(v) % 256 for v in (*col[:3], alpha))
        center = add(c, add(mul(ex, (u0 + u1) / 2), mul(ey, (v0 + v1) / 2)))
        self.cubes.append(Cube(self._group, center, (w, h, thick), (ex, ey, ez),
                               None, Tex(tw, th, bytes(rgba))))

    def quad(self, a, b, c, d, paint, **opt):
        normal = norm(cross(sub(c, a), sub(d, b)))
        # Below 0.12 px of separation between the diagonals, flat projects the quad as one plate.
        # Adjacent plates can project their shared corners to different positions.
        if abs(dot(sub(b, a), normal)) < 0.12:
            self.flat([a, b, c, d], paint, **opt)
        else:
            self.flat([a, b, c], paint, **opt)
            self.flat([a, c, d], paint, **opt)

    def strip(self, row_a, row_b, paint, **opt):
        for i in range(len(row_a) - 1):
            self.quad(row_a[i], row_a[i + 1], row_b[i + 1], row_b[i], paint, **opt)


def to_json(cubes) -> dict:
    def vector(values):
        # JSON.stringify serializes negative zero as 0.
        return [0 if v == 0 else v for v in values]

    records = []
    for cube in cubes:
        record = {"group": cube.group, "center": vector(cube.center), "size": vector(cube.size),
                  "basis": [vector(axis) for axis in cube.basis]}
        if cube.tex is None:
            record["color"] = list(cube.color)
        else:
            w, h, rgba = cube.tex
            record["tex"] = {"w": w, "h": h, "rgba": base64.b64encode(rgba).decode("ascii")}
        records.append(record)
    return {"frame": "px; forward +z, starboard +x, y=0 keel", "cubes": records}
