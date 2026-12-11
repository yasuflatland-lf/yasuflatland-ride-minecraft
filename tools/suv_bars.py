"""Turn the straight bars that the frozen SUV paints into alpha-cut panels into tilted cubes.

The frozen export draws some thin members (the windshield frame, the A-pillar plates) as a flat
panel whose region image is cut by alpha. The shipped atlas keeps such a region at a fraction of a
texel per pixel, so a slanted bar about one pixel wide turns into a stair of texels. This step reads
the region mask, splits it into members and fits each member with one rotated cube of the panel's
thickness. A bar turns about the panel normal, so the panel's own rotation is kept.

A panel is replaced only when every member of its mask is a straight bar (its long edges stay within
`EDGE_TOLERANCE` pixels of a rectangle, and it is at most `MAX_BAR_WIDTH` wide) and at least one is
long, wide enough to show the stairs and slanted (`MIN_BAR_LENGTH`, `MIN_BAR_WIDTH`, `MIN_TILT`).
Curved or wide members, hairlines and tiny plates keep their region. Each bar is flat in the colour
the region had over it, which the paint pass dyes like any other body colour.
"""
import math
from collections.abc import Sequence
from typing import NamedTuple

from tool_loader import load_tool

suv_snapshot = load_tool("suv_snapshot")
read_png_bytes = load_tool("render_preview").read_png_bytes

THIN_MAX = 0.1  # A panel is at most this thick (spike pixels); the frozen plates are 0.04 to 0.07.
MIN_BAR_LENGTH = 9.0
MIN_BAR_WIDTH = 0.8
MAX_BAR_WIDTH = 2.5  # A wider member is a plate whose texel edge is a texel off, not a stair.
MIN_TILT = 3.0  # Degrees away from the panel's own axes.
EDGE_TOLERANCE = 0.4  # A bar's long edges may leave the mask by this much (pixels).
ALPHA_CUT = 128  # alphaTest 0.5 on an 8-bit alpha.
MIN_BAND_ROWS = 3  # A shorter band of rows is antialiasing, not a member.
SLICE = 1.0  # Pixels along a bar over which its edge error is measured.
END_FRACTION = 0.15  # Ends are cut square or flared, so only the middle of a bar is held to the tolerance.

# face: (u axis, u direction, v axis, v direction) of its region image, as three.js BoxGeometry lays
# a box face out. Image rows run from the top.
FACE_PLANES = {
    "px": (2, -1, 1, -1), "nx": (2, 1, 1, -1),
    "py": (0, 1, 2, 1), "ny": (0, 1, 2, -1),
    "pz": (0, 1, 1, -1), "nz": (0, -1, 1, -1),
}
FACE_NORMALS = {"px": 0, "nx": 0, "py": 1, "ny": 1, "pz": 2, "nz": 2}
REGIONS = suv_snapshot.TEMPLATE_DIR / "regions"


class Bar(NamedTuple):
    center: tuple[float, float]  # panel-local (u, v)
    turn: float  # degrees about the panel normal, away from the panel's own axes
    size: tuple[float, float]  # along the turned u and v axes
    length: float
    width: float
    error: float  # how far a long edge leaves the mask along the middle of the bar


def mask_pieces(alpha: Sequence[Sequence[int]]) -> list[list[tuple[int, int, int]]]:
    """Split a cut mask into members: rows that keep one run count form a band, and each run of it is a piece.

    A frame ring gives a header band, two posts, and a base band. A piece lists (row, start, end)."""
    rows = []
    for row in alpha:
        runs, x = [], 0
        while x < len(row):
            if row[x] >= ALPHA_CUT:
                start = x
                while x < len(row) and row[x] >= ALPHA_CUT:
                    x += 1
                runs.append((start, x))
            else:
                x += 1
        rows.append(runs)
    pieces, y = [], 0
    while y < len(rows):
        count, end = len(rows[y]), y
        while end < len(rows) and len(rows[end]) == count:
            end += 1
        if count and end - y >= MIN_BAND_ROWS:
            pieces += [[(r, *rows[r][k]) for r in range(y, end)] for k in range(count)]
        y = end
    return pieces


