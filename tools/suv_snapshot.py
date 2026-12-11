"""Read the frozen SUV in spike pixels and convert its geometry to game pixels.

Both frames face -z with y up. Positive x points right in the spike and left in
the game. Face names and their order (px nx py ny pz nz) stay in the spike frame.
"""
import gzip
import json
import math
from pathlib import Path
from typing import NamedTuple

TEMPLATE_DIR = Path(__file__).resolve().parent / "templates" / "suv_rubicon"
Point = tuple[float, float, float]


class SnapshotFace(NamedTuple):
    face: str
    color: int
    roughness: float
    metalness: float
    emissive: int
    opacity: float
    transparent: bool
    alpha_test: float
    map: str | None
    map_meta: dict | None


class SnapshotCube(NamedTuple):
    index: int
    bone: str
    groups: tuple[str, ...]
    size: Point
    matrix: tuple[float, ...]
    faces: tuple[SnapshotFace | None, ...]


class Snapshot(NamedTuple):
    cubes: tuple[SnapshotCube, ...]
    pivots: dict[str, Point]


def _face(data):
    if data is None:
        return None
    return SnapshotFace(
        data["face"], data["color"], data["roughness"], data["metalness"],
        data["emissive"], data["opacity"], data["transparent"], data["alphaTest"],
        data.get("map"), data.get("mapMeta"),
    )


def load(directory: Path = TEMPLATE_DIR) -> Snapshot:
    with gzip.open(directory / "cubes.json.gz", "rt", encoding="utf-8") as source:
        data = json.load(source)
    cubes = tuple(
        SnapshotCube(index, cube["bone"], tuple(cube["groups"]), tuple(cube["size"]),
                     tuple(cube["matrixWorld"]), tuple(map(_face, cube["faces"])))
        for index, cube in enumerate(data["cubes"])
    )
    return Snapshot(cubes, {name: tuple(point) for name, point in data["pivots"].items()})


def select(snapshot: Snapshot, *, group: str | None = None, bone: str | None = None,
           exclude_group: str | None = None) -> tuple[SnapshotCube, ...]:
    def in_group(cube, name):
        if "/" not in name:
            return name in cube.groups
        path = "/".join(cube.groups)
        return path == name or path.startswith(name + "/")

    return tuple(cube for cube in snapshot.cubes
                 if (group is None or in_group(cube, group))
                 and (bone is None or bone == cube.bone)
                 and (exclude_group is None or not in_group(cube, exclude_group)))


def to_game_point(point: Point) -> Point:
    x, y, z = point
    return (-x, y, z)


def _clean(value):
    return round(value, 6) or 0


def _rotation(matrix):
    # S R S mirrors both the world and the local x axis. The export stores columns.
    signs = (-1, 1, 1)
    r = [[signs[i] * matrix[4 * j + i] * signs[j] for j in range(3)] for i in range(3)]
    cos_y = math.hypot(r[0][0], r[1][0])
    y = math.degrees(math.atan2(-r[2][0], cos_y))
    if cos_y < 1e-12:
        # At either pole x and z share an axis; assign the full turn to z.
        return [0, _clean(y), _clean(math.degrees(math.atan2(r[0][1], r[1][1])))]

    # cube_tilt.cube_matrix composes Rz(-z) Ry(y) Rx(-x).
    x = -math.degrees(math.atan2(r[2][1], r[2][2]))
    z = -math.degrees(math.atan2(r[1][0], r[0][0]))
    branches = ((x, y, z), (x + 180, 180 - y, z + 180))
    rotations = ([_clean((a + 180) % 360 - 180) for a in branch] for branch in branches)
    return min(rotations, key=lambda angles: (sum(a != 0 for a in angles), sum(map(abs, angles))))


def to_game_cube(cube: SnapshotCube) -> dict:
    pivot = to_game_point(cube.matrix[12:15])
    result = {
        "origin": [_clean(p - s / 2) for p, s in zip(pivot, cube.size)],
        "size": [_clean(s) for s in cube.size],
    }
    rotation = _rotation(cube.matrix)
    if any(rotation):
        result.update(pivot=[_clean(p) for p in pivot], rotation=rotation)
    return result
