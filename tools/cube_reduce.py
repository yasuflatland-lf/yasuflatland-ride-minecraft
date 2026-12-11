"""Reduce per-face cube geometry while preserving the retained surfaces."""

from collections import defaultdict, deque
from collections.abc import Callable, Mapping
from copy import deepcopy
from fnmatch import fnmatchcase
from math import isclose
from typing import NamedTuple

import face_cull
from face_sides import FACE_SIDES, quad
from geometry_passes import keep_faces

FaceRule = Callable[[dict, str], bool]
_UV_TOLERANCE = 1e-9
_UV_KEYS = {"uv", "uv_size"}
_CUBE_KEYS = {"origin", "size", "uv", "rotation", "pivot"}


class ReduceReport(NamedTuple):
    cubes_before: int
    cubes_after: int
    faces_before: int
    faces_after: int
    by_rule: dict[str, int]


def _counts(geometry):
    cubes = faces = 0
    for bone in geometry["bones"]:
        for cube in bone.get("cubes", ()):
            cubes += 1
            faces += len(cube.get("uv", {}))
    return cubes, faces


def drop_hidden_faces(
    geometry: dict, rules: Mapping[str, FaceRule],
) -> tuple[dict, ReduceReport]:
    """Drop hidden faces, crediting each removal to the first matching rule."""
    kept = {}
    by_rule = dict.fromkeys(rules, 0)
    for bone_index, bone in enumerate(geometry["bones"]):
        for cube_index, cube in enumerate(bone.get("cubes", ())):
            for side in cube.get("uv", {}):
                for name, hides in rules.items():
                    if hides(cube, side):
                        by_rule[name] += 1
                        break
                else:
                    kept.setdefault((bone_index, cube_index), set()).add(side)
    reduced = keep_faces(geometry, kept)
    cubes_before, faces_before = _counts(geometry)
    return reduced, ReduceReport(
        cubes_before, len(kept), faces_before, faces_before - sum(by_rule.values()), by_rule,
    )


def cull_buried(geometry: dict, policy: face_cull.CullPolicy) -> tuple[dict, ReduceReport]:
    """Run the shared buried-face cull and report its reductions."""
    result = face_cull.cull_buried_faces(geometry, policy)
    cubes_before, faces_before = _counts(geometry)
    return result.geometry, ReduceReport(
        cubes_before, cubes_before - result.removed_cubes,
        faces_before, faces_before - result.removed_faces, {"buried": result.removed_faces},
    )


def _texture_runs():
    runs = {}
    for side in FACE_SIDES:
        corners = quad(side, (0, 0, 0), (1, 1, 1))
        # Match the top-left, top-right, and bottom-left order in render_preview.textured_face.
        order = (1, 2, 3, 0) if side.name in ("north", "west", "up") else (3, 2, 1, 0)
        tl, tr, _, bl = (corners[i] for i in order)
        for tex_axis, end in enumerate((tr, bl)):
            axis = next(i for i in range(3) if end[i] != tl[i])
            runs[side.name, axis] = tex_axis, end[axis] > tl[axis]
    return runs


_TEXTURE_RUNS = _texture_runs()
_CONTACT_FACES = {
    axis: tuple(side.name for side in sorted(FACE_SIDES, key=lambda s: -s.end) if side.axis == axis)
    for axis in range(3)
}


def _uv_equal(a, b):
    return isclose(a, b, rel_tol=0, abs_tol=_UV_TOLERANCE)


def _single_texel(face):
    return all(
        _uv_equal(value, round(value)) for value in face["uv"]
    ) and all(abs(extent) <= 1 + _UV_TOLERANCE for extent in face["uv_size"])


def _merge_face(low, high, name, axis, low_extent, high_extent):
    if low.keys() != high.keys() or not _UV_KEYS <= low.keys():
        return None
    if any(low[key] != high[key] for key in low.keys() - _UV_KEYS):
        return None
    if all(_uv_equal(a, b) for key in _UV_KEYS for a, b in zip(low[key], high[key])):
        # Identical rectangles would stretch a pattern across the summed extent, so
        # only a single texel, which has one colour, may be shared.
        return low if _single_texel(low) else None

    run, forward = _TEXTURE_RUNS[name, axis]
    across = 1 - run
    first, second = (low, high) if forward else (high, low)
    extent_first, extent_second = (low_extent, high_extent) if forward else (high_extent, low_extent)
    if not all(_uv_equal(first[key][across], second[key][across]) for key in _UV_KEYS):
        return None
    length_first, length_second = first["uv_size"][run], second["uv_size"][run]
    if not _uv_equal(first["uv"][run] + length_first, second["uv"][run]):
        return None
    if not _uv_equal(length_first / extent_first, length_second / extent_second):
        return None
    size = list(first["uv_size"])
    size[run] += length_second
    return {**first, "uv_size": size}


