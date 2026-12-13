"""Build independent Bedrock render passes from tagged plates and solid cubes."""

import struct
from collections.abc import Callable, Mapping, Sequence
from enum import Enum
from typing import NamedTuple

import plate_kit as kit
from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
lit_textures = load_tool("lit_textures")
mer = load_tool("mer")
plate_export = load_tool("plate_export")
region_atlas = load_tool("region_atlas")
texture_io = load_tool("texture_io")

RGB = tuple[int, int, int]
CLEAR = bytes(4)


class Pass(str, Enum):
    FIXED = "fixed"
    PAINT = "paint"
    LIT = "lit"
    GLASS = "glass"


class Piece(NamedTuple):
    cube: kit.Cube
    bone: str
    pass_: Pass
    region: str
    density: float


def split_by_shades(tile: kit.Tex, paint_shades: frozenset[RGB]) -> tuple[kit.Tex | None, kit.Tex | None]:
    """Return complementary paint and fixed layers, omitting layers with no visible texels."""
    colors = {px: px[:3] in paint_shades for px in set(struct.iter_unpack("4B", tile.rgba)) if px[3]}

    kinds = set(colors.values())

    def layer(paint):
        if paint not in kinds:
            return None
        if len(kinds) == 1:
            return tile
        mask = {px: bytes(px) for px, role in colors.items() if role == paint}
        data = b"".join(mask.get(px, CLEAR) for px in struct.iter_unpack("4B", tile.rgba))
        return kit.Tex(tile.w, tile.h, data)

    return layer(True), layer(False)


def recolor(tile: kit.Tex, colour_of_shade: Callable[[RGB], RGB]) -> kit.Tex:
    colors = {px: bytes((*colour_of_shade(px[:3]), px[3])) for px in set(struct.iter_unpack("4B", tile.rgba))}
    return tile._replace(rgba=b"".join(colors[px] for px in struct.iter_unpack("4B", tile.rgba)))


def fixed_mer(pixels: bytes, finishes) -> bytes:
    """Accept pairs so duplicate RGBs can be checked before a dictionary discards them."""
    table = {}
    for rgb, finish in finishes:
        rgba = bytes(finish.rgba())
        if table.setdefault(rgb, rgba) != rgba:
            raise ValueError(f"Conflicting MER values for fixed RGB {rgb}")
    off = bytes(mer.MER_OFF.rgba())
    return b"".join(table.get(px[:3], off) for px in struct.iter_unpack("4B", pixels))


def write_lit(outputs, directory, stem, lit: atlas_passes.AtlasPass, *, allow_lit_cutouts: bool = False) -> None:
    width, height = lit.layout.size
    pixel = texture_io.texel_reader(width, lit.pixels)
    lamp_texels = set()
    for bone in lit.geometry["minecraft:geometry"][0]["bones"]:
        for cube in bone["cubes"]:
            for face in cube["uv"].values():
                rect = region_atlas.UvRect.of(face).texels()
                lamp_texels.update((x, y) for y in range(rect.y0, rect.y1) for x in range(rect.x0, rect.x1))
    cutouts = {(x, y) for x, y in lamp_texels if pixel(x, y)[3] == 0}
    if cutouts and not allow_lit_cutouts:
        raise ValueError(f"{stem}: {len(cutouts)} alpha-0 lamp texels would draw opaque black under entity_emissive")
    lamp_texels.difference_update(cutouts)
    lit_textures.build_lit_textures(outputs, directory, stem, width, height, pixel,
                                    lambda x, y: (x, y) in lamp_texels, opaque_unlit_cutouts=True)


def split_pieces(pieces: Sequence[Piece], paint_shades: frozenset[RGB]) -> dict[Pass, list[Piece]]:
    """Lamps also need an unlit surface. Glass draws exclusively in its blended pass."""
    layers = {kind: [] for kind in Pass}
    for piece in pieces:
        if not isinstance(piece.pass_, Pass):
            raise TypeError(f"Unknown pass for {piece.region}: {piece.pass_!r}")
        if piece.pass_ == Pass.GLASS:
            layers[Pass.GLASS].append(piece)
            continue
        if piece.pass_ == Pass.LIT:
            layers[Pass.LIT].append(piece)
        cube = piece.cube
        tile = cube.tex or plate_export.tile(cube, False)
        paint, fixed = split_by_shades(tile, paint_shades)
        if paint and piece.pass_ == Pass.FIXED:
            raise ValueError(f"Fixed plate {piece.bone}/{piece.region} contains a paint shade")
        for kind, art in ((Pass.PAINT, paint), (Pass.FIXED, fixed)):
            if art:
                source = cube if art is tile else cube._replace(tex=art)
                layers[kind].append(piece._replace(cube=source, pass_=kind))
    return layers
