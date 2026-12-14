"""Adapt plate-kit cubes in scooter source coordinates to deferred scooter atlas faces."""

import sys
from collections.abc import Sequence
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit
from tool_loader import load_tool

plate_regions = load_tool("plate_regions")
plate_export = plate_regions.plate_export
cube_tilt = plate_regions.cube_tilt
scooter_atlas = load_tool("scooter_atlas")
scooter_kit = load_tool("scooter_kit")
texture_io = load_tool("texture_io")

# plate_kit requires an RGB value even when shared atlas UVs supply the colour.
SHARED_REGION_PLACEHOLDER = (0, 0, 0)

_panel_regions = {}


def add_plates(area: scooter_kit.AreaCubes, bone: str, cubes: Sequence[plate_kit.Cube],
               material: scooter_atlas.Material, assembly: str | None, region_prefix: str,
               *, solid_region: str | None = None, solid_rect: tuple[int, int, int, int] | tuple[()] = (),
               owner: str | None = None) -> int:
    prepared = plate_regions.prepare(cubes, (1, 1, 1), label=region_prefix,
                                     has_assembly=assembly is not None,
                                     keep_untextured=solid_region is not None)
    names = plate_regions.TileNames(_panel_regions)

    for shape, tile, plate in prepared:
        if tile is None:
            shape["uv"] = scooter_atlas.faces(solid_region, *solid_rect)
        else:
            name, register = names.name(owner, region_prefix, material, tile,
                                        scooter_atlas.REGISTRY._regions.__contains__)
            if register:
                try:
                    scooter_atlas.register(name, tile.w, tile.h, material,
                                           texture_io.texel_reader(tile.w, tile.rgba))
                except ValueError:
                    del _panel_regions[owner, region_prefix][material, tile]
                    raise
            rects = plate_regions.face_rects(tile, plate, reverse_plate_u=True)
            shape["uv"] = {side: scooter_atlas.face(name, rect.u, rect.v, rect.w, rect.h)
                           for side, rect in rects.items()}
        area.add(bone, shape, assembly)
    return len(prepared)
