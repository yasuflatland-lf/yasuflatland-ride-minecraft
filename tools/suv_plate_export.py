"""Export the SUV plate pilot cubes as independently textured fixed, paint, khaki, lit and glass passes."""

import struct
import sys
from enum import Enum
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit as kit
import suv_plate_palette as palette
from suv_plate_dims import DOOR_PIVOTS, WHEEL_FL_CENTRE
from tool_loader import load_tool

plate_export = load_tool("plate_export")
atlas_passes = load_tool("atlas_passes")
region_atlas = load_tool("region_atlas")
geometry_passes = load_tool("geometry_passes")
face_cull = load_tool("face_cull")
cube_tilt = load_tool("cube_tilt")
texture_variants = load_tool("texture_variants")
texture_io = load_tool("texture_io")
lit_textures = load_tool("lit_textures")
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
CLEAR = bytes(4)
PAINT_RGB = frozenset(palette.PAINT_SHADES)
GLASS_MER = mer.Mer(0, 0, 32)
CHROME_MER = mer.Mer(255, 0, 40)
MIRROR_MER = mer.Mer(0, 0, 24)
# Visible bounds of the shipped SUV, so the pilot is never culled earlier than the car it replaces.
BOUNDS = {"visible_bounds_width": 7.25, "visible_bounds_height": 4.35, "visible_bounds_offset": [0.0, 1.45, 0.0]}
# Bone pivots in the prototype frame; every other bone turns about the origin.
BONES = (
    ("root", None, (0, 0, 0)),
    ("body", "root", (0, 0, 0)),
    ("headlights", "body", (0, 0, 0)),
    ("wheel_fl", "root", WHEEL_FL_CENTRE),
    ("door_fl", "body", DOOR_PIVOTS["door_fl"]),
)
# Every pilot bone holds plates tilted about more than one axis (tyre ring, fender, lens), so each is an
# assembly of its own and a compound rotation on any other group is still rejected.
ASSEMBLIES = tuple(name for name, _, _ in BONES[1:])


class Material(Enum):
    FIXED = "fixed"
    PAINT = "paint"
    LIT = "lit"
    GLASS = "glass"


class SuvPlateBuild(NamedTuple):
    fixed: atlas_passes.AtlasPass
    paint: atlas_passes.AtlasPass
    lit: atlas_passes.AtlasPass
    glass: atlas_passes.AtlasPass
    paint_pixels: bytes
    khaki_pixels: bytes
    fixed_mer: bytes
    culls: tuple


class Piece(NamedTuple):
    bone: str
    shape: dict
    tile: kit.Tex
    plate: bool


def _split(tile):
    """Yield (is_paint, tile) layers; a texel belongs to exactly one layer."""
    colors = {px: px[:3] in PAINT_RGB for px in set(struct.iter_unpack("4B", tile.rgba)) if px[3]}
    kinds = set(colors.values())
    for paint in sorted(kinds):
        if len(kinds) == 1:
            yield paint, tile
        else:
            mask = {px: bytes(px) if role == paint else CLEAR for px, role in colors.items()}
            data = b"".join(mask.get(px, CLEAR) for px in struct.iter_unpack("4B", tile.rgba))
            yield paint, kit.Tex(tile.w, tile.h, data)


def _geometry(identifier):
    pivots = {name: [s * v for s, v in zip(FRAME, pivot)] for name, _, pivot in BONES}
    bones = [{"name": name, **({"parent": parent} if parent else {}), "pivot": pivots[name], "cubes": []}
             for name, parent, _ in BONES]
    return {"description": {"identifier": identifier, **BOUNDS}, "bones": bones}


def _pass(pieces, material, identifier):
    tiles = [piece.tile for piece in pieces]
    regions = {tile: region_atlas.Region(str(i), tile.w, tile.h, material,
                                         texture_io.texel_reader(tile.w, tile.rgba))
               for i, tile in enumerate(dict.fromkeys(tiles or [kit.Tex(1, 1, CLEAR)]))}
    layout = atlas_passes.pack_regions(regions.values(), ATLAS_RULES)
    geometry = _geometry(identifier)
    bones = {b["name"]: b["cubes"] for b in geometry["bones"]}
    for piece in pieces:
        region = regions[piece.tile]
        faces = {}
        for side, rect in plate_export.face_rects(piece.tile, piece.plate).items():
            faces[side] = region_atlas.RegionFace({}, region.name)
            atlas_passes.relocate_face(rect, region, layout, faces[side])
        bones[piece.bone].append({**piece.shape, "uv": faces})
    pixels = region_atlas.render_atlas(layout)
    cull = None
    if material in (Material.FIXED, Material.PAINT):
        opaque = face_cull.opaque_occluder(lambda *_: [((*layout.size, pixels), layout.size)])
        policy = face_cull.CullPolicy(UNCULLED_BONES,
                                      lambda bone, cube: len(cube["uv"]) == 6 and opaque(bone, cube))
        cull = face_cull.cull_buried_faces(geometry, policy)
        geometry = cull.geometry
    return atlas_passes.finish_pass(geometry, layout, ATLAS_RULES, pixels), cull


