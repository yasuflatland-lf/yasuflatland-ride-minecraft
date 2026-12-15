"""Export build-frame boat cubes as independently textured Bedrock render passes."""

import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit as kit
import plate_passes as passes
from plate_passes import Bone, Pass, Piece
from sportsboat_palette import BAKED_HULL, C, HELM_C, PROTOTYPE_PAINT, TINT_SHADES, U, paint_shades
from tool_loader import load_tool

plate_export = load_tool("plate_export")
atlas_passes = load_tool("atlas_passes")
region_atlas = load_tool("region_atlas")
texture_variants = load_tool("texture_variants")
tinted_paint = load_tool("tinted_paint")
texture_io = load_tool("texture_io")
mer = load_tool("mer")

GROUPS = ("hull", "deck", "stern", "windshield", "tower", "canopy", "seats", "helm", "headlights")
ATLAS_RULES = atlas_passes.AtlasRules(
    gutter_px=1,
    max_side=1024,
    share_key=None,
    render_atlas=region_atlas.render_atlas,
    audit=region_atlas.audit,
)
PAINT_RULES = ATLAS_RULES._replace(max_side=512)
PAINT_HEIGHT = 256
# The build frame uses forward +z and starboard +x. The game uses front -z (ADR 0009) and vehicle left +x.
FRAME = (-1, 1, -1)
UNCULLED_BONES = ("windshield", "headlights")
IDENTIFIER = "geometry.yasu_ride.sportsboat"


BOUNDS = {"visible_bounds_width": 10, "visible_bounds_height": 5, "visible_bounds_offset": [0, 2, 0]}
BONES = (
    Bone("root", None, (0, 7, -22)),
    # At the deckDraft water line, round up the rearmost vertex plus the foam emitter radius (#2631).
    Bone("body", "root", (0, 0, 0), {"jet_left": [4.75, 7.2, 64], "jet_right": [-4.75, 7.2, 64]}),
    Bone("headlights", "body", (0, 0, 0)),
    Bone("windshield", "body", (0, 0, 0)),
)


class BoatBuild(NamedTuple):
    fixed: atlas_passes.AtlasPass
    paint: atlas_passes.AtlasPass
    lit: atlas_passes.AtlasPass
    atlases: tinted_paint.PaintAtlases
    fixed_mer: bytes
    assemblies: dict
    culls: tuple


def display_shape(display):
    normal = kit.norm(display["normal"])
    right = kit.norm(kit.cross((0, 1, 0), normal))
    depth = 0.1
    # Keep the monitor anchor's front 0.12 px ahead of the painted face.
    center = kit.add(display["center"], kit.mul(normal, 0.12 - depth / 2))
    anchor = kit.Cube("helm", center, (display["width"], display["height"], depth),
                      (right, kit.cross(normal, right), normal), None, None)
    return plate_export.convert(anchor, FRAME)[0]


def _bone(group, tile):
    if group == "headlights":
        return "headlights"
    if any(0 < a < 255 for a in tile.rgba[3::4]):
        return "windshield"
    return "body"


def build(cubes: list) -> BoatBuild:
    sources = list(map(plate_export.source_cube, cubes))
    assemblies = passes.assembly_counts(sources, GROUPS, FRAME)
    pieces = []
    for i, source in enumerate(sources):
        bone = _bone(source.group, source.tex or plate_export.tile(source, False))
        kind = Pass.LIT if bone == "headlights" else Pass.PAINT
        pieces.append(Piece(source, bone, kind, str(i), 0))
    layers = passes.split_pieces(pieces, frozenset(PROTOTYPE_PAINT))
    culls = []
    fixed = passes.build_pass(layers[Pass.FIXED], ATLAS_RULES, IDENTIFIER, BONES, BOUNDS, FRAME,
                              unculled=UNCULLED_BONES, culls=culls)
    paint = passes.build_pass(layers[Pass.PAINT], PAINT_RULES, IDENTIFIER + "_paint", BONES, BOUNDS, FRAME,
                              unculled=UNCULLED_BONES, culls=culls, height_limit=PAINT_HEIGHT,
                              fixed_regions={p.region for p in layers[Pass.FIXED]})
    lit = passes.build_pass(layers[Pass.LIT], ATLAS_RULES, IDENTIFIER + "_lit", BONES, BOUNDS, FRAME,
                            material=Pass.LIT)
    # Fixed and lit each have a colour and MER map. Both paint colours use uniform MER.
    if 2 * (len(fixed.pixels) + len(paint.pixels) + len(lit.pixels)) > 5 * 1024**2:
        raise ValueError("Decoded sports boat entity textures exceed 5 MiB")
    atlases = tinted_paint.paint_atlases(
        paint,
        tinted_paint.Finish("sportsboat", dict(zip(PROTOTYPE_PAINT, paint_shades(BAKED_HULL), strict=True))),
        tinted_paint.Finish("sportsboat_paint", dict(zip(PROTOTYPE_PAINT, TINT_SHADES, strict=True))),
        texture_variants.UniformMer(mer.Mer(0, 0, 16)),
    )
    finishes = [(rgb[:3], mer.Mer(0, 0, 24) if name == "gloss" else mer.MER_OFF)
                for palette in (C, HELM_C, U) for name, rgb in palette.items() if rgb not in PROTOTYPE_PAINT]
    return BoatBuild(fixed, paint, lit, atlases, passes.fixed_mer(fixed.pixels, finishes), assemblies, tuple(culls))


def write_textures(outputs, directory, built):
    fixed = texture_variants.Variant("sportsboat_fixed", built.fixed.pixels, built.fixed_mer)
    texture_variants.write_variants(outputs, directory, fixed.name, *built.fixed.layout.size, [fixed])
    retired = tinted_paint.retired_dye_stems("sportsboat") + ("sportsboat_mirror", "sportsboat_mirror_mer")
    variants = tinted_paint.write(outputs, directory, "sportsboat", built.atlases, retired=retired)
    outputs.remove(directory / "sportsboat_mirror.texture_set.json")
    passes.write_lit(outputs, directory, "sportsboat", built.lit)
    return variants
