"""Find repeated SUV details and bake approved moves into cutout plates.

The frozen model has no crossing runs, so mesh is an allowed kind but is
never detected. Orthographic AABB coverage tests silhouette relief without
needing textures or the face-cull occluder test.
"""

import argparse
import re
import sys
from collections import Counter, defaultdict
from collections.abc import Sequence
from functools import cache
from itertools import combinations, product
from math import ceil, floor
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

suv_snapshot = load_tool("suv_snapshot")
texture_io = load_tool("texture_io")
Snapshot = suv_snapshot.Snapshot
SnapshotCube = suv_snapshot.SnapshotCube
SnapshotFace = suv_snapshot.SnapshotFace

SILHOUETTE_RELIEF_PX = 1.5
PLATE_DEPTH_PX = 0.01
DENSITY = 4
GRID_PX = 0.5
ROW_TOLERANCE = 0.05
PITCH_TOLERANCE = 0.02
MIN_GAP = 0.01
AXES = (0, 1, 2)
PLANES = ((1, 2), (0, 2), (0, 1))
FACES = ("px", "nx", "py", "ny", "pz", "nz")
# Each entry holds the world axis and sign for right and down as seen from outside.
IMAGE_AXES = (
    ((2, -1), (1, -1)), ((2, 1), (1, -1)),
    ((0, 1), (2, 1)), ((0, 1), (2, -1)),
    ((0, 1), (1, -1)), ((0, -1), (1, -1)),
)
IDENTITY = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
OFF_DIAGONAL = (1, 2, 4, 6, 8, 9)
SPRING_SQUARENESS = 0.5
MATERIAL_TOLERANCE = 1e-6
FIXTURE = Path(__file__).resolve().parents[1] / "tests/tools/fixtures/suv-detail-candidates.json"


class Feature(NamedTuple):
    name: str
    cube_indices: tuple[int, ...]
    kind: str


class PlateSpec(NamedTuple):
    face: str
    size_px: tuple[float, float]
    region: str


class DetailMove(NamedTuple):
    feature: Feature
    plate: PlateSpec


class _Bounds(NamedTuple):
    lo: suv_snapshot.Point
    hi: suv_snapshot.Point

    def extent(self, axis):
        return self.hi[axis] - self.lo[axis]

    def centre(self, axis):
        return (self.hi[axis] + self.lo[axis]) / 2


def _corners(cube):
    matrix = cube.matrix
    return tuple(
        tuple(matrix[12 + axis] + sum(matrix[4 * i + axis] * local[i] for i in AXES)
              for axis in AXES)
        for local in product(*[(-size / 2, size / 2) for size in cube.size])
    )


def _bounds(points):
    coordinates = tuple(zip(*points))
    return _Bounds(tuple(map(min, coordinates)), tuple(map(max, coordinates)))


def _enclose(boxes):
    return _bounds(point for box in boxes for point in box)


class _Components:
    def __init__(self, count):
        self.parents = list(range(count))

    def root(self, index):
        while self.parents[index] != index:
            self.parents[index] = self.parents[self.parents[index]]
            index = self.parents[index]
        return index

    def join(self, left, right):
        self.parents[self.root(right)] = self.root(left)

    def groups(self, values):
        groups = defaultdict(list)
        for index, value in enumerate(values):
            groups[self.root(index)].append(value)
        return groups.values()


def _rows(group, axis):
    first, second = (12 + i for i in PLANES[axis])
    ordered = sorted(group, key=lambda cube: cube.matrix[first])
    components = _Components(len(ordered))
    for i, cube in enumerate(ordered):
        for j in range(i + 1, len(ordered)):
            other = ordered[j]
            if other.matrix[first] - cube.matrix[first] > ROW_TOLERANCE:
                break
            if abs(other.matrix[second] - cube.matrix[second]) <= ROW_TOLERANCE:
                components.join(i, j)
    return components.groups(ordered)


class _Run(NamedTuple):
    cubes: tuple[SnapshotCube, ...]
    axis: int
    pitch: float
    start: float
    bounds: _Bounds


def _runs(row, axis, bounds, min_count):
    row.sort(key=lambda cube: (cube.matrix[12 + axis], cube.index))
    positions = [cube.matrix[12 + axis] for cube in row]
    extents = [bounds[cube.index].extent(axis) for cube in row]
    start = 0
    while start + min_count <= len(row):
        pitch = positions[start + 1] - positions[start]
        if pitch <= ROW_TOLERANCE or pitch - extents[start] <= MIN_GAP:
            start += 1
            continue
        end = start + 1
        while end < len(row):
            step = positions[end] - positions[end - 1]
            if (abs(step - pitch) > PITCH_TOLERANCE or step <= ROW_TOLERANCE
                    or step - max(extents[end - 1], extents[end]) <= MIN_GAP
                    or pitch - extents[end] <= MIN_GAP):
                break
            end += 1
        if end - start >= min_count:
            cubes = tuple(row[start:end])
            yield _Run(cubes, axis, pitch, positions[start],
                       _enclose(bounds[cube.index] for cube in cubes))
            start = end
        else:
            start += 1


