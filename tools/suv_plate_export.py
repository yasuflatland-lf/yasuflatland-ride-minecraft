"""Export the SUV plate cubes as independently textured fixed, paint, khaki, lit and glass passes."""

import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit as kit
import plate_passes as passes
import suv_plate_palette as palette
from plate_passes import Bone, Pass, Piece
from suv_plate_dims import ARM_ROOTS, SUB_ARM_ROOTS, FORM_SPAN, HOVER_Y, DISC_Y
from suv_plate_dims import DOOR_PIVOTS, EXHAUST_PIVOT, SEAT_PIVOTS, WHEEL_CENTRES
from suv_plate_model import AREAS
import area_budget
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
# Submerged wheel corners reach |x| 43.25 and z 51.93. Allow 68 px
# around the origin at any yaw and include the underside of the discs.
BOUNDS = {"visible_bounds_width": 8.5, "visible_bounds_height": 2.6, "visible_bounds_offset": [0, 1.25, 0]}
ORIGIN = (0, 0, 0)


def _form_bones():
    for wheel, pivot in WHEEL_CENTRES.items():
        corner = wheel.removeprefix("wheel_")
        x = FORM_SPAN if pivot[0] > 0 else -FORM_SPAN
        yield Bone(f"arm_{corner}", "root", ARM_ROOTS[f"arm_{corner}"])
        yield Bone(f"glow_{corner}", "root", (x, DISC_Y, pivot[2]), {f"hover_{corner}": (-x, HOVER_Y, pivot[2])})
        if corner.startswith("r"):
            yield Bone(f"sub_arm_{corner}", "root", SUB_ARM_ROOTS[f"sub_arm_{corner}"])
            yield Bone(f"prop_{corner}", "root", pivot)


BONES = (
    Bone("root", None, ORIGIN),
    Bone("body", "root", ORIGIN, {"exhaust": kit.mirror_x(EXHAUST_PIVOT)}),
    *(Bone(name, "body", ORIGIN) for name in ("headlights", "tail_lights", "rear_glass", "windows_sealed")),
    *(Bone(name, "root", pivot) for name, pivot in WHEEL_CENTRES.items()),
    *_form_bones(),
    *(Bone(name, "body", pivot) for name, pivot in DOOR_PIVOTS.items()),
    *(Bone(name, "body", pivot, {name: kit.mirror_x(pivot)}) for name, pivot in SEAT_PIVOTS.items()),
)
ASSEMBLIES = area_budget.collect_assemblies(AREAS, "SUV")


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


def build(cubes: list, tags: list, identifier: str, *, complete=False) -> SuvPlateBuild:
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
    grouped = [source._replace(group=tag.assembly or source.group) for source, tag in zip(sources, tags)]
    if complete:
        passes.check_assemblies(grouped, ASSEMBLIES, frame=FRAME)
    else:
        passes.assembly_counts(grouped, ASSEMBLIES, FRAME)
    layers = passes.split_pieces(pieces, PAINT_RGB)
    # Unlike lamps, hover discs have no unlit state.
    layers[Pass.FIXED] = [p for p in layers[Pass.FIXED] if not p.bone.startswith("glow_")]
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


def write_textures(outputs, directory, stem, built, paint_roughness):
    coat = texture_variants.UniformMer(mer.Mer(0, 0, paint_roughness))
    width, height = built.paint.layout.size
    texture_variants.write_variants(
        outputs, directory, stem, width, height,
        [texture_variants.Variant(f"{stem}_paint", built.paint_pixels, coat),
         texture_variants.Variant(f"{stem}_khaki", built.khaki_pixels, coat)])
    fixed = texture_variants.Variant(f"{stem}_fixed", built.fixed.pixels, built.fixed_mer)
    texture_variants.write_variants(outputs, directory, fixed.name, *built.fixed.layout.size, [fixed])
    glass = texture_variants.Variant(f"{stem}_glass", built.glass.pixels, texture_variants.UniformMer(GLASS_MER))
    texture_variants.write_variants(outputs, directory, glass.name, *built.glass.layout.size, [glass])
    # [13/17] replaces the pilot lens and removes this exception for its 216 transparent texels.
    passes.write_lit(outputs, directory, stem, built.lit, allow_lit_cutouts=True)
