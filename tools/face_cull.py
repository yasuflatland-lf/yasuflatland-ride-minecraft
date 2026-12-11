"""Cull model faces buried inside an opaque cube of the same bone."""

from collections import defaultdict
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from fnmatch import fnmatchcase
from itertools import product
from math import ceil, floor, ulp
from pathlib import Path

from cube_tilt import apply_matrix, cube_matrix
from face_sides import face_side
from geometry_passes import keep_faces

_CELL_SIZE = 4
_LATERAL_TOLERANCE = 1e-6
_IDENTITY = cube_matrix((0, 0, 0))


@dataclass(frozen=True)
class CullPolicy:
    excluded_bones: tuple[str, ...]
    occluder_opaque: Callable[[str, dict], bool]
    epsilon: float = 1e-3
    protected_cube: Callable[[str, dict], bool] = lambda bone, cube: False


@dataclass(frozen=True)
class CullResult:
    geometry: dict
    removed_faces: int
    removed_cubes: int
    index_map: dict[tuple[str, int], int | None]


class _Box:
    def __init__(self, cube):
        self.lo = cube["origin"]
        self.hi = [lo + size for lo, size in zip(self.lo, cube["size"])]
        self.pivot = cube.get("pivot", self.lo)
        rotation = cube.get("rotation", (0, 0, 0))
        self.rotation = cube_matrix(rotation) if any(rotation) else _IDENTITY
        self.inverse = tuple(zip(*self.rotation))
        self.coordinate_scale = max(abs(value) for value in (*self.lo, *self.hi, *self.pivot))
        self.local_corners = [
            [self.hi[axis] if corner & (1 << axis) else self.lo[axis] for axis in range(3)]
            for corner in range(8)
        ]
        self.corners = [self.to_world(point) for point in self.local_corners]
        self.bounds = _bounds(self.corners)

    def _transform(self, matrix, point):
        if self.rotation is _IDENTITY:
            return point
        offset = [value - pivot for value, pivot in zip(point, self.pivot)]
        return [pivot + value for pivot, value in zip(self.pivot, apply_matrix(matrix, offset))]

    def to_world(self, point):
        return self._transform(self.rotation, point)

    def shifted_face(self, side, epsilon):
        face = face_side(side)
        axis, end = face.axis, face.end
        points = []
        for corner, local_point in enumerate(self.local_corners):
            if ((corner >> axis) & 1) == end:
                point = local_point.copy()
                point[axis] += epsilon if end else -epsilon
                points.append(point)
        return axis, points

    def contains(self, source, axis, points, world_points):
        if self.rotation == source.rotation and (self.pivot == source.pivot or self.rotation is _IDENTITY):
            # A round trip through world space can turn exact contact into an interior point.
            local_points = points
            normal_axis = axis
            roundoff = 0
        else:
            local_points = [self._transform(self.inverse, point) for point in world_points]
            local_normal = apply_matrix(self.inverse, [row[axis] for row in source.rotation])
            # For oblique faces, the largest component gives the normal axis in this box.
            normal_axis = max(range(3), key=lambda i: abs(local_normal[i]))
            # Keep the face when the normal coordinate is within roundoff of contact.
            roundoff = 8 * ulp(max(self.coordinate_scale, source.coordinate_scale))
        for point in local_points:
            for i, (value, lo, hi) in enumerate(zip(point, self.lo, self.hi)):
                if i == normal_axis:
                    if not lo + roundoff < value < hi - roundoff:
                        return False
                elif not lo - _LATERAL_TOLERANCE <= value <= hi + _LATERAL_TOLERANCE:
                    return False
        return True


def _grid_cell(point):
    return tuple(floor(value / _CELL_SIZE) for value in point)


def _bounds(points):
    xs, ys, zs = zip(*points)
    return min(xs), min(ys), min(zs), max(xs), max(ys), max(zs)


def _contains_bounds(outer, inner):
    x0, y0, z0, x1, y1, z1 = outer
    a0, b0, c0, a1, b1, c1 = inner
    return x0 <= a0 and y0 <= b0 and z0 <= c0 and a1 <= x1 and b1 <= y1 and c1 <= z1


def _occluder_grid(boxes, indices):
    grid = defaultdict(set)
    # Allow for the lateral tolerance even when rotated onto several world axes.
    padding = 2 * _LATERAL_TOLERANCE
    for index in indices:
        bounds = boxes[index].bounds
        low = _grid_cell(value - padding for value in bounds[:3])
        high = _grid_cell(value + padding for value in bounds[3:])
        for cell in product(*(range(lo, hi + 1) for lo, hi in zip(low, high))):
            grid[cell].add(index)
    return grid


def _midpoint(p, q):
    return tuple((x + y) / 2 for x, y in zip(p, q))


def union_covered_faces(cubes, targets, occluders, epsilon):
    """Yield each target index, its covered sides, and the occluder indices that cover
    at least one whole quarter of any covered side.
    """
    boxes = {i: _Box(cubes[i]) for i in set(targets) | set(occluders)}
    grid = _occluder_grid(boxes, occluders)
    for i in targets:
        box = boxes[i]
        covered = []
        witnesses = set()
        for side in cubes[i]["uv"]:
            axis, corners = box.shifted_face(side, epsilon)
            # Four quarter faces share nine points. Requiring each quarter to fit
            # one convex box also rules out gaps between the sample points.
            a, b, c, d = corners
            ab, ac, bd, cd, centre = (_midpoint(p, q) for p, q in
                                      ((a, b), (a, c), (b, d), (c, d), (a, d)))
            points = [a, b, c, d, ab, ac, bd, cd, centre]
            owners = []
            for point in points:
                world = box.to_world(point)
                owners.append({j for j in grid.get(_grid_cell(world), ()) if j != i
                               and _contains_bounds(boxes[j].bounds, (*world, *world))
                               and boxes[j].contains(box, axis, [point], [world])})
                if not owners[-1]:
                    break
            else:
                quarter_owners = [set.intersection(*(owners[k] for k in quarter)) for quarter in
                                  ((0, 4, 5, 8), (1, 4, 6, 8), (2, 5, 7, 8), (3, 6, 7, 8))]
                if all(quarter_owners):
                    covered.append(side)
                    witnesses.update(*quarter_owners)
        yield i, covered, witnesses