def _nearby(left, right):
    return all(max(left.lo[i] - right.hi[i], right.lo[i] - left.hi[i]) <= ROW_TOLERANCE
               for i in AXES)


def _alternates(cubes):
    tilts = [max((cube.matrix[i] for i in OFF_DIAGONAL), key=abs) for cube in cubes]
    return all(abs(tilt) > 1e-3 for tilt in tilts) and all(
        (left > 0) != (right > 0) for left, right in zip(tilts, tilts[1:])
    )


def _stacked_discs(run):
    # A coil spring is a stack of tilted square discs thin along the run axis.
    thickness = run.cubes[0].size[run.axis]
    footprint = [run.cubes[0].size[i] for i in PLANES[run.axis]]
    return (min(footprint) >= SPRING_SQUARENESS * max(footprint)
            and thickness <= min(footprint) / 2)


def _kind(run, cubes, bounds):
    if cubes[0].bone.startswith("wheel_"):
        return "lugs"
    if any(abs(value - expected) > 1e-3 for cube in cubes
           for value, expected in zip(cube.matrix[:12], IDENTITY[:12])):
        # Roof ribs carry one slight tilt, so only a sign-alternating tilt is a stack of
        # slats or coils.
        if _alternates(run.cubes):
            return "springs" if _stacked_discs(run) else "louvres"
    if max(bounds[cube.index].extent(run.axis) for cube in cubes) <= run.pitch / 2:
        return "ribs" if max(cube.size[i] for cube in cubes for i in PLANES[run.axis]) >= 8 else "slots"
    return "bands"


def find_repeated(cubes: Sequence[SnapshotCube], min_count: int = 4) -> list[Feature]:
    if min_count < 2:
        raise ValueError("A repeated run needs at least two cubes")
    bounds = {cube.index: _bounds(_corners(cube)) for cube in cubes}
    groups = defaultdict(list)
    for cube in cubes:
        groups[cube.bone, tuple(round(size, 2) for size in cube.size)].append(cube)

    run_groups = defaultdict(list)
    for (bone, _), group in groups.items():
        if len(group) >= min_count:
            for axis in AXES:
                for row in _rows(group, axis):
                    for run in _runs(row, axis, bounds, min_count):
                        run_groups[bone, axis, len(run.cubes)].append(run)

    features = []
    for (bone, _, _), runs in run_groups.items():
        components = _Components(len(runs))
        for i, j in combinations(range(len(runs)), 2):
            left, right = runs[i], runs[j]
            if (abs(left.pitch - right.pitch) <= PITCH_TOLERANCE
                    and abs(left.start - right.start) <= ROW_TOLERANCE
                    and _nearby(left.bounds, right.bounds)):
                components.join(i, j)
        for merged in components.groups(runs):
            members = sorted({cube.index: cube for run in merged for cube in run.cubes}.values(),
                             key=lambda cube: cube.index)
            indices = tuple(cube.index for cube in members)
            first_run = min(merged, key=lambda run: min(cube.index for cube in run.cubes))
            kind = _kind(first_run, members, bounds)
            features.append(Feature(f"{kind}_{bone}_{indices[0]}", indices, kind))
    return sorted(features, key=lambda feature: (feature.cube_indices[0], feature.cube_indices))


def _cell_ranges(box):
    for lo, hi in zip(box.lo, box.hi):
        start = floor(lo / GRID_PX)
        yield range(start, max(start + 1, ceil(hi / GRID_PX)))


class _Coverage:
    def __init__(self, snapshot):
        self.bounds = tuple(_bounds(_corners(cube)) for cube in snapshot.cubes)
        self.ranges = tuple(tuple(_cell_ranges(box)) for box in self.bounds)
        self.views = tuple(self._view(u, v, range(len(self.bounds))) for u, v in PLANES)

    def _view(self, u, v, indices):
        cells = Counter()
        for index in indices:
            ranges = self.ranges[index]
            cells.update(product(ranges[u], ranges[v]))
        return cells

    def silhouette(self, indices):
        radius = floor(SILHOUETTE_RELIEF_PX / GRID_PX)
        offsets = tuple(product(range(-radius, radius + 1), repeat=2))
        for (u, v), full in zip(PLANES, self.views):
            removed = self._view(u, v, indices)
            for (x, y), count in removed.items():
                if count == full[x, y] and not any(
                    full[x + dx, y + dy] > removed[x + dx, y + dy] for dx, dy in offsets
                ):
                    return True
        return False


