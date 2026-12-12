"""Convert build-frame cubes and plate textures for Bedrock export."""

import base64
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit
from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
cube_tilt = load_tool("cube_tilt")
region_atlas = load_tool("region_atlas")


def source_cube(record: dict | plate_kit.Cube) -> plate_kit.Cube:
    if not isinstance(record, dict):
        return record
    tex = record.get("tex")
    if tex:
        tex = plate_kit.Tex(tex["w"], tex["h"], base64.b64decode(tex["rgba"]))
    return plate_kit.Cube(record["group"], record["center"], record["size"], record["basis"],
                          record.get("color"), tex)


# `frame` holds one sign (+1 or -1) per axis.
def convert(source: plate_kit.Cube, frame: tuple[int, int, int]) -> tuple[dict, bool]:
    x, y, z = source.basis
    # A left-handed basis cannot be a rotation, so flip its first axis and mirror the plate texture in tile.
    mirrored = plate_kit.dot(x, plate_kit.cross(y, z)) < 0
    axes = (plate_kit.mul(x, -1) if mirrored else x, y, z)
    matrix = [[frame[i] * axis[i] * frame[j] for j, axis in enumerate(axes)] for i in range(3)]
    pivot = [s * v for s, v in zip(frame, source.center)]
    shape = atlas_passes.rounded({
        "origin": [v - length / 2 for v, length in zip(pivot, source.size)],
        "pivot": pivot, "size": source.size, "rotation": cube_tilt._rotation_of(matrix)})
    return shape, mirrored


# The tile is oriented for a convert frame with x = -1 and y = +1 (z may be either). A caller with x = +1
# must reverse the north and south U itself: mirroring the converted model later does not fix the art,
# because that reflects the art together with the geometry.
def tile(source: plate_kit.Cube, mirrored: bool) -> plate_kit.Tex:
    if source.tex is None:
        return plate_kit.Tex(4, 4, bytes((*source.color, 255)[:4]) * 16)
    w, h, data = source.tex
    if len(data) != 4 * w * h:
        raise ValueError("Plate RGBA length does not match its dimensions")
    rows = []
    # Source (i, j) increases along +ex, +ey. Image rows run downward from +ey.
    for y in reversed(range(h)):
        row = data[4 * w * y:4 * w * (y + 1)]
        # North U starts at cube-local -x (+ex), but source column 0 is at -ex. Reverse columns
        # unless convert already negated ex, as verified in game.
        if not mirrored:
            row = b"".join(row[x:x + 4] for x in range(len(row) - 4, -1, -4))
        rows.append(row)
    return plate_kit.Tex(w, h, b"".join(rows))


def half(tile: plate_kit.Tex) -> plate_kit.Tex:
    w, h, data = tile
    nw, nh = (w + 1) // 2, (h + 1) // 2
    sampled = bytearray()
    for y in range(nh):
        top = 2 * y * w
        bottom = min(2 * y + 1, h - 1) * w
        for x in range(nw):
            left, right = 2 * x, min(2 * x + 1, w - 1)
            offsets = [4 * (row + col) for row in (bottom, top) for col in (right, left)]
            # Prefer the original sample while preserving thin details around transparent cutouts.
            start = next((i for i in offsets if data[i + 3]), offsets[0])
            sampled.extend(data[start:start + 4])
    return plate_kit.Tex(nw, nh, bytes(sampled))


def face_rects(tile: plate_kit.Tex, plate: bool) -> dict[str, region_atlas.UvRect]:
    sides = ("north", "south") if plate else ("north", "south", "east", "west", "up", "down")
    rects = {}
    for side in sides:
        if plate:
            # Only the broad faces carry the texture. South faces the other way, so
            # negative U width from the far edge keeps texels at the same places on the plate.
            u, width = (tile.w, -tile.w) if side == "south" else (0, tile.w)
            rect = region_atlas.UvRect(u, 0, width, tile.h)
        else:
            # Filtering the inner 2x2 of a solid's 4x4 swatch never reaches a neighbouring region.
            rect = region_atlas.UvRect(1, 1, 2, 2)
        rects[side] = rect
    return rects
