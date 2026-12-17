"""Build oriented solids and textured polygon plates in model pixels."""

import base64
import math
from functools import reduce
from typing import NamedTuple

from plate_geometry import Face, add, cross, dot, length, mul, norm, sub
# Generators still import these helpers from plate_kit, where they lived before plate_geometry.
from plate_geometry import in_poly, js_round, seg_dist
from plate_raster import Grid, Outline, Tex, rasterize


class Cube(NamedTuple):
    group: str
    center: tuple
    size: tuple
    basis: tuple
    color: tuple | None
    tex: Tex | None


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
        face = Face(c, ex, ey)
        poly = [face.local(p) for p in pts]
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
        if self.textures:
            grid = Grid(u0, v0, w, h, tw, th)
            tex = rasterize(face, Outline(poly, bleed), grid, paint, samples)
        else:
            tex = Tex(tw, th, bytes(tw * th * 4))
        center = face.at((u0 + u1) / 2, (v0 + v1) / 2)
        self.cubes.append(Cube(self._group, center, (w, h, thick), (ex, ey, ez), None, tex))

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
