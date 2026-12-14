"""Prepare plate-kit cubes and name their texture regions for atlas adapters."""

from collections.abc import Callable, Sequence
from enum import Enum
from typing import NamedTuple

import plate_kit
from tool_loader import load_tool

plate_export = load_tool("plate_export")
cube_tilt = load_tool("cube_tilt")
region_atlas = load_tool("region_atlas")


class PreparedPlate(NamedTuple):
    shape: dict
    tile: plate_kit.Tex | None
    plate: bool


def prepare(cubes: Sequence[plate_kit.Cube], frame: tuple[int, int, int], *, label: str,
            has_assembly: bool, keep_untextured: bool = False) -> list[PreparedPlate]:
    prepared = []
    for source in cubes:
        shape, mirrored = plate_export.convert(source, frame)
        if not has_assembly and cube_tilt.axis_count(shape) > 1:
            raise ValueError(f"Compound rotation in {label} requires an assembly (ADR 0167)")
        if source.tex is None and keep_untextured:
            prepared.append(PreparedPlate(shape, None, False))
            continue
        tile = plate_export.tile(source, mirrored)
        if any(alpha not in (0, 255) for alpha in tile.rgba[3::4]):
            raise ValueError(f"Non-binary alpha in {label}")
        prepared.append(PreparedPlate(shape, tile, source.tex is not None))
    return prepared


class TileNames:
    def __init__(self, panels: dict | None = None):
        self._panels = {} if panels is None else panels

    def name(self, owner: str | None, prefix: str, material: Enum, tile: plate_kit.Tex,
             is_taken: Callable[[str], bool]) -> tuple[str, bool]:
        panels = self._panels.setdefault((owner, prefix), {})
        key = (material, tile)
        if key in panels:
            return panels[key], False
        index = len(panels)
        name = f"{prefix}_panel_{index}"
        while is_taken(name):
            if owner is not None:
                raise ValueError(f"Plate panel {name} is already registered by another owner")
            index += 1
            name = f"{prefix}_panel_{index}"
        panels[key] = name
        return name, True


def face_rects(tile: plate_kit.Tex, plate: bool, *, reverse_plate_u: bool) -> dict[str, region_atlas.UvRect]:
    rects = plate_export.face_rects(tile, plate)
    if plate and reverse_plate_u:
        # A later frame mirror reverses side U again, restoring the plate-export mapping.
        return {side: region_atlas.UvRect(rect.u + rect.w, rect.v, -rect.w, rect.h)
                for side, rect in rects.items()}
    return rects
