"""Bind build-frame camper plates to packed atlas regions and named assemblies."""

from collections.abc import Sequence
from typing import NamedTuple

import plate_kit
from tool_loader import load_tool

area_cubes = load_tool("area_cubes")
camper_frames = load_tool("camper_frames")
camper_regions = load_tool("camper_regions")
plate_regions = load_tool("plate_regions")
region_atlas = load_tool("region_atlas")

CUTOUT_BONES: tuple[str, ...] = ("body_cutout", "fridge_top_door", "fridge_bottom_door", "seat_0", "seat_1")
LAMP_BONES = ("headlights", "ceiling_lights", "glow_fr", "glow_fl", "glow_rr", "glow_rl")


class Piece(NamedTuple):
    cube: plate_kit.Cube
    bone: str
    material: camper_regions.Material
    assembly: str | None = None


class PlateCube(dict):
    """A textured cube that cannot be split without remapping its faces."""

    def overlaps(self, hole: tuple) -> bool:
        # Test separating axes of both boxes and their edge pairs. A tilted plate's
        # axis-aligned bounds alone can reach into a cavity that the plate clears.
        world = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
        rx, ry, rz = self.get("rotation", (0, 0, 0))
        # Build-frame z turns have the opposite sign to Bedrock's (camper_frames).
        matrix = plate_regions.cube_tilt.cube_matrix((rx, ry, -rz))
        axes = tuple(zip(*matrix))
        extent = plate_kit.sub(hole[3:], hole[:3])
        center = plate_kit.mul(plate_kit.add(hole[:3], hole[3:]), .5)
        midpoint = plate_kit.add(self["origin"], plate_kit.mul(self["size"], .5))
        delta = plate_kit.sub(midpoint, center)
        edges = [plate_kit.cross(a, b) for a in axes for b in world]
        for axis in (*world, *axes, *edges):
            if plate_kit.length(axis) < 1e-9:
                continue
            width = sum(abs(plate_kit.dot(axis, a)) * s for a, s in zip(axes, self["size"]))
            span = sum(abs(v) * s for v, s in zip(axis, extent))
            if 2 * abs(plate_kit.dot(axis, delta)) >= width + span - 1e-9:
                return False
        return True


class _Pixels(NamedTuple):
    tile: plate_kit.Tex

    def __call__(self, x, y):
        start = 4 * (y * self.tile.w + x)
        return tuple(self.tile.rgba[start:start + 4])


def _prepare(registry, area, pieces):
    names = plate_regions.TileNames()
    regions = {}
    # Rebuild the index from the registry so a later call can emit a subset in any order.
    for region in registry.regions():
        if region.name.startswith(f"{area} plate ") and isinstance(region.pixel, _Pixels):
            key, _ = names.name(area, area, region.material, region.pixel.tile, regions.__contains__)
            regions[key] = region.name
    for piece in pieces:
        source, bone, material, assembly = piece
        label = f"{area} {bone} {source.group}"
        if bone in LAMP_BONES:
            raise ValueError(f"Plate on lamp bone: {label}")
        if assembly is not None and not assembly.startswith(f"{area}_"):
            raise ValueError(f"Assembly for {label} must start with {area}_")
        # Export directly in the game frame for plate_export's UV orientation.
        (shape, tile, plate), = plate_regions.prepare(
            [source], (-1, 1, 1), label=label, has_assembly=assembly is not None)
        if bone not in CUTOUT_BONES and 0 in tile.rgba[3::4]:
            raise ValueError(f"Transparent texel outside cut-out bones: {label}")
        key, fresh = names.name(area, area, material, tile, regions.__contains__)
        if fresh:
            regions[key] = f"{area} plate {len(regions)}"
        yield piece, label, shape, tile, plate, regions[key], fresh


def register(registry: region_atlas.RegionRegistry, area: str, pieces: Sequence[Piece]) -> None:
    for piece, _, _, tile, _, name, fresh in _prepare(registry, area, pieces):
        if fresh:
            registry.register(region_atlas.Region(name, tile.w, tile.h, piece.material, _Pixels(tile)))


def emit(registry: region_atlas.RegionRegistry, area: str, pieces: Sequence[Piece]) -> area_cubes.AreaCubes:
    result = area_cubes.AreaCubes()
    layout = registry._layout
    if layout is None:
        label = f"{area} {pieces[0].bone} {pieces[0].cube.group}" if pieces else area
        raise ValueError(f"Pack the registry before emitting {label}")
    for piece, label, shape, tile, plate, name, fresh in _prepare(registry, area, pieces):
        if fresh:
            raise ValueError(f"Unregistered tile for {label}")
        cube = PlateCube(shape, uv={})
        cube.group = piece.cube.group
        camper_frames.from_game_trace([cube])
        rects = plate_regions.face_rects(tile, plate, reverse_plate_u=False)
        for side, rect in rects.items():
            face = region_atlas.RegionFace({}, name)
            rect.to_atlas(layout.placement(name), tile.w, tile.h).apply(face)
            layout.bind_face(name, face)
            cube["uv"][side] = face
        result.add(piece.bone, cube, piece.assembly)
    return result
