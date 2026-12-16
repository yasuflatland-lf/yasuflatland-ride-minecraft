"""Extrude (z, y) or (x, y) profiles into face-free Bedrock cubes in the build frame."""

import math
from typing import NamedTuple


_MAX_TURN_DEGREES = 170
_COLLINEAR_SINE = 1e-12


class _Span(NamedTuple):
    low: float
    high: float


class Span(_Span):
    __slots__ = ()

    def __new__(cls, low, high):
        if not low < high:
            raise ValueError("empty span")
        return super().__new__(cls, low, high)


class Plate(NamedTuple):
    origin: tuple
    size: tuple
    rotation: tuple | None = None
    pivot: tuple | None = None


def _delta(a, b):
    return b[0] - a[0], b[1] - a[1]


def _cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def _distance(p, a, b):
    ab, ap = _delta(a, b), _delta(a, p)
    along = _dot(ap, ab)
    if along <= 0:
        return math.hypot(*ap)
    if along >= _dot(ab, ab):
        return math.dist(p, b)
    return abs(_cross(ap, ab)) / math.hypot(*ab)


def simplify(points, tolerance):
    """Douglas-Peucker with distances to finite chords, in model pixels."""
    if tolerance < 0:
        raise ValueError("negative tolerance")
    points = list(points)
    if len(points) < 3:
        return points
    keep = {0, len(points) - 1}
    pending = [(0, len(points) - 1)]
    while pending:
        i, j = pending.pop()
        if j > i + 1:
            distance, k = max((_distance(points[k], points[i], points[j]), k)
                              for k in range(i + 1, j))
            if distance > tolerance:
                keep.add(k)
                pending.extend([(i, k), (k, j)])
    return [points[i] for i in sorted(keep)]


def _vector(plane, u, y, depth):
    xyz = (depth, y, u) if plane == "zy" else (u, y, depth)
    return tuple(round(value, 3) for value in xyz)


def _plate(a, b, thickness, span, plane, start, end):
    """Pivot on the outer edge so trim distances are local along the segment."""
    du, dy = _delta(a, b)
    length = math.hypot(du, dy)
    run = length - start - end
    if not du or not dy:
        # Opposite corners are the trimmed start and the inset end.
        u, v = du / length, dy / length
        first = a[0] + u * start, a[1] + v * start
        last = b[0] - u * end + v * thickness, b[1] - v * end - u * thickness
        origin = _vector(plane, min(first[0], last[0]), min(first[1], last[1]), span.low)
        w, h = (run, thickness) if du else (thickness, run)
        return Plate(origin, _vector(plane, w, h, span.high - span.low))

    angle = math.degrees(math.atan2(dy, du))
    rotation = _vector(plane, 0, 0, angle)
    return Plate(_vector(plane, a[0] + start, a[1] - thickness, span.low),
                 _vector(plane, run, thickness, span.high - span.low),
                 rotation, _vector(plane, *a, span.low))


def _edges(points, thickness, plane):
    if plane not in ("zy", "xy") or not thickness > 0:
        raise ValueError("expected a positive thickness and plane zy or xy")
    edges = list(zip(points, points[1:]))
    if not edges or any(a == b for a, b in edges):
        raise ValueError("expected nonzero segments")
    return edges


def edge_plates(line, thickness, span, plane):
    """Follow an open line with material on the right of each directed segment."""
    edges = _edges(line, thickness, plane)
    trims = [0]
    for a, b, c in zip(line, line[1:], line[2:]):
        before, after = _delta(a, b), _delta(b, c)
        cross, dot = _cross(before, after), _dot(before, after)
        if cross == 0 and dot < 0:
            raise ValueError("backtracking line")
        turn = math.atan2(cross, dot)
        if abs(turn) > math.radians(_MAX_TURN_DEGREES):
            raise ValueError(f"line turn exceeds {_MAX_TURN_DEGREES} degrees")
        trims.append(-thickness * math.tan(max(0, turn) / 2))
    trims.append(0)
    return [_plate(a, b, thickness, span, plane, trims[i], trims[i + 1])
            for i, (a, b) in enumerate(edges)]