def candidate_report(features: Sequence[Feature], snapshot: Snapshot) -> list[dict]:
    coverage = _Coverage(snapshot)
    report = []
    for feature in features:
        indices = feature.cube_indices
        cubes = [snapshot.cubes[index] for index in indices]
        box = _enclose(coverage.bounds[index] for index in indices)
        report.append({
            "name": feature.name,
            "kind": feature.kind,
            "bone": cubes[0].bone,
            "cubes": len(cubes),
            "facesSaved": sum(face is not None for cube in cubes for face in cube.faces) - 1,
            "silhouette": coverage.silhouette(indices),
            "bbox": {"min": [round(value, 3) for value in box.lo],
                     "max": [round(value, 3) for value in box.hi]},
        })
    return report


def plate_for(feature: Feature, snapshot: Snapshot) -> PlateSpec:
    bounds = tuple(_bounds(_corners(cube)) for cube in snapshot.cubes)
    box = _enclose(bounds[index] for index in feature.cube_indices)
    model = _enclose(bounds)
    limit = min(map(box.extent, AXES)) * 1.25

    def offset(axis):
        half = model.extent(axis) / 2
        return (box.centre(axis) - model.centre(axis)) / half if half else 0

    axis = max((axis for axis in AXES if box.extent(axis) <= limit),
               key=lambda axis: abs(offset(axis)))
    face = FACES[2 * axis + (offset(axis) < 0)]
    return PlateSpec(face, tuple(box.extent(i) for i in PLANES[axis]), f"plate_{feature.name}")


