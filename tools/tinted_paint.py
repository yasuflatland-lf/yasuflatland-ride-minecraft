"""Build a baked default and a dye-tinted finish from one alpha-tested paint pass."""

from typing import NamedTuple

import plate_kit as kit
import plate_passes as passes
from rgb import Rgb
from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
dye_palette = load_tool("dye_palette")
texture_variants = load_tool("texture_variants")


class Finish(NamedTuple):
    stem: str
    colour_of_shade: dict[Rgb, Rgb]


class PaintAtlases(NamedTuple):
    size: tuple[int, int]
    baked: texture_variants.Variant
    tinted: texture_variants.Variant


def paint_atlases(paint_pass: atlas_passes.AtlasPass, baked: Finish, tinted: Finish,
                  coat: texture_variants.UniformMer) -> PaintAtlases:
    if any(0 < a < 255 for a in paint_pass.pixels[3::4]):
        raise ValueError("The paint pass has a partial-alpha texel")
    tile = kit.Tex(*paint_pass.layout.size, paint_pass.pixels)

    def variant(finish):
        pixels = passes.recolor(tile, lambda rgb: finish.colour_of_shade.get(rgb, rgb))
        return texture_variants.Variant(finish.stem, pixels.rgba, coat)

    return PaintAtlases(paint_pass.layout.size, variant(baked), variant(tinted))


def write(outputs, directory, kind, atlases: PaintAtlases, retired=()) -> texture_variants.VariantTextures:
    # Equal variants keep the first stem, so the shaded atlas must come first.
    return texture_variants.write_variants(outputs, directory, kind, *atlases.size,
                                           [atlases.tinted, atlases.baked], retired=retired)


def retired_dye_stems(kind: str) -> tuple[str, ...]:
    return tuple(f"{kind}_{dye.name}" for dye in dye_palette.DYES)
