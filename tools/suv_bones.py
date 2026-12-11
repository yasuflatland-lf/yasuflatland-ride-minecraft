"""Map the frozen SUV geometry onto the game bone contract."""

from collections.abc import Mapping
from math import copysign, hypot

from tool_loader import load_tool

suv_snapshot = load_tool("suv_snapshot")
cube_tilt = load_tool("cube_tilt")
Snapshot = suv_snapshot.Snapshot
SnapshotCube = suv_snapshot.SnapshotCube

WHEELS = ("wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr")
DOORS = ("door_fl", "door_fr", "door_rl", "door_rr")
DOOR_WINDOWS = tuple(f"window_{name}" for name in DOORS)
BONES: tuple[str, ...] = (
    "root", "body", *WHEELS, *DOORS, *DOOR_WINDOWS, "headlights", "tail_lights", "windows_sealed", "rear_glass",
)
# The centre brake light uses the same emissive material as the two corner lamps.
TAIL_LENS_REGIONS = frozenset(("70ffa30a7871", "fa65a6c89e7c", "9c0fdd23180e"))
TAIL_LENS_EMISSIVE = 0x290305
# The frozen shell uses a lighter tint than the original glass material.
GLASS_COLORS = frozenset((0x1D2328, 0x26323A))
# The hardtop's rear edge separates the quarter windows from the hatch glass.
TAILGATE_PLANE_Z = 42.7
PIXELS_PER_BLOCK = 16


def bone_of(cube: SnapshotCube) -> str:
    if cube.bone in WHEELS:
        return cube.bone
    if "headlights" in cube.groups:
        # The unlit lamp interior stays in the body, so it is still there when the lit pass replaces the lens.
        return "headlights" if any(face and face.emissive for face in cube.faces) else "body"
    faces = [face for face in cube.faces if face is not None]
    glass = any(face.transparent and face.color in GLASS_COLORS for face in faces)
    if cube.bone in DOORS:
        return f"window_{cube.bone}" if glass else cube.bone
    if any(face.map in TAIL_LENS_REGIONS or face.emissive == TAIL_LENS_EMISSIVE
           for face in faces):
        return "tail_lights"
    if glass:
        return "rear_glass" if cube.matrix[14] > TAILGATE_PLANE_Z else "windows_sealed"
    return "body"


def assign(snapshot: Snapshot) -> dict[str, list[SnapshotCube]]:
    bones = {name: [] for name in BONES}
    for cube in snapshot.cubes:
        bones[bone_of(cube)].append(cube)
    return bones


def pivots(snapshot: Snapshot) -> dict[str, list[float]]:
    body_children = ("tail_lights", "windows_sealed", "rear_glass")
    return {
        name: list(suv_snapshot.to_game_point(snapshot.pivots["body" if name in body_children else name.removeprefix("window_")]))
        for name in BONES
    }


def locators(snapshot: Snapshot) -> dict[str, list[float]]:
    return {
        name: list(suv_snapshot.to_game_point(snapshot.pivots[name]))
        for name in ("seat_0", "seat_1", "seat_2", "seat_3", "exhaust")
    }


def description(bones: Mapping[str, list[SnapshotCube]]) -> dict:
    lo, hi = cube_tilt.bounds(
        suv_snapshot.to_game_cube(cube) for cubes in bones.values() for cube in cubes
    )
    width, height, depth = ((end - start) / PIXELS_PER_BLOCK for start, end in zip(lo, hi))
    return {
        "visible_bounds_width": max(width, depth),
        "visible_bounds_height": height,
        "visible_bounds_offset": [(start + end) / (2 * PIXELS_PER_BLOCK)
                                  for start, end in zip(lo, hi)],
    }


def wheel_offsets(snapshot: Snapshot) -> dict[str, dict[str, list[float]]]:
    """Size the flight and submarine offsets for the frozen geometry (ADR 0214, 0218)."""
    dims = load_tool("suv_dims")
    bones = assign(snapshot)
    centers = pivots(snapshot)
    lo, hi = cube_tilt.bounds(
        suv_snapshot.to_game_cube(cube) for name, cubes in bones.items()
        if name not in WHEELS for cube in cubes
    )
    # Clear the whole shell, including the flare returns and their fitted face planes.
    half_width = max(-lo[0], hi[0])
    clearance = dims.FOLD_CLEARANCE
    shaft_width = dims.ARM_THICK
    offsets = {"fold": {}, "submarine": {}}
    for name in WHEELS:
        x, y, z = centers[name]
        points = [point for cube in bones[name]
                  for point in cube_tilt.corners(suv_snapshot.to_game_cube(cube))]
        spin_radius = max(hypot(py - y, pz - z) for _, py, pz in points)
        outward = half_width + clearance + spin_radius - abs(x)
        # The top of the folded wheel hangs under the retained axle shaft.
        inward_width = max((x - px) * copysign(1, x) for px, _, _ in points)
        drop = inward_width + shaft_width / 2
        # The inner wheel face sweeps across the axle end early in the fold.
        fold_out = outward + shaft_width
        offsets["fold"][name] = [round(copysign(fold_out, x), 6), -round(drop, 6), 0]
        if name.startswith("wheel_r"):
            offsets["submarine"][name] = [round(copysign(outward, x), 6), 0, 0]
    return offsets