def _cross(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _half_hull(points):
    hull = []
    for point in points:
        while len(hull) >= 2 and _cross(hull[-2], hull[-1], point) <= 0:
            hull.pop()
        hull.append(point)
    return hull


def _source_face(cube, axis, sign):
    slot = max(range(len(FACES)),
               key=lambda i: sign * (1 - 2 * (i % 2)) * cube.matrix[4 * (i // 2) + axis])
    return cube.faces[slot] or next((face for face in cube.faces if face is not None), None)


@cache
def _region_rgb(region):
    path = suv_snapshot.TEMPLATE_DIR / "regions" / f"{region}.png"
    _, _, rgba = load_tool("render_preview").read_png_bytes(path)
    alpha = rgba[3::4]
    weight = sum(alpha)
    if not weight:
        return (0, 0, 0)
    return tuple(sum(channel * a for channel, a in zip(rgba[i::4], alpha)) / weight
                 for i in range(3))


def _face_rgba(face):
    rgb = tuple((face.color >> shift) & 255 for shift in (16, 8, 0))
    if face.map is not None:
        rgb = tuple(round(channel * average / 255)
                    for channel, average in zip(rgb, _region_rgb(face.map)))
    return bytes((*rgb, round(face.opacity * 255)))


def render_plate(cubes: Sequence[SnapshotCube], plate: PlateSpec) -> tuple[int, int, bytes]:
    slot = FACES.index(plate.face)
    axis, sign = slot // 2, 1 - 2 * (slot % 2)
    (u, u_sign), (v, v_sign) = IMAGE_AXES[slot]
    corners = {cube.index: _corners(cube) for cube in cubes}
    box = _bounds(point for points in corners.values() for point in points)
    width, height = (max(1, ceil(box.extent(i) * DENSITY)) for i in (u, v))
    u_min = min(u_sign * box.lo[u], u_sign * box.hi[u])
    v_min = min(v_sign * box.lo[v], v_sign * box.hi[v])
    us = [u_min + (x + 0.5) * box.extent(u) / width for x in range(width)]
    vs = [v_min + (y + 0.5) * box.extent(v) / height for y in range(height)]
    rgba = bytearray(width * height * 4)

    for cube in sorted(cubes, key=lambda cube: (sign * cube.matrix[12 + axis], cube.index)):
        source = _source_face(cube, axis, sign)
        if source is None:
            continue
        colour = _face_rgba(source)
        points = sorted({(u_sign * point[u], v_sign * point[v]) for point in corners[cube.index]})
        hull = _half_hull(points)[:-1] + _half_hull(reversed(points))[:-1]
        if len(hull) < 3:
            continue
        edges = tuple(zip(hull, hull[1:] + hull[:1]))
        bottom = max(point[1] for point in hull)
        top = min(point[1] for point in hull)
        for y, v_pos in enumerate(vs):
            if not top <= v_pos <= bottom:
                continue
            for x, u_pos in enumerate(us):
                if points[0][0] <= u_pos <= points[-1][0] and all(
                    _cross(a, b, (u_pos, v_pos)) >= 0 for a, b in edges
                ):
                    pixel = (y * width + x) * 4
                    rgba[pixel:pixel + 4] = colour
    return width, height, bytes(rgba)


def _plate_material(cubes, axis, sign, name):
    """Return the roughness, metalness and emissive shared by the outward faces."""
    faces = [face for cube in cubes if (face := _source_face(cube, axis, sign)) is not None]
    if not faces:
        return 1.0, 0.0, 0
    first = faces[0]
    for face in faces:
        if (abs(face.roughness - first.roughness) > MATERIAL_TOLERANCE
                or abs(face.metalness - first.metalness) > MATERIAL_TOLERANCE
                or face.emissive != first.emissive):
            raise ValueError(f"{name}: mixed material on plate")
    return first.roughness, first.metalness, first.emissive


def _plate_cube(cubes, plate, box, material):
    slot = FACES.index(plate.face)
    axis, sign = slot // 2, 1 - 2 * (slot % 2)
    centre = [box.centre(i) for i in AXES]
    outer = box.hi[axis] if sign > 0 else box.lo[axis]
    centre[axis] = outer - sign * PLATE_DEPTH_PX / 2
    size = [box.extent(i) for i in AXES]
    size[axis] = PLATE_DEPTH_PX
    width, height, rgba = render_plate(cubes, plate)
    first = cubes[0]
    roughness, metalness, emissive = material
    faces = [None] * len(FACES)
    faces[slot] = SnapshotFace(
        plate.face, 0xFFFFFF, roughness, metalness, emissive, 1.0, True,
        0.5, plate.region, {"w": width, "h": height, "repeat": [1, 1], "offset": [0, 0],
                             "wrap": [1000, 1000], "flipY": True, "rgba": rgba},
    )
    return SnapshotCube(first.index, first.bone, first.groups, tuple(size),
                        IDENTITY[:12] + (*centre, 1), tuple(faces))


def apply_moves(snapshot: Snapshot, moves: Sequence[DetailMove]) -> Snapshot:
    if not moves:
        return snapshot
    removed = set()
    coverage = _Coverage(snapshot)
    validated = []
    for feature, plate in moves:
        indices = tuple(sorted(feature.cube_indices))
        if not indices or any(not 0 <= index < len(snapshot.cubes) for index in indices):
            raise ValueError(f"{feature.name}: invalid cube indices")
        if len(set(indices)) != len(indices) or removed.intersection(indices):
            raise ValueError(f"{feature.name}: moves share cubes")
        if plate.face not in FACES:
            raise ValueError(f"{feature.name}: invalid plate face {plate.face}")
        axis = FACES.index(plate.face) // 2
        box = _enclose(coverage.bounds[index] for index in indices)
        if len(plate.size_px) != 2 or not all(
            abs(size - box.extent(i)) <= 1e-3 for size, i in zip(plate.size_px, PLANES[axis])
        ):
            raise ValueError(f"{feature.name}: plate size differs from feature bounds")
        if coverage.silhouette(indices):
            raise ValueError(f"{feature.name}: feature defines the silhouette")
        material = _plate_material(tuple(snapshot.cubes[index] for index in indices),
                                   axis, 1 - 2 * (FACES.index(plate.face) % 2), feature.name)
        removed.update(indices)
        validated.append((indices, plate, box, material))

    # Each move passes against the full model, but rows that cover each other can
    # still uncover the outline together.
    if coverage.silhouette(tuple(sorted(removed))):
        raise ValueError("moves together define the silhouette")

    replacements = {
        indices[0]: _plate_cube(tuple(snapshot.cubes[index] for index in indices), plate, box,
                                material)
        for indices, plate, box, material in validated
    }
    cubes = (replacements.get(index, cube) for index, cube in enumerate(snapshot.cubes)
             if index in replacements or index not in removed)
    return snapshot._replace(cubes=tuple(cube._replace(index=index) for index, cube in enumerate(cubes)))


class _ReportOutputs(texture_io.Outputs):
    def _json(self, path, data):
        # Biome keeps the three-component bounds on one line.
        vectors = re.sub(r'(?m)^(      "(?:min|max)": )\[\n((?:        .+\n){3})      \]',
                         lambda match: match[1] + "[" + " ".join(match[2].split()) + "]",
                         data)
        super()._json(path, vectors)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    snapshot = suv_snapshot.load()
    out = _ReportOutputs(args.check, report_writes=True)
    out.fixture_json(FIXTURE, candidate_report(find_repeated(snapshot.cubes), snapshot))
    out.finish("SUV detail candidates are stale. Run `python3 -I tools/suv_detail.py`:",
               "SUV detail candidates are up to date")


if __name__ == "__main__":
    main()
