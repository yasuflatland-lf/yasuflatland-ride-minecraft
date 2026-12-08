"""Export build-frame boat cubes as independently textured Bedrock render passes."""

import base64
import struct
import sys
from enum import Enum
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit as kit
from sportsboat_palette import C, HELM_C, HULL_PAINTS, PROTOTYPE_PAINT, paint_shades
from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
region_atlas = load_tool("region_atlas")
atlas_pack = load_tool("atlas_pack")
geometry_passes = load_tool("geometry_passes")
face_cull = load_tool("face_cull")
cube_tilt = load_tool("cube_tilt")
texture_variants = load_tool("texture_variants")
texture_io = load_tool("texture_io")
lit_textures = load_tool("lit_textures")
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
CLEAR = bytes(4)
IDENTIFIER = "geometry.yasu_ride.sportsboat"


class Material(Enum):
    FIXED = "fixed"
    PAINT = "paint"
    LIT = "lit"


class BoatBuild(NamedTuple):
    fixed: atlas_passes.AtlasPass
    paint: atlas_passes.AtlasPass
    lit: atlas_passes.AtlasPass
    paint_variants: list
    fixed_mer: bytes
    assemblies: dict
    culls: tuple


def _source(record):
    if not isinstance(record, dict):
        return record
    tex = record.get("tex")
    if tex:
        tex = kit.Tex(tex["w"], tex["h"], base64.b64decode(tex["rgba"]))
    return kit.Cube(record["group"], record["center"], record["size"], record["basis"],
                    record.get("color"), tex)


def _display(display):
    normal = kit.norm(display["normal"])
    right = kit.norm(kit.cross((0, 1, 0), normal))
    depth = 0.1
    # The front sits 0.12 px ahead of the glass to prevent z-fighting, with its 0.1 px depth behind it.
    center = kit.add(display["center"], kit.mul(normal, 0.12 - depth / 2))
    return kit.Cube("helm", center, (display["width"], display["height"], depth),
                    (right, kit.cross(normal, right), normal), C["screen"], None)


def _convert(source):
    x, y, z = source.basis
    # A left-handed basis cannot be a rotation, so flip its first axis and mirror the plate in _tile.
    mirrored = kit.dot(x, kit.cross(y, z)) < 0
    axes = (kit.mul(x, -1) if mirrored else x, y, z)
    matrix = [[FRAME[i] * axis[i] * FRAME[j] for j, axis in enumerate(axes)] for i in range(3)]
    pivot = [s * v for s, v in zip(FRAME, source.center)]
    shape = atlas_passes.rounded({
        "origin": [v - length / 2 for v, length in zip(pivot, source.size)],
        "pivot": pivot, "size": source.size, "rotation": cube_tilt._rotation_of(matrix)})
    return shape, mirrored


def display_shape(display):
    return _convert(_display(display))[0]


def _tile(source, mirrored):
    if source.tex is None:
        return kit.Tex(4, 4, bytes((*source.color, 255)[:4]) * 16)
    w, h, data = source.tex
    if len(data) != 4 * w * h:
        raise ValueError("Plate RGBA length does not match its dimensions")
    rows = []
    # Source (i, j) increases along +ex, +ey. Image rows run downward from +ey.
    for y in reversed(range(h)):
        row = data[4 * w * y:4 * w * (y + 1)]
        # North U starts at cube-local -x (+ex), but source column 0 is at -ex. Reverse columns
        # unless _convert already negated ex, as checked in game with the reference prototype.
        if not mirrored:
            row = b"".join(row[x:x + 4] for x in range(len(row) - 4, -1, -4))
        rows.append(row)
    return kit.Tex(w, h, b"".join(rows))


def _half(tile):
    w, h, data = tile
    nw, nh = (w + 1) // 2, (h + 1) // 2
    sampled = bytearray()
    for y in range(nh):
        top = 2 * y * w
        bottom = min(2 * y + 1, h - 1) * w
        for x in range(nw):
            left, right = 2 * x, min(2 * x + 1, w - 1)
            offsets = [4 * (row + col) for row in (bottom, top) for col in (right, left)]
            # Prefer the original sample while preserving thin paint around transparent cutouts.
            start = next((i for i in offsets if data[i + 3]), offsets[0])
            sampled.extend(data[start:start + 4])
    return kit.Tex(nw, nh, bytes(sampled))


def _split(tile):
    colors = {px: (px[:3] in PROTOTYPE_PAINT) for px in set(struct.iter_unpack("4B", tile.rgba)) if px[3]}
    kinds = set(colors.values())
    for paint in sorted(kinds):
        if len(kinds) == 1:
            yield paint, tile
        else:
            mask = {px: bytes(px) if role == paint else CLEAR for px, role in colors.items()}
            data = b"".join(mask.get(px, CLEAR) for px in struct.iter_unpack("4B", tile.rgba))
            yield paint, kit.Tex(tile.w, tile.h, data)