def _clearance(edges):
    """Validate simplicity and return a conservative depth limit.

    Use the smallest gap inside or outside the outline between nonadjacent
    edges where at least one edge is slanted.
    """
    clearance = math.inf
    if len(edges) < 3 or sum(_cross(a, b) for a, b in edges) <= 0:
        raise ValueError("expected a counterclockwise outline")
    if len({a for a, b in edges}) != len(edges):
        raise ValueError("repeated outline vertex")
    for i, (a, b) in enumerate(edges):
        ab = _delta(a, b)
        for c, d in edges[i + 1:]:
            cd = _delta(c, d)
            if b == c or d == a:
                if _cross(ab, cd) == 0 and _dot(ab, cd) < 0:
                    raise ValueError("backtracking outline")
                continue
            gap = min(_distance(c, a, b), _distance(d, a, b),
                      _distance(a, c, d), _distance(b, c, d))
            if gap == 0 or (_cross(ab, _delta(a, c)) * _cross(ab, _delta(a, d)) < 0 and
                            _cross(cd, _delta(c, a)) * _cross(cd, _delta(c, b)) < 0):
                raise ValueError("self-crossing outline")
            if all(ab) or all(cd):
                clearance = min(clearance, gap)
    return clearance


def _trim(a, b, c):
    incoming, outgoing = _delta(a, b), _delta(b, c)
    cross = _cross(incoming, outgoing)
    # The exterior turn is pi minus the corner angle.
    return max(0, -_dot(incoming, outgoing) / cross) if cross > 0 else 0


def _strips(edges, thickness, width):
    along = 1 - width

    def height(edge, x):
        a, b = edge
        return a[along] + (x - a[width]) * (b[along] - a[along]) / (b[width] - a[width])

    cuts = sorted({a[width] for a, b in edges})
    result = []
    previous_sine = 0
    inset = 0.95 * thickness
    # Carry the exported boundary across subdivisions and polygon vertices.
    boundary = round(cuts[0], 3)
    for left, right in zip(cuts, cuts[1:]):
        bounds = [(a, b) for a, b in edges
                  if min(a[width], b[width]) <= left and max(a[width], b[width]) >= right]
        if len(bounds) != 2:
            raise ValueError("strip line crosses multiple intervals")
        lower, upper = sorted(bounds, key=lambda edge: height(edge, (left + right) / 2))
        sine = max(abs(b[along] - a[along]) / math.dist(a, b) for a, b in bounds)
        count = max(1, math.ceil((right - left) * sine / inset))
        step = (right - left) / count
        for i in range(count):
            start = left + i * step
            end = right if i + 1 == count else left + (i + 1) * step
            low = max(height(lower, start), height(lower, end))
            high = min(height(upper, start), height(upper, end))
            x, y = boundary, round(end, 3)
            boundary = y
            if y <= x or round(high - low, 3) <= 0:
                continue
            merged_sine = max(previous_sine, sine)
            if (result and (y - result[-1][0]) * merged_sine <= inset
                    and all(round(a, 3) == round(b, 3)
                            for a, b in zip(result[-1][1:], (x, low, high)))):
                x = result.pop()[0]
                previous_sine = merged_sine
            else:
                previous_sine = sine
            result.append((x, y, low, high))
    return result


def _corners(points):
    for i, point in enumerate(points):
        before = _delta(points[i - 1], point)
        after = _delta(point, points[(i + 1) % len(points)])
        scale = math.hypot(*before) * math.hypot(*after)
        if _dot(before, after) <= 0 or abs(_cross(before, after)) > _COLLINEAR_SINE * scale:
            yield point


def outline_plates(outline, thickness, span, plane, strips):
    """Fill a counterclockwise polygon monotone across the requested strips."""
    points = list(map(tuple, outline))
    if len(points) > 1 and points[0] == points[-1]:
        points.pop()
    points = list(_corners(points))
    edges = _edges(points + points[:1], thickness, plane)
    limit = _clearance(edges)
    if strips not in (plane[0], "y"):
        raise ValueError("strip axis must be in the panel plane")
    width = 0 if strips == "y" else 1
    trims = [_trim(points[i - 1], a, b) for i, (a, b) in enumerate(edges)]
    slants = [(i, a, b) for i, (a, b) in enumerate(edges) if all(_delta(a, b))]
    # On very short edges, leave at least 1% of the face between acute corner trims.
    for i, a, b in slants:
        trim = trims[i] + trims[(i + 1) % len(points)]
        if trim:
            limit = min(limit, 0.99 * math.dist(a, b) / trim)
    if thickness > limit:
        # Keep the reported limit usable even when decimal formatting rounds up.
        reported_limit = min(limit, float(f"{limit:.15g}"))
        raise ValueError(f"thickness {thickness} exceeds {reported_limit} for this outline")

    # Reverse each boundary edge to put the interior on its right.
    plates = [_plate(b, a, thickness, span, plane,
                     thickness * trims[(i + 1) % len(points)], thickness * trims[i])
              for i, a, b in slants]
    for x, y, low, high in _strips(edges, thickness, width):
        u, v, w, h = (x, low, y - x, high - low) if width == 0 else (low, x, high - low, y - x)
        plates.append(Plate(_vector(plane, u, v, span.low),
                            _vector(plane, w, h, span.high - span.low)))
    return plates
