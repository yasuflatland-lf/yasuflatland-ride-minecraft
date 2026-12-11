"""Fit the frozen cabin around the Bedrock rider in final model pixels."""

from math import isclose

from tool_loader import load_tool

snapshot = load_tool("suv_snapshot")
tilt = load_tool("cube_tilt")

# These indices belong to cubes.json SHA-256 91b80bf58b5a862b7ac83daa2920eb56d9d49fd2fe7ecb5be9f88f6c3bb2f591.
# 4441 and 4464 are the small metal fittings that sit against each front seat base, so they drop with it.
FRONT_SEATS = frozenset(range(4419, 4465))
REAR_BENCH = range(4476, 4519)
REAR_PEDESTAL = 4476
# The lowered pedestal would hang below the skid plate (top at 10.45 px), so its bottom stops there.
SKID_PLATE_TOP = 10.45
CUSHION_PANELS = (4421, 4444, 4478, 4481)
CUSHION_TOP = 16.26
FRONT_DROP = 4.34
REAR_DROP = 5.74

# tests/packs/model.test.ts mirrors the client scale, outer skin and riding offset.
SEAT_Y_BLOCKS = 0.74
HEAD_HALF = (4 + 0.5) * 0.9375
HEAD_TOP = SEAT_Y_BLOCKS * 16 + (24 + 8 + 0.5) * 0.9375 - 0.4 * 16
MARGIN = 0.5 + 0.001
TORSO_HALF_WIDTH = 4 * 0.9375 + 0.001
TORSO_HALF_DEPTH = 2 * 0.9375 + 0.001
TORSO_BOTTOM = SEAT_Y_BLOCKS * 16 - 0.4 * 16 + 12 * 0.9375
TORSO_TOP = SEAT_Y_BLOCKS * 16 - 0.4 * 16 + 24 * 0.9375
# The rear cargo floor panel crosses the tyre tops, which start 15.3 px from the centre line (tests/packs/model.test.ts).
CARGO_FLOOR = 4519
CARGO_FLOOR_HALF_WIDTH = 15.2
WIND_SHIELD_MIN_WIDTH = 30
CONTACT_GAP = 0.002
# The rear wheel house walls and their top slabs end flush with the interior liner boxes, which leaves two
# visible coplanar faces facing the cargo area; insetting the walls hides theirs inside the liner.
WHEEL_HOUSE_WALLS = (2910, 2911, 3558, 3559)
WHEEL_HOUSE_INSET = 11.01


def head_boxes(source):
    for i in range(4):
        x, _, z = snapshot.to_game_point(source.pivots[f"seat_{i}"])
        reach = HEAD_HALF + MARGIN
        yield ((x - reach, HEAD_TOP - 2 * HEAD_HALF - MARGIN, z - reach),
               (x + reach, HEAD_TOP + MARGIN, z + reach))


def torso_boxes(source):
    for i in range(4):
        x, _, z = snapshot.to_game_point(source.pivots[f"seat_{i}"])
        yield ((x - TORSO_HALF_WIDTH, TORSO_BOTTOM, z - TORSO_HALF_DEPTH),
               (x + TORSO_HALF_WIDTH, TORSO_TOP, z + TORSO_HALF_DEPTH))


def windshield_plate(source):
    """Corners of the sealed windshield plate in game pixels."""
    bones = load_tool("suv_bones")
    for cube in source.cubes:
        game = snapshot.to_game_cube(cube)
        if bones.bone_of(cube) == "windows_sealed" and game["size"][0] > WIND_SHIELD_MIN_WIDTH:
            return tilt.corners(game)
    raise ValueError("The snapshot has no windshield glass")


def seat_drop(index):
    if index in FRONT_SEATS:
        return FRONT_DROP
    if index in REAR_BENCH:
        return REAR_DROP
    return 0


def lower(cube):
    drop = seat_drop(cube.index)
    if not drop:
        return cube
    matrix = list(cube.matrix)
    matrix[13] -= drop
    if cube.index in CUSHION_PANELS:
        assert isclose(matrix[13] + cube.size[1] / 2, CUSHION_TOP, abs_tol=1e-9)
    return cube._replace(matrix=tuple(matrix))