class Piece(NamedTuple):
    bone: str
    shape: dict
    tile: kit.Tex
    plate: bool
    entirely_paint: bool


def _geometry(suffix):
    bones = [
        {"name": "root", "pivot": [0, 7, 22], "cubes": []},
        # At the deckDraft water line, round up the rearmost vertex plus the foam emitter radius (#2631).
        {"name": "body", "parent": "root", "pivot": [0, 0, 0], "cubes": [],
         "locators": {"jet_left": [4.75, 7.2, 64], "jet_right": [-4.75, 7.2, 64]}},
        {"name": "headlights", "parent": "body", "pivot": [0, 0, 0], "cubes": []},
        {"name": "windshield", "parent": "body", "pivot": [0, 0, 0], "cubes": []},
    ]
    return {"description": {"identifier": IDENTIFIER + suffix, "visible_bounds_width": 10,
                            "visible_bounds_height": 5, "visible_bounds_offset": [0, 2, 0]},
            "bones": bones}


def _rectangular_paint_layout(regions):
    # Minimum area can favor a taller shape even when a 512x256 arrangement exists.
    gutter = PAINT_RULES.gutter_px
    sizes = [atlas_pack.Size(r.width + gutter, r.height + gutter) for r in regions]
    for order in atlas_pack.search_orders(sizes):
        for mode in atlas_pack.ScoreMode:
            placed = atlas_pack.attempt(sizes, PAINT_RULES.max_side + gutter, PAINT_HEIGHT + gutter, order, mode)
            if placed is not None:
                width = max(r.x + r.w - gutter for r in placed.values())
                height = max(r.y + r.h - gutter for r in placed.values())
                return region_atlas.Layout(regions, (width, height), {
                    r.name: region_atlas.Placement(*placed[i][:2]) for i, r in enumerate(regions)})
    return None


def _pass(pieces, material, suffix, half=False):
    # Only entirely painted plates can halve because mixed layers overlay one cube texel for texel.
    tiles = [(_half(p.tile) if half and p.entirely_paint else p.tile) for p in pieces]
    regions = {tile: region_atlas.Region(str(i), tile.w, tile.h, material,
                                         texture_io.texel_reader(tile.w, tile.rgba))
               for i, tile in enumerate(dict.fromkeys(tiles or [kit.Tex(1, 1, CLEAR)]))}
    rules = PAINT_RULES if material == Material.PAINT else ATLAS_RULES
    try:
        layout = atlas_passes.pack_regions(regions.values(), rules)
    except ValueError:
        if material != Material.PAINT:
            raise
        layout = None
    if material == Material.PAINT and layout is not None and layout.size[1] > PAINT_HEIGHT:
        layout = _rectangular_paint_layout(list(regions.values()))
    if layout is None:
        if not half:
            return _pass(pieces, material, suffix, half=True)
        raise ValueError(f"Paint atlas exceeds {rules.max_side}x{PAINT_HEIGHT} at its allowed density")
    geometry = _geometry(suffix)
    bones = {b["name"]: b["cubes"] for b in geometry["bones"]}
    for piece, tile in zip(pieces, tiles):
        region = regions[tile]
        sides = ("north", "south") if piece.plate else ("north", "south", "east", "west", "up", "down")
        faces = {}
        for side in sides:
            if piece.plate:
                # Only the broad faces carry the texture. South faces the other way, so
                # negative U width from the far edge keeps texels at the same places on the plate.
                u, width = (tile.w, -tile.w) if side == "south" else (0, tile.w)
                rect = region_atlas.UvRect(u, 0, width, tile.h)
            else:
                # Filtering the inner 2x2 of a solid's 4x4 swatch never reaches a neighbouring region.
                rect = region_atlas.UvRect(1, 1, 2, 2)
            faces[side] = region_atlas.RegionFace({}, region.name)
            atlas_passes.relocate_face(rect, region, layout, faces[side])
        bones[piece.bone].append({**piece.shape, "uv": faces})
    pixels = region_atlas.render_atlas(layout)
    if material == Material.LIT:
        cull = None
        geometry = geometry_passes.keep_faces(geometry, {
            (i, j): cube["uv"] for i, b in enumerate(geometry["bones"]) if b["name"] == "headlights"
            for j, cube in enumerate(b["cubes"])})
    else:
        # A plate is open on four sides and cannot occlude like a closed opaque box.
        opaque = face_cull.opaque_occluder(lambda *_: [((*layout.size, pixels), layout.size)])
        policy = face_cull.CullPolicy(UNCULLED_BONES,
                                      lambda bone, cube: len(cube["uv"]) == 6 and opaque(bone, cube))
        cull = face_cull.cull_buried_faces(geometry, policy)
        geometry = cull.geometry
    return atlas_passes.finish_pass(geometry, layout, rules, pixels), cull