def _merge_pair(low, high, axis):
    low_uv, high_uv = low["uv"], high["uv"]
    low_contact, high_contact = _CONTACT_FACES[axis]
    if (low_contact in low_uv) != (high_contact in high_uv):
        return None
    # Dropping a pair of contact faces is safe only when each cube is closed, so
    # nothing inside it can be seen through an open side.
    if low_contact in low_uv and not (len(low_uv) == len(high_uv) == len(FACE_SIDES)):
        return None
    uv = {}
    for side in FACE_SIDES:
        name = side.name
        if side.axis == axis:
            end_uv = high_uv if side.end else low_uv
            if name in end_uv:
                uv[name] = end_uv[name]
        else:
            if (name in low_uv) != (name in high_uv):
                return None
            if name in low_uv:
                face = _merge_face(
                    low_uv[name], high_uv[name], name, axis, low["size"][axis], high["size"][axis],
                )
                if face is None:
                    return None
                uv[name] = face
    size = list(low["size"])
    size[axis] += high["size"][axis]
    return {**low, "size": size, "uv": uv}


def _hashable(value):
    if isinstance(value, Mapping):
        return frozenset((key, _hashable(item)) for key, item in value.items())
    if isinstance(value, (list, tuple)):
        return type(value), tuple(map(_hashable, value))
    return value


def _boundaries(cube):
    uv = cube.get("uv")
    size = cube["size"]
    if not isinstance(uv, dict) or not uv or not all(extent > 0 for extent in size):
        return ()
    if cube.get("inflate"):
        return ()
    rotation = tuple(cube.get("rotation", (0, 0, 0)))
    transform = ()
    if any(rotation):
        if "pivot" not in cube:
            return ()
        transform = rotation, tuple(cube["pivot"])
    extra = _hashable({key: value for key, value in cube.items() if key not in _CUBE_KEYS})
    lo = cube["origin"]
    return tuple(
        (axis, tuple((lo[i], size[i]) for i in range(3) if i != axis), transform, extra,
         lo[axis] + size[axis] if end else lo[axis], end)
        for axis in range(3) for end in (0, 1)
    )


def _find_merge(index, cubes, boundaries, candidates):
    for axis, cross_section, transform, extra, position, end in boundaries[index]:
        opposite = (axis, cross_section, transform, extra, position, 1 - end)
        for other in sorted(candidates.get(opposite, ())):
            if other == index:
                continue
            low, high = (index, other) if end else (other, index)
            merged = _merge_pair(cubes[low], cubes[high], axis)
            if merged is not None:
                return other, merged
    return None


def _merge_bone(original, offset, may_merge):
    cubes = dict(enumerate(original))
    groups = {index: [offset + index] for index in cubes}
    boundaries = {
        index: _boundaries(cube) if may_merge(cube) else () for index, cube in cubes.items()
    }
    candidates = defaultdict(set)
    for index, keys in boundaries.items():
        for key in keys:
            candidates[key].add(index)
    pending = deque(cubes)
    while pending:
        index = pending.popleft()
        if index not in cubes:
            continue
        match = _find_merge(index, cubes, boundaries, candidates)
        if match is None:
            continue
        other, merged = match
        for previous in (index, other):
            for key in boundaries.pop(previous):
                bucket = candidates[key]
                bucket.remove(previous)
                if not bucket:
                    del candidates[key]
        first, last = sorted((index, other))
        cubes[first] = merged
        del cubes[last]
        groups[first].extend(groups.pop(last))
        boundaries[first] = _boundaries(merged) if may_merge(merged) else ()
        for key in boundaries[first]:
            candidates[key].add(first)
        pending.append(first)
    return list(cubes.values()), [sorted(group) for group in groups.values()]


def merge_coplanar_cubes(
    geometry: dict, policy: face_cull.CullPolicy,
) -> tuple[dict, ReduceReport, list[list[int]]]:
    """Merge opaque, uninflated, face-matching neighbors until stable.

    Returns their original cube indices. Contact faces are dropped only when both
    are absent, or both are present on closed cubes. Rectangles shared by two faces
    merge only when they are a single texel.

    Both output and original indices are flat across the geometry, in bone order
    and then cube order within each bone.
    """
    reduced = deepcopy(geometry)
    index_map = []
    offset = 0
    for bone in reduced["bones"]:
        if "cubes" not in bone:
            continue
        count = len(bone["cubes"])
        if any(fnmatchcase(bone["name"], pattern) for pattern in policy.excluded_bones):
            index_map.extend([index] for index in range(offset, offset + count))
        else:
            name = bone["name"]
            bone["cubes"], groups = _merge_bone(
                bone["cubes"], offset,
                lambda cube, name=name: not bone.get("inflate")
                and policy.occluder_opaque(name, cube),
            )
            index_map.extend(groups)
        offset += count
    cubes_after, faces_after = _counts(reduced)
    _, faces_before = _counts(geometry)
    return reduced, ReduceReport(
        offset, cubes_after, faces_before, faces_after, {"merge": offset - cubes_after},
    ), index_map