def _scale(shade, tint):
    return tuple(round(c * t / 255) for c, t in zip(shade, tint))


def _recolor(pixels, shades):
    colors = {px: bytes((*shades.get(px[:3], px[:3]), px[3])) for px in set(struct.iter_unpack("4B", pixels))}
    return b"".join(colors[px] for px in struct.iter_unpack("4B", pixels))


def _fixed_mer(pixels):
    shiny = {palette.CHROME: CHROME_MER, palette.CHROME_DARK: CHROME_MER, palette.MIRROR_GLASS: MIRROR_MER}
    rgba = {key: bytes(value.rgba()) for key, value in shiny.items()}
    off = bytes(mer.MER_OFF.rgba())
    return b"".join(rgba.get(tuple(px[:3]), off) for px in struct.iter_unpack("4B", pixels))


def build(cubes: list, tags: list, identifier: str) -> SuvPlateBuild:
    if len(cubes) != len(tags):
        raise ValueError("Every cube needs exactly one tag")
    pieces = {material: [] for material in Material}
    members = {name: [] for name in ASSEMBLIES}
    shapes = []
    bone_names = {name for name, _, _ in BONES}
    for source, tag in zip(map(plate_export.source_cube, cubes), tags):
        if source.group not in bone_names:
            raise ValueError(f"Unknown bone: {source.group}")
        shape, mirrored = plate_export.convert(source, FRAME)
        shapes.append(shape)
        if cube_tilt.axis_count(shape) > 1:
            if source.group not in members:
                raise ValueError(f"compound rotation outside a declared assembly: {source.group}")
            members[source.group].append(shape)
        tile = plate_export.tile(source, mirrored)
        plate = source.tex is not None
        if tag.pass_ == "glass":
            pieces[Material.GLASS].append(Piece(source.group, shape, tile, plate))
            continue
        if tag.pass_ == "lit":
            pieces[Material.LIT].append(Piece(source.group, shape, tile, plate))
        for paint, art in _split(tile):
            material = Material.PAINT if paint else Material.FIXED
            pieces[material].append(Piece(source.group, shape, art, plate))
    cube_tilt.assert_axes(shapes, members)
    fixed, fixed_cull = _pass(pieces[Material.FIXED], Material.FIXED, identifier)
    paint, paint_cull = _pass(pieces[Material.PAINT], Material.PAINT, identifier + "_paint")
    lit, _ = _pass(pieces[Material.LIT], Material.LIT, identifier + "_lit")
    glass, _ = _pass(pieces[Material.GLASS], Material.GLASS, identifier + "_glass")
    # Cut-out materials are alpha tested, so a partial alpha texel would flicker or vanish on devices.
    for name, data in (("fixed", fixed.pixels), ("paint", paint.pixels), ("lit", lit.pixels)):
        if any(0 < a < 255 for a in data[3::4]):
            raise ValueError(f"The {name} pass has a partial-alpha texel")
    shades = {rgb: _scale(rgb, palette.KHAKI) for rgb in palette.PAINT_SHADES}
    return SuvPlateBuild(fixed, paint, lit, glass, paint.pixels, _recolor(paint.pixels, shades),
                         _fixed_mer(fixed.pixels), (fixed_cull, paint_cull))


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
    width, height = built.lit.layout.size
    pixel = texture_io.texel_reader(width, built.lit.pixels)
    lamp_texels = set()
    for bone in built.lit.geometry["minecraft:geometry"][0]["bones"]:
        for cube in bone["cubes"]:
            for face in cube["uv"].values():
                rect = region_atlas.UvRect.of(face).texels()
                lamp_texels.update((x, y) for y in range(rect.y0, rect.y1) for x in range(rect.x0, rect.x1))
    lit_textures.build_lit_textures(outputs, directory, stem, width, height, pixel,
                                    lambda x, y: (x, y) in lamp_texels and pixel(x, y)[3] != 0,
                                    opaque_unlit_cutouts=True)
