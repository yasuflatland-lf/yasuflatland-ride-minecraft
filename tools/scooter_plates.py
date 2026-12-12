"""Adapt plate-kit cubes in scooter source coordinates to deferred scooter atlas faces."""

import sys
from collections.abc import Sequence
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit
from tool_loader import load_tool

plate_export = load_tool("plate_export")
scooter_atlas = load_tool("scooter_atlas")
scooter_kit = load_tool("scooter_kit")
cube_tilt = load_tool("cube_tilt")
texture_io = load_tool("texture_io")

# plate_kit requires an RGB value even when shared atlas UVs supply the colour.
SHARED_REGION_PLACEHOLDER = (0, 0, 0)

_panel_regions = {}


def _region(prefix, material, tile, exclusive_prefix):
    panels = _panel_regions.setdefault(prefix, {})
    key = (material, tile)
    if key in panels:
        return panels[key]
    index = len(panels)
    name = f"{prefix}_panel_{index}"
    while name in scooter_atlas.REGISTRY._regions:
        if exclusive_prefix:
            raise ValueError(f"Plate panel {name} is already registered by another owner")
        index += 1
        name = f"{prefix}_panel_{index}"
    scooter_atlas.register(name, tile.w, tile.h, material, texture_io.texel_reader(tile.w, tile.rgba))
    panels[key] = name
    return name


def add_plates(area: scooter_kit.AreaCubes, bone: str, cubes: Sequence[plate_kit.Cube],
               material: scooter_atlas.Material, assembly: str | None, region_prefix: str,
               *, solid_region: str | None = None, solid_rect: tuple[int, int, int, int] | tuple[()] = (),
               exclusive_prefix: bool = False) -> int:
    prepared = []
    for source in cubes:
        shape, mirrored = plate_export.convert(source, (1, 1, 1))
        if assembly is None and cube_tilt.axis_count(shape) > 1:
            raise ValueError(f"Compound rotation in {region_prefix} requires an assembly (ADR 0167)")
        if source.tex is None and solid_region is not None:
            prepared.append((shape, None, False))
            continue
        tile = plate_export.tile(source, mirrored)
        if any(alpha not in (0, 255) for alpha in tile.rgba[3::4]):
            raise ValueError(f"Non-binary alpha in {region_prefix}")
        prepared.append((shape, tile, source.tex is not None))

    for shape, tile, plate in prepared:
        if tile is None:
            shape["uv"] = scooter_atlas.faces(solid_region, *solid_rect)
            area.add(bone, shape, assembly)
            continue
        name = _region(region_prefix, material, tile, exclusive_prefix)
        faces = {}
        for side, rect in plate_export.face_rects(tile, plate).items():
            u, w = rect.u, rect.w
            if plate:
                # mirror_to_game reverses side U; restore the plate-export mapping in the game frame.
                u, w = u + w, -w
            faces[side] = scooter_atlas.face(name, u, rect.v, w, rect.h)
        shape["uv"] = faces
        area.add(bone, shape, assembly)
    return len(prepared)