def fit_bar(points: Sequence[tuple[float, float]], cell: float) -> Bar:
    """The rotated rectangle of the same area as the cell centres `points` (panel units, `cell` wide).

    The long axis is turned to the panel axis it is closest to, so an aligned bar is not rotated."""
    n = len(points)
    mu = sum(p[0] for p in points) / n
    mv = sum(p[1] for p in points) / n
    suu = sum((p[0] - mu) ** 2 for p in points) / n
    svv = sum((p[1] - mv) ** 2 for p in points) / n
    suv = sum((p[0] - mu) * (p[1] - mv) for p in points) / n
    angle = 0.5 * math.atan2(2 * suv, suu - svv)
    du, dv = math.cos(angle), math.sin(angle)
    long_is_v = abs(dv) >= abs(du)
    if long_is_v:
        turn = math.atan2(-du, dv) if dv > 0 else math.atan2(du, -dv)
    else:
        turn = math.atan2(dv, du) if du > 0 else math.atan2(-dv, -du)
    # The turned u axis is (cos, sin) and the turned v axis (-sin, cos).
    u_axis, v_axis = (math.cos(turn), math.sin(turn)), (-math.sin(turn), math.cos(turn))
    long_axis, wide_axis = (v_axis, u_axis) if long_is_v else (u_axis, v_axis)
    coords = [((p[0] - mu) * long_axis[0] + (p[1] - mv) * long_axis[1],
               (p[0] - mu) * wide_axis[0] + (p[1] - mv) * wide_axis[1]) for p in points]
    half = cell / 2
    start, end = min(t for t, _ in coords) - half, max(t for t, _ in coords) + half
    middle = sum(s for _, s in coords) / n
    low_box = [min(p[a] for p in points) - half for a in (0, 1)]
    high_box = [max(p[a] for p in points) + half for a in (0, 1)]
    center_line = (mu + wide_axis[0] * middle, mv + wide_axis[1] * middle)
    width = n * cell * cell / (end - start)
    # A square end of a slanted bar has one corner past the cut the mask has. Shorten the bar until
    # its corners stay inside the mask's bounding box along the axis the bar mostly follows, then
    # take the width from the area again.
    a = 0 if abs(long_axis[0]) > abs(long_axis[1]) else 1
    for _ in range(2):
        reach_wide = abs(wide_axis[a]) * width / 2
        near = (low_box[a] - center_line[a] + reach_wide) / long_axis[a]
        far = (high_box[a] - center_line[a] - reach_wide) / long_axis[a]
        start, end = max(start, min(near, far)), min(end, max(near, far))
        width = n * cell * cell / (end - start)
    length = end - start
    margin = max(width, END_FRACTION * length)
    edges = {}
    for t, s in coords:
        k = int((t - start - margin) // SLICE)
        # Only whole slices between the ends count; a cut slice would look narrower than the bar.
        if 0 <= k < int((length - 2 * margin) / SLICE):
            low, high = edges.get(k, (s, s))
            edges[k] = (min(low, s), max(high, s))
    error = max((max(abs(low - half - (middle - width / 2)), abs(high + half - (middle + width / 2)))
                for low, high in edges.values()), default=0)
    reach = (start + end) / 2
    center = (mu + long_axis[0] * reach + wide_axis[0] * middle,
              mv + long_axis[1] * reach + wide_axis[1] * middle)
    size = (width, length) if long_is_v else (length, width)
    return Bar(center, math.degrees(turn), size, length, width, error)


def _mean_color(pixels, width, piece, tint):
    count = sum(end - start for _, start, end in piece)
    total = [0, 0, 0]
    for y, start, end in piece:
        for x in range(start, end):
            for i in range(3):
                total[i] += pixels[(y * width + x) * 4 + i] * tint[i] / 255
    return tuple(round(channel / count) for channel in total)


def plan_panel(cube, image):
    """The (bar, color) pairs that replace a thin cut panel, or None when it is not made of straight bars.

    `image` is the region as (width, height, rgba bytes)."""
    faces = [face for face in cube.faces if face is not None]
    if len(faces) != 1 or min(cube.size) > THIN_MAX or max(cube.size) < MIN_BAR_LENGTH:
        return None
    face = faces[0]
    if (face.map is None or face.alpha_test <= 0 or face.transparent or face.opacity < 1
            or FACE_NORMALS[face.face] != cube.size.index(min(cube.size))):
        return None
    u_axis, u_dir, v_axis, v_dir = FACE_PLANES[face.face]
    width, height, pixels = image
    size_u, size_v = cube.size[u_axis], cube.size[v_axis]
    alpha = [pixels[y * width * 4 + 3:(y + 1) * width * 4:4] for y in range(height)]
    cell = math.sqrt(size_u / width * size_v / height)
    tint = tuple(face.color.to_bytes(3, "big"))
    result = []
    for piece in mask_pieces(alpha):
        points = [(((x + 0.5) / width - 0.5) * size_u * u_dir, ((y + 0.5) / height - 0.5) * size_v * v_dir)
                  for y, start, end in piece for x in range(start, end)]
        bar = fit_bar(points, cell)
        if bar.width > MAX_BAR_WIDTH or bar.error > EDGE_TOLERANCE:
            return None
        result.append((bar, _mean_color(pixels, width, piece, tint)))
    slanted = any(bar.length >= MIN_BAR_LENGTH and bar.width >= MIN_BAR_WIDTH and abs(bar.turn) >= MIN_TILT
                  for bar, _ in result)
    return result if slanted else None


def bar_cube(source, bar, color, index):
    """`source` (a thin panel) replaced by one cube that follows `bar`, flat in `color`."""
    face = next(face for face in source.faces if face is not None)
    u_axis, _, v_axis, _ = FACE_PLANES[face.face]
    m = source.matrix
    axes = [m[4 * i:4 * i + 3] for i in range(3)]
    cos, sin = math.cos(math.radians(bar.turn)), math.sin(math.radians(bar.turn))
    turned = list(axes)
    turned[u_axis] = tuple(cos * a + sin * b for a, b in zip(axes[u_axis], axes[v_axis]))
    turned[v_axis] = tuple(-sin * a + cos * b for a, b in zip(axes[u_axis], axes[v_axis]))
    shift = [bar.center[0] * a + bar.center[1] * b for a, b in zip(axes[u_axis], axes[v_axis])]
    size = list(source.size)
    size[u_axis], size[v_axis] = bar.size
    matrix = (*turned[0], 0.0, *turned[1], 0.0, *turned[2], 0.0,
              *(m[12 + i] + shift[i] for i in range(3)), 1.0)
    flat = face._replace(color=int.from_bytes(bytes(color), "big"), alpha_test=0.0, map=None, map_meta=None)
    faces = tuple(flat if f is not None else None for f in source.faces)
    return source._replace(index=index, size=tuple(size), matrix=matrix, faces=faces)


def replace_straight_bars(snapshot):
    """The snapshot with every qualifying alpha-cut panel replaced by one cube per bar.

    The first bar keeps the panel's index; the others take the next unused ones."""
    cubes, spare = [], max(cube.index for cube in snapshot.cubes) + 1
    images = {}
    for cube in snapshot.cubes:
        plan = None
        face = next((f for f in cube.faces if f is not None), None)
        if (face and face.map and sum(f is not None for f in cube.faces) == 1
                and min(cube.size) <= THIN_MAX and max(cube.size) >= MIN_BAR_LENGTH):
            path = REGIONS / f"{face.map}.png"
            if path not in images:
                images[path] = read_png_bytes(path)
            plan = plan_panel(cube, images[path])
        if plan is None:
            cubes.append(cube)
            continue
        for k, (bar, color) in enumerate(plan):
            cubes.append(bar_cube(cube, bar, color, cube.index if k == 0 else spare))
            spare += k > 0
    return snapshot._replace(cubes=tuple(cubes))