def _bone(group, tile):
    if group == "headlights":
        return "headlights"
    if any(0 < a < 255 for a in tile.rgba[3::4]):
        return "windshield"
    return "body"


def build(cubes: list, display: dict) -> BoatBuild:
    pieces = {material: [] for material in Material}
    members = {group: [] for group in GROUPS}
    shapes = []
    for source in [*map(_source, cubes), _display(display)]:
        shape, mirrored = _convert(source)
        shapes.append(shape)
        if cube_tilt.axis_count(shape) > 1:
            if source.group not in members:
                raise ValueError(f"compound rotation outside a declared assembly: {source.group}")
            members[source.group].append(shape)
        tile = _tile(source, mirrored)
        bone = _bone(source.group, tile)
        plate = source.tex is not None
        if bone == "headlights":
            pieces[Material.LIT].append(Piece(bone, shape, tile, plate, False))
        layers = list(_split(tile))
        for paint, art in layers:
            material = Material.PAINT if paint else Material.FIXED
            pieces[material].append(Piece(bone, shape, art, plate, plate and paint and len(layers) == 1))
    cube_tilt.assert_axes(shapes, members)
    fixed, fixed_cull = _pass(pieces[Material.FIXED], Material.FIXED, "")
    paint, paint_cull = _pass(pieces[Material.PAINT], Material.PAINT, "_paint")
    lit, _ = _pass(pieces[Material.LIT], Material.LIT, "_lit")
    # Fixed and lit each decode colour and MER images. Counting every paint entry, including
    # those that share a file, gives an upper bound.
    if 2*len(fixed.pixels) + len(HULL_PAINTS)*len(paint.pixels) + 2*len(lit.pixels) > 16*1024**2:
        raise ValueError("Decoded sports boat entity textures exceed 16 MiB")
    variants = []
    coat = texture_variants.UniformMer(mer.Mer(0, 0, 16))
    for name, base in HULL_PAINTS.items():
        shades = dict(zip(PROTOTYPE_PAINT, paint_shades(base)))
        colors = {px: bytes((*shades.get(px[:3], px[:3]), px[3]))
                  for px in set(struct.iter_unpack("4B", paint.pixels))}
        data = b"".join(colors[px] for px in struct.iter_unpack("4B", paint.pixels))
        stem = "sportsboat" if name == "khaki" else f"sportsboat_{name}"
        variants.append(texture_variants.Variant(stem, data, coat))
    gloss = {bytes(C["gloss"]), bytes(HELM_C["gloss"])}
    off, shiny = bytes(mer.MER_OFF.rgba()), bytes(mer.Mer(0, 0, 24).rgba())
    fixed_mer = b"".join(shiny if px[:3] in gloss else off
                         for (px,) in struct.iter_unpack("4s", fixed.pixels))
    return BoatBuild(fixed, paint, lit, variants, fixed_mer, {k: len(v) for k, v in members.items()},
                     (fixed_cull, paint_cull))


def write_textures(outputs, directory, built):
    fixed = texture_variants.Variant("sportsboat_fixed", built.fixed.pixels, built.fixed_mer)
    texture_variants.write_variants(outputs, directory, fixed.name, *built.fixed.layout.size, [fixed])
    variants = texture_variants.write_variants(outputs, directory, "sportsboat", *built.paint.layout.size,
                                               built.paint_variants, retired=("sportsboat_mirror", "sportsboat_mirror_mer"))
    outputs.remove(directory / "sportsboat_mirror.texture_set.json")
    width, height = built.lit.layout.size
    pixel = texture_io.texel_reader(width, built.lit.pixels)
    lamp_texels = set()
    for bone in built.lit.geometry["minecraft:geometry"][0]["bones"]:
        for cube in bone["cubes"]:
            for face in cube["uv"].values():
                rect = region_atlas.UvRect.of(face).texels()
                lamp_texels.update((x, y) for y in range(rect.y0, rect.y1) for x in range(rect.x0, rect.x1))
    lit_textures.build_lit_textures(outputs, directory, "sportsboat", width, height, pixel,
                                    lambda x, y: (x, y) in lamp_texels and pixel(x, y)[3] != 0,
                                    opaque_unlit_cutouts=True)
    return variants
