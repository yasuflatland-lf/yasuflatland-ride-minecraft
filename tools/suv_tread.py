"""Paint the frozen SUV's raised tread onto its existing tyre crown.

Each tyre carries 120 raised tread blocks (about 0.3 px proud) on its 24-segment crown. The
owner approved deleting them and painting the tread on the crown instead, without plates. The
blocks are found by structure (a thin cube whose outward face is a speckle map and whose other
faces are solid rubber, lying on a crown facet) and the step fails when a tyre does not give
exactly 120 of them. Only the outward face of each crown cube changes: it takes one shared,
native-resolution bitmap that repeats seamlessly around the crown, so the tread edge stays the
24-gon. The 48 sidewall ribs per tyre, the shoulder and sidewall rings and the hubs are untouched.
"""

from math import fsum
from typing import NamedTuple

from tool_loader import load_tool

Snapshot = load_tool("suv_snapshot").Snapshot
AtlasImage = load_tool("region_atlas").AtlasImage
WHEELS = load_tool("suv_bones").WHEELS

TREAD_MAP = "tread_crown"
WIDTH, HEIGHT = 32, 16
CENTER_GROOVE_HALF_WIDTH = 1
END_MARGIN = 1
RUBBER, LUG, GROOVE = 0x24, 0x30, 0x12
SPECKLE_PERIOD, SPECKLE_STEPS = 16, 5
SPECKLE_X, SPECKLE_Y = 11, 7
OPAQUE = 255

TYRES = (*WHEELS, "spare")
BLOCKS_PER_TYRE = 120
CROWN_SEGMENTS = 24
CROWN_SIZE = (4.4, 2.46, 2.37)
CROWN_FINISH = (0x242424, 0.95, None)
BLOCK_FINISH = (0x2B2B2B, 0.94, None)
BLOCK_THICKNESSES = (0.28, 0.32)
FACE_NAMES = ("px", "nx", "py", "ny", "pz", "nz")
POSITIVE_Y = FACE_NAMES.index("py")
# The frozen block centres sit within 0.08 px of the crown face and tilt by up to 7.1 degrees.
FACE_DEPTH_TOLERANCE = 0.1
MIN_NORMAL_ALIGNMENT = 0.98


def tread_image() -> AtlasImage:
    rgba = bytearray()
    centre = WIDTH // 2
    middle = HEIGHT // 2
    for y in range(HEIGHT):
        # Mirror the speckle rows so both edges of the repeated tile meet with identical texels.
        row = min(y, HEIGHT - 1 - y)
        for x in range(WIDTH):
            margin = x < END_MARGIN or x >= WIDTH - END_MARGIN
            centre_groove = centre - CENTER_GROOVE_HALF_WIDTH <= x < centre + CENTER_GROOVE_HALF_WIDTH
            transverse = (y in (0, HEIGHT - 1) if x < centre
                          else y in (middle - 1, middle))
            tone = RUBBER if margin else GROOVE if centre_groove or transverse else LUG
            speckle = (SPECKLE_X * (x % SPECKLE_PERIOD) + SPECKLE_Y * (row % SPECKLE_PERIOD)) % SPECKLE_STEPS
            value = tone + speckle - SPECKLE_STEPS // 2
            rgba.extend((value, value, value, OPAQUE))
    return AtlasImage(WIDTH, HEIGHT, bytes(rgba))


MAPS = {TREAD_MAP: tread_image()}


class Tread(NamedTuple):
    blocks: dict[str, tuple[int, ...]]
    crown: dict[str, tuple[tuple[int, str], ...]]


def _finish(face):
    return face.color, face.roughness, face.map


def _block(cube):
    return (cube.size[1] in BLOCK_THICKNESSES and all(cube.faces)
            and cube.faces[POSITIVE_Y].color == 0xFFFFFF and cube.faces[POSITIVE_Y].map is not None
            and all(_finish(face) == BLOCK_FINISH for face in cube.faces if face.face != "py"))


def _crown(cube):
    return tuple(round(side, 2) for side in cube.size) == CROWN_SIZE and all(cube.faces)