def clip(cube, box):
    game = snapshot.to_game_cube(cube)
    low, high = tilt.bounds([game])
    start, end = box
    if any(a >= d or b <= c for a, b, c, d in zip(low, high, start, end)):
        return cube
    if "rotation" in game:
        head = {"origin": start, "size": [b - a for a, b in zip(start, end)]}
        if not tilt.boxes_intersect(tilt.corners(game), tilt.corners(head)):
            return cube
        return _trim_turned(cube, tilt.corners(head))

    options = []
    for axis in range(3):
        for kept, sign in ((start[axis] - low[axis], -1), (high[axis] - end[axis], 1)):
            if kept > 0:
                options.append((kept / cube.size[axis], axis, kept, sign))
    if not options:
        return None
    _, axis, kept, sign = max(options)
    size = list(cube.size)
    center = list(snapshot.to_game_point(cube.matrix[12:15]))
    center[axis] += sign * (size[axis] - kept) / 2
    size[axis] = kept
    return cube._replace(size=tuple(size), matrix=(*cube.matrix[:12], *snapshot.to_game_point(center), cube.matrix[15]))


def _trimmed(cube, axis, sign, cut):
    """Drop `cut` px from the face of a turned cube on the `sign` side of its own `axis`."""
    size = list(cube.size)
    size[axis] -= cut
    column = cube.matrix[4 * axis:4 * axis + 3]
    shift = sign * cut / 2
    matrix = list(cube.matrix)
    for i in range(3):
        matrix[12 + i] -= shift * column[i]
    return cube._replace(size=tuple(size), matrix=tuple(matrix))


def _trim_turned(cube, obstacle):
    """Cut a cube along its own axes, keeping the most volume that clears the obstacle corners.

    The headrest sides are tilted a few degrees, so no world axis cut fits them; trimming the local
    face that faces the obstacle moves nothing else in the assembly.
    """
    def clear(candidate):
        return not tilt.boxes_intersect(tilt.corners(snapshot.to_game_cube(candidate)), obstacle)

    best = None
    for axis in range(3):
        for sign in (-1, 1):
            low, high = 0.0, cube.size[axis] * 0.999
            if not clear(_trimmed(cube, axis, sign, high)):
                continue
            for _ in range(40):
                middle = (low + high) / 2
                low, high = (low, middle) if clear(_trimmed(cube, axis, sign, middle)) else (middle, high)
            if best is None or high / cube.size[axis] < best[0]:
                best = (high / cube.size[axis], axis, sign, high)
    if best is None:
        raise ValueError(f"Cube {cube.index} cannot clear its obstacle")
    _, axis, sign, cut = best
    # Contact within the SAT tolerance still reads as touching in the model test, so cut a hair more.
    return _trimmed(cube, axis, sign, min(cut + CONTACT_GAP, cube.size[axis] * 0.999))


def clear_of(cube, obstacle):
    """Trim a cube that crosses the obstacle corners (a thin plate or a tilted box)."""
    game = tilt.corners(snapshot.to_game_cube(cube))
    return _trim_turned(cube, obstacle) if tilt.boxes_intersect(game, obstacle) else cube


def fit(source):
    heads = tuple(head_boxes(source))
    torsos = tuple(torso_boxes(source))
    plate = windshield_plate(source)
    floor_edges = (((CARGO_FLOOR_HALF_WIDTH, -1e3, -1e3), (1e3, 1e3, 1e3)),
                   ((-1e3, -1e3, -1e3), (-CARGO_FLOOR_HALF_WIDTH, 1e3, 1e3)))
    cubes = []
    for cube in source.cubes:
        boxes = ()
        if "interior" in cube.groups:
            cube = lower(cube)
            boxes += heads
            cube = clear_of(cube, plate)
        if not seat_drop(cube.index):
            boxes += torsos
        if cube.index == CARGO_FLOOR:
            boxes += floor_edges
        if cube.index == REAR_PEDESTAL:
            boxes += (((-1e3, -1e3, -1e3), (1e3, SKID_PLATE_TOP, 1e3)),)
        if cube.index in WHEEL_HOUSE_WALLS:
            boxes += (((-WHEEL_HOUSE_INSET, -1e3, -1e3), (WHEEL_HOUSE_INSET, 1e3, 1e3)),)
        for box in boxes:
            cube = clip(cube, box)
            if cube is None:
                break
        if cube is not None:
            cubes.append(cube)
    return source._replace(cubes=tuple(cubes))


def dashboard(source, eye):
    for cube in snapshot.select(source, group="root/body/interior"):
        low, high = tilt.bounds([snapshot.to_game_cube(cube)])
        if high[2] <= -9 and low[1] < eye and low[0] < 13 and high[0] > -13:
            yield cube