def _cull_bone(bone_name, cubes, faces, policy, on_buried):
    boxes = {index: _Box(cubes[index]) for index in faces}
    solid = [index for index in faces if all(size > 0 for size in cubes[index]["size"])]
    # The grid admits all nearby boxes. Reject candidates that cannot contain the
    # shifted face before transforming its corners into the candidate's frame.
    padding = 2 * _LATERAL_TOLERANCE + 32 * ulp(max(
        (box.coordinate_scale for box in boxes.values()), default=0))
    padded = {
        index: tuple(value + offset for value, offset in zip(
            boxes[index].bounds, (-padding,) * 3 + (padding,) * 3))
        for index in solid
    }
    active = {index: cubes[index] for index in faces}

    # Culling a face can change the result of an opacity check on the remaining UVs.
    while active:
        opaque = [
            index for index in solid
            if index in active and policy.occluder_opaque(bone_name, active[index])
        ]
        if not opaque:
            break
        grid = _occluder_grid(boxes, opaque)
        removals = []
        for index, cube in active.items():
            if policy.protected_cube(bone_name, cube):
                continue
            box = boxes[index]
            for side in cube["uv"]:
                axis, points = box.shifted_face(side, policy.epsilon)
                world_points = [box.to_world(point) for point in points]
                cells = [grid.get(_grid_cell(point), set()) for point in world_points]
                candidates = cells[0].intersection(*cells[1:]) - {index}
                bounds = _bounds(world_points)
                for other in sorted(candidates):
                    if (_contains_bounds(padded[other], bounds)
                            and boxes[other].contains(box, axis, points, world_points)):
                        removals.append((index, side))
                        if on_buried:
                            on_buried(bone_name, index, side, other)
                        break
        if not removals:
            break
        changed = set()
        for index, side in removals:
            faces[index].remove(side)
            changed.add(index)
        for index in sorted(changed):
            if faces[index]:
                original = cubes[index]
                uv = {side: face for side, face in original["uv"].items() if side in faces[index]}
                active[index] = {**original, "uv": uv}
            else:
                del active[index]


def cull_buried_faces(geometry: dict, policy: CullPolicy, *, on_buried=None) -> CullResult:
    """Copy one geometry entry and report removed faces and original cube indices."""
    kept = {}
    index_map = {}
    removed_faces = removed_cubes = 0
    for bone_index, bone in enumerate(geometry["bones"]):
        name = bone["name"]
        cubes = bone.get("cubes", [])
        faces = {}
        for index, cube in enumerate(cubes):
            uv = cube.get("uv", {})
            if not isinstance(uv, dict):
                raise ValueError(f"bone {name!r} cube {index}: per-face uv is required")
            if uv:
                faces[index] = set(uv)
        if not any(fnmatchcase(name, pattern) for pattern in policy.excluded_bones):
            _cull_bone(name, cubes, faces, policy, on_buried)
        new_index = 0
        for index, cube in enumerate(cubes):
            names = faces.get(index, ())
            removed_faces += len(cube.get("uv", {})) - len(names)
            if names:
                kept[bone_index, index] = names
                index_map[name, index] = new_index
                new_index += 1
            else:
                index_map[name, index] = None
                removed_cubes += 1
    return CullResult(keep_faces(geometry, kept), removed_faces, removed_cubes, index_map)


Texture = tuple[int, int, bytes]


def _texels(origin, extent, texels, uv_size):
    lo, hi = sorted((origin * texels / uv_size, (origin + extent) * texels / uv_size))
    first, last = max(0, ceil(lo - 0.5)), min(texels - 1, floor(hi - 0.5))
    if first > last and hi - lo < 1:
        first = last = min(texels - 1, max(0, floor((lo + hi) / 2)))
    return range(first, last + 1)


def _face_opaque(face, texture, uv_space):
    width, height, pixels = texture
    u, v = face["uv"]
    du, dv = face["uv_size"]
    xs = _texels(u, du, width, uv_space[0])
    ys = _texels(v, dv, height, uv_space[1])
    if not xs or not ys:
        return False
    return all(pixels[(y * width + xs.start) * 4 + 3:(y * width + xs.stop) * 4:4]
               .count(b"\xff") == len(xs) for y in ys)


def opaque_occluder(
    textures_for_face: Callable[[str, dict, str], Sequence[tuple[Texture, tuple[int, int]]]],
) -> Callable[[str, dict], bool]:
    """Require an opaque sample at each covered texel of every bound texture."""
    def opaque(bone, cube):
        for side, face in cube["uv"].items():
            textures = textures_for_face(bone, cube, side)
            if not textures or not all(_face_opaque(face, texture, space) for texture, space in textures):
                return False
        return bool(cube["uv"])

    return opaque


def write_record(outputs, identifier, policy_textures, result, excluded_bones):
    path = Path(__file__).resolve().parent.parent / "tests/packs/fixtures/face-cull"
    outputs.fixture_json(path / f"{identifier.removeprefix('geometry.')}.json", {
        "excludedBones": list(excluded_bones),
        "textures": list(policy_textures),
        "removedFaces": result.removed_faces,
        "removedCubes": result.removed_cubes,
    })