def _tyres(snapshot):
    tyres = {name: [] for name in TYRES}
    for cube in snapshot.cubes:
        if "spare" in cube.groups:
            tyres["spare"].append(cube)
        elif cube.bone in WHEELS:
            tyres[cube.bone].append(cube)
    return tyres


def _dot(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def _axes(cube):
    return tuple(cube.matrix[i:i + 3] for i in (0, 4, 8))


def _difference(a, b):
    return tuple(x - y for x, y in zip(a, b, strict=True))


def _matching_face(axes, direction):
    projections = tuple(_dot(axis, direction) for axis in axes)
    axis = max(range(len(axes)), key=lambda i: abs(projections[i]))
    slot = axis * 2 + (projections[axis] < 0)
    return slot, abs(projections[axis])


def _support(block, crown):
    axes = _axes(crown)
    slot, alignment = _matching_face(axes, _axes(block)[1])
    if alignment < MIN_NORMAL_ALIGNMENT:
        return None
    delta = _difference(block.matrix[12:15], crown.matrix[12:15])
    local = tuple(_dot(axis, delta) for axis in axes)
    axis, negative = divmod(slot, 2)
    depth = abs(local[axis] * (-1 if negative else 1) - crown.size[axis] / 2)
    if depth <= FACE_DEPTH_TOLERANCE and all(
        abs(local[i]) <= size / 2 for i, size in enumerate(crown.size) if i != axis
    ):
        return alignment, -depth, crown.index, FACE_NAMES[slot]
    return None


def find_tread(snapshot: Snapshot) -> Tread:
    blocks, faces = {}, {}
    for tyre, cubes in _tyres(snapshot).items():
        crown = [c for c in cubes if _crown(c) and all(_finish(f) == CROWN_FINISH for f in c.faces)]
        matched = {}
        for block in filter(_block, cubes):
            supports = [support for segment in crown if (support := _support(block, segment))]
            if supports:
                matched[block.index] = max(supports)[2:]
        if len(matched) != BLOCKS_PER_TYRE:
            raise ValueError(f"{tyre}: found {len(matched)} tread blocks, expected {BLOCKS_PER_TYRE}")
        outward = set(matched.values())
        covered = len({index for index, _ in outward})
        if len(crown) != CROWN_SEGMENTS or covered != CROWN_SEGMENTS or len(outward) != covered:
            raise ValueError(f"{tyre}: found {len(crown)} crown cubes and {len(outward)} outward faces "
                             f"on {covered} cubes, expected {CROWN_SEGMENTS} of each")
        blocks[tyre] = tuple(sorted(matched))
        faces[tyre] = tuple(sorted(outward))
    return Tread(blocks, faces)


def _paint_face(face):
    return face._replace(color=0xFFFFFF, emissive=0, opacity=1.0, transparent=False,
                         alpha_test=0.0, map=TREAD_MAP, map_meta=None)


def _already_painted(snapshot):
    for cubes in _tyres(snapshot).values():
        crown = [c for c in cubes if _crown(c)]
        if len(crown) != CROWN_SEGMENTS or any(map(_block, cubes)):
            return False
        # With the caps gone, the facet centres still locate the tyre axis.
        centre = tuple(fsum(c.matrix[i] for c in crown) / CROWN_SEGMENTS for i in range(12, 15))
        for cube in crown:
            outward, _ = _matching_face(_axes(cube), _difference(cube.matrix[12:15], centre))
            for slot, face in enumerate(cube.faces):
                if slot == outward:
                    if face.roughness != CROWN_FINISH[1] or face != _paint_face(face):
                        return False
                elif _finish(face) != CROWN_FINISH:
                    return False
    return True


def paint_tread(snapshot: Snapshot) -> Snapshot:
    if _already_painted(snapshot):
        return snapshot
    tread = find_tread(snapshot)
    removed = {index for blocks in tread.blocks.values() for index in blocks}
    outward = dict(face for crown in tread.crown.values() for face in crown)
    return snapshot._replace(cubes=tuple(
        cube._replace(faces=tuple(_paint_face(face) if face.face == outward[cube.index] else face
                                  for face in cube.faces)) if cube.index in outward else cube
        for cube in snapshot.cubes if cube.index not in removed
    ))
