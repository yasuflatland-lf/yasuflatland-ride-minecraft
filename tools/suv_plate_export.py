"""Export the SUV plate pilot cubes as independently textured fixed, paint, khaki, lit and glass passes."""

import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit as kit
import plate_passes as passes
import suv_plate_palette as palette
from plate_passes import Bone, Pass, Piece
from suv_plate_dims import DOOR_PIVOTS, WHEEL_FL_CENTRE
from tool_loader import load_tool

plate_export = load_tool("plate_export")
atlas_passes = load_tool("atlas_passes")
region_atlas = load_tool("region_atlas")
texture_variants = load_tool("texture_variants")
texture_io = load_tool("texture_io")
mer = load_tool("mer")

ATLAS_RULES = atlas_passes.AtlasRules(
    gutter_px=2,
    max_side=1024,
    share_key=None,
    render_atlas=region_atlas.render_atlas,
    audit=region_atlas.audit,
)
# The prototype is already in final model pixels with front -z, but its +x is the car's right while Bedrock's
# is the vehicle's left (ADR 0009), so x is mirrored. plate_export.tile orients the art for exactly this x = -1.
FRAME = (-1, 1, 1)
# A plate is open on four sides, so only the lamp bone is kept out of culling; glass is never culled.
UNCULLED_BONES = ("headlights",)
PAINT_RGB = frozenset(palette.PAINT_SHADES)
GLASS_MER = mer.Mer(0, 0, 32)
CHROME_MER = mer.Mer(255, 0, 40)
MIRROR_MER = mer.Mer(0, 0, 24)
# Visible bounds of the shipped SUV, so the pilot is never culled earlier than the car it replaces.
BOUNDS = {"visible_bounds_width": 7.25, "visible_bounds_height": 4.35, "visible_bounds_offset": [0.0, 1.45, 0.0]}
# Bone pivots in the prototype frame; every other bone turns about the origin.
BONES = (
    Bone("root", None, (0, 0, 0)),
    Bone("body", "root", (0, 0, 0)),
    Bone("headlights", "body", (0, 0, 0)),
    Bone("wheel_fl", "root", WHEEL_FL_CENTRE),
    Bone("door_fl", "body", DOOR_PIVOTS["door_fl"]),
)
# Every pilot bone holds plates tilted about more than one axis (tyre ring, fender, lens), so each is an
# assembly of its own and a compound rotation on any other group is still rejected.
ASSEMBLIES = tuple(bone.name for bone in BONES[1:])


class SuvPlateBuild(NamedTuple):
    fixed: atlas_passes.AtlasPass
    paint: atlas_passes.AtlasPass
    lit: atlas_passes.AtlasPass
    glass: atlas_passes.AtlasPass
    paint_pixels: bytes
    khaki_pixels: bytes
    fixed_mer: bytes
    culls: tuple


def _scale(shade, tint):
    return tuple(round(c * t / 255) for c, t in zip(shade, tint))


def _fixed_mer(pixels):
    finishes = {"CHROME": CHROME_MER, "CHROME_DARK": CHROME_MER, "MIRROR_GLASS": MIRROR_MER}
    colors = ((rgb, finishes.get(name, mer.MER_OFF)) for name, rgb in vars(palette).items()
              if name.isupper() and isinstance(rgb, tuple) and len(rgb) == 3 and name != "KHAKI")
    return passes.fixed_mer(pixels, colors)


def build(cubes: list, tags: list, identifier: str) -> SuvPlateBuild:
    if len(cubes) != len(tags):
        raise ValueError("Every cube needs exactly one tag")
    sources = list(map(plate_export.source_cube, cubes))
    pieces = []
    bone_names = {bone.name for bone in BONES}
    for source, tag in zip(sources, tags):
        if source.group not in bone_names:
            raise ValueError(f"Unknown bone: {source.group}")
        kind = Pass.parse(tag.pass_)
        # Legacy callers used the string "fixed" for mixed art. SuvKit emits strict Pass values.
        if type(tag.pass_) is str and kind == Pass.FIXED and source.tex:
            paint, fixed = passes.split_by_shades(source.tex, PAINT_RGB)
            if paint and fixed:
                kind = Pass.PAINT
        pieces.append(Piece(source, source.group, kind, tag.region or tag.area, tag.density))
    passes.assembly_counts(sources, ASSEMBLIES, FRAME)
    layers = passes.split_pieces(pieces, PAINT_RGB)
    culls = []

    def export(kind, suffix):
        return passes.build_pass(layers[kind], ATLAS_RULES, identifier + suffix, BONES, BOUNDS, FRAME,
                                 material=kind, unculled=UNCULLED_BONES, culls=culls)

    fixed = export(Pass.FIXED, "")
    paint = export(Pass.PAINT, "_paint")
    lit = export(Pass.LIT, "_lit")
    glass = export(Pass.GLASS, "_glass")
    # Cut-out materials are alpha tested, so a partial alpha texel would flicker or vanish on devices.
    for name, data in (("fixed", fixed.pixels), ("paint", paint.pixels), ("lit", lit.pixels)):
        if any(0 < a < 255 for a in data[3::4]):
            raise ValueError(f"The {name} pass has a partial-alpha texel")
    shades = {rgb: _scale(rgb, palette.KHAKI) for rgb in palette.PAINT_SHADES}
    khaki = passes.recolor(kit.Tex(*paint.layout.size, paint.pixels), lambda rgb: shades.get(rgb, rgb))
    return SuvPlateBuild(fixed, paint, lit, glass, paint.pixels, khaki.rgba, _fixed_mer(fixed.pixels), tuple(culls))


def write_textures(outputs, directory, stem, built, paint_roughness, paint_only=False):
    coat = texture_variants.UniformMer(mer.Mer(0, 0, paint_roughness))
    width, height = built.paint.layout.size
    texture_variants.write_variants(
        outputs, directory, stem, width, height,
        [texture_variants.Variant(f"{stem}_paint", built.paint_pixels, coat),
         texture_variants.Variant(f"{stem}_khaki", built.khaki_pixels, coat)])
    if paint_only:
        return
    fixed = texture_variants.Variant(f"{stem}_fixed", built.fixed.pixels, built.fixed_mer)
    texture_variants.write_variants(outputs, directory, fixed.name, *built.fixed.layout.size, [fixed])
    glass = texture_variants.Variant(f"{stem}_glass", built.glass.pixels, texture_variants.UniformMer(GLASS_MER))
    texture_variants.write_variants(outputs, directory, glass.name, *built.glass.layout.size, [glass])
    # [13/17] replaces the pilot lens and removes this exception for its 216 transparent texels.
    passes.write_lit(outputs, directory, stem, built.lit, allow_lit_cutouts=True)
