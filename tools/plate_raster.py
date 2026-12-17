"""Paint polygon plates on a texel grid."""

from bisect import bisect_right
from dataclasses import dataclass, field
from typing import Callable, NamedTuple, Sequence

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

    def _row(self, v, first, last) -> Callable[[float], bool] | None:
        crossings = []
        nearby = []
        for a, b in self._edges:
            # Match in_poly's direction and arithmetic even at a rounded crossing.
            xj, yj = a
            xi, yi = b
            if (yi > v) != (yj > v):
                x = (xj - xi) * (v - yi) / (yj - yi) + xi
                if x == x:  # A NaN never toggles the strict ray test.
                    crossings.append(x)

            # seg_dist subtracts t * dy with 0 <= t <= 1. Bound that rounded
            # residual at both endpoints, since (v - yj) - dy can differ from v - yi.
            start = v - yj
            end = start - (yi - yj)
            if not (start > self.bleed and end > self.bleed or
                    start < -self.bleed and end < -self.bleed):
                nearby.append((a, b))
        crossings.sort()
        # The lattice is monotone in either direction. A single interior span
        # containing both ends covers every column, including repeated values.
        if len(crossings) == 2:
            left, right = crossings
            if left <= first < right and left <= last < right:
                return None

        def covers(u):
            # Only crossings strictly to the right toggle parity.
            if (len(crossings) - bisect_right(crossings, u)) % 2:
                return True
            for a, b in nearby:
                if seg_dist(u, v, a, b) <= self.bleed:
                    return True
            return False

        return covers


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
    """Paint a plate. `paint` is a pure function of the point and may be called fewer times."""
    u0, v0, w, h = grid.u0, grid.v0, grid.width, grid.height
    tw, th = grid.columns, grid.rows
    rgba = bytearray(tw * th * 4)
    at = face.at
    columns = [u0 + ((i + 0.5) / tw) * w for i in range(tw)]

    sample_columns = None
    middle = -1

    def prepare_samples(j):
        nonlocal sample_columns, middle
        if sample_columns is None:
            sample_columns = [
                [u0 + ((i + (x + 0.5) / samples) / tw) * w for x in range(samples)]
                for i in range(tw)
            ]
            middle = samples // 2 if samples % 2 else -1
        rows = []
        for y in range(samples):
            v = v0 + ((j + (y + 0.5) / samples) / th) * h
            rows.append((v, outline._row(v, sample_columns[0][0], sample_columns[-1][-1])))
        return rows

    def mean_rgb(i, fallback, sample_rows):
        colors = []
        for y, (v, covers) in enumerate(sample_rows):
            for x, u in enumerate(sample_columns[i]):
                if x == y == middle:
                    color = fallback
                else:
                    color = paint(at(u, v)) if covers is None or covers(u) else None
                if color is not None and (len(color) < 4 or color[3] != 0):
                    colors.append(color[:3])
        if not colors:
            return fallback
        return tuple(js_round(sum(channel) / len(colors)) for channel in zip(*colors))

    for j in range(th):
        v = v0 + ((j + 0.5) / th) * h
        covers = outline._row(v, columns[0], columns[-1])
        sample_rows = None
        for i, u in enumerate(columns):
            col = paint(at(u, v)) if covers is None or covers(u) else None
            if col is not None:
                alpha = col[3] if len(col) > 3 and col[3] is not None else 255
                # Only the fixed pass can mix colours. Paint passes need exact palette greys.
                if samples > 1:
                    if sample_rows is None:
                        sample_rows = prepare_samples(j)
                    col = mean_rgb(i, col, sample_rows)
                offset = (j * tw + i) * 4
                # The prototype's Uint8Array truncates each channel and wraps it modulo 256.
                rgba[offset:offset + 4] = bytes(int(v) % 256 for v in (*col[:3], alpha))
    return Tex(tw, th, bytes(rgba))
