"""Build independent Bedrock render passes from tagged plates and solid cubes.

Check assemblies in the source frame before split_pieces expands mixed plates and lamps.
Build each resulting layer separately. Bone pivots use the source frame, while locators
already use Bedrock coordinates. Only fixed and paint passes produce culling records.
"""

import struct
from collections.abc import Callable, Mapping, Sequence
from enum import Enum
from typing import NamedTuple

import plate_kit as kit
from tool_loader import load_tool

atlas_pack = load_tool("atlas_pack")
cube_tilt = load_tool("cube_tilt")
face_cull = load_tool("face_cull")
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

    @classmethod
    def parse(cls, name):
        try:
            return cls(name)
        except ValueError as error:
            raise TypeError(f"Unknown plate pass: {name!r}") from error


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


class Bone(NamedTuple):
    name: str
    parent: str | None
    pivot: tuple
    locators: dict | None = None


Bounds = Mapping[str, object]


def _geometry(identifier, bones, bounds, frame):
    result = []
    for name, parent, pivot, locators in bones:
        bone = {"name": name}
        if parent:
            bone["parent"] = parent
        bone["pivot"] = [s * v for s, v in zip(frame, pivot)]
        if locators:
            bone["locators"] = locators
        bone["cubes"] = []
        result.append(bone)
    return {"description": {"identifier": identifier, **bounds}, "bones": result}


def check_assemblies(cubes, assemblies: Mapping[str, int], *, frame=(1, 1, 1)) -> None:
    """Validate the source cubes before splitting, so a mixed plate counts only once."""
    table = {name: {"cubes": count} for name, count in assemblies.items()}
    assembly_counts(cubes, assemblies, frame, table)


def assembly_counts(cubes, assemblies, frame, table=None):
    """Allow partial builds to register groups without prescribing the complete model's counts."""
    members = {name: [] for name in assemblies}
    shapes = []
    for cube in cubes:
        shape, _ = plate_export.convert(cube, frame)
        shapes.append(shape)
        if cube_tilt.axis_count(shape) > 1:
            if cube.group not in members:
                raise ValueError(f"compound rotation outside a declared assembly: {cube.group}")
            members[cube.group].append(shape)
    cube_tilt.assert_axes(shapes, members, table)
    return {name: len(group) for name, group in members.items()}


def _rectangular_paint_layout(regions, rules, height_limit):
    # Minimum area can favor a taller shape even when a width-limited arrangement exists.
    gutter = rules.gutter_px
    sizes = [atlas_pack.Size(r.width + gutter, r.height + gutter) for r in regions]
    for order in atlas_pack.search_orders(sizes):
        for mode in atlas_pack.ScoreMode:
            placed = atlas_pack.attempt(sizes, rules.max_side + gutter, height_limit + gutter, order, mode)
            if placed is not None:
                width = max(r.x + r.w - gutter for r in placed.values())
                height = max(r.y + r.h - gutter for r in placed.values())
                return region_atlas.Layout(regions, (width, height), {
                    r.name: region_atlas.Placement(*placed[i][:2]) for i, r in enumerate(regions)})
    return None


def _layout(tiles, material, rules, height_limit):
    regions = {tile: region_atlas.Region(str(i), tile.w, tile.h, material,
                                         texture_io.texel_reader(tile.w, tile.rgba))
               for i, tile in enumerate(dict.fromkeys(tiles or [kit.Tex(1, 1, CLEAR)]))}
    try:
        layout = atlas_passes.pack_regions(regions.values(), rules)
    except ValueError:
        if height_limit is None:
            raise
        return regions, None
    if height_limit is not None and layout.size[1] > height_limit:
        layout = _rectangular_paint_layout(list(regions.values()), rules, height_limit)
    return regions, layout


def build_pass(pieces: Sequence[Piece], rules: atlas_passes.AtlasRules, identifier: str,
               bones: Sequence[Bone], bounds: Bounds, frame: tuple[int, int, int], *,
               material=None, unculled=(), culls=None, height_limit=None, fixed_regions=()) -> atlas_passes.AtlasPass:
    """Export one layer. Empty layers still need a valid atlas and the complete bone hierarchy."""
    if material is None:
        material = pieces[0].pass_ if pieces else Pass.FIXED
    if not isinstance(material, Pass) or any(p.pass_ is not material for p in pieces):
        raise TypeError(f"{identifier} requires one declared render pass")
    converted = [plate_export.convert(p.cube, frame) for p in pieces]
    tiles = [plate_export.tile(p.cube, mirrored) for p, (_, mirrored) in zip(pieces, converted)]
    regions, layout = _layout(tiles, material, rules, height_limit)
    if layout is None:
        # Mixed layers must overlay one cube texel for texel.
        tiles = [plate_export.half(tile) if p.cube.tex and p.region not in fixed_regions else tile
                 for p, tile in zip(pieces, tiles)]
        regions, layout = _layout(tiles, material, rules, height_limit)
        if layout is None:
            raise ValueError(f"Paint atlas exceeds {rules.max_side}x{height_limit} at its allowed density")
    geometry = _geometry(identifier, bones, bounds, frame)
    targets = {b["name"]: b["cubes"] for b in geometry["bones"]}
    for piece, tile, (shape, _) in zip(pieces, tiles, converted):
        region = regions[tile]
        faces = {}
        for side, rect in plate_export.face_rects(tile, piece.cube.tex is not None).items():
            faces[side] = region_atlas.RegionFace({}, region.name)
            atlas_passes.relocate_face(rect, region, layout, faces[side])
        targets[piece.bone].append({**shape, "uv": faces})
    pixels = rules.render_atlas(layout)
    if material in (Pass.FIXED, Pass.PAINT):
        # A plate is open on four sides and cannot occlude like a closed opaque box.
        opaque = face_cull.opaque_occluder(lambda *_: [((*layout.size, pixels), layout.size)])
        policy = face_cull.CullPolicy(unculled, lambda bone, cube: len(cube["uv"]) == 6 and opaque(bone, cube))
        cull = face_cull.cull_buried_faces(geometry, policy)
        geometry = cull.geometry
        if culls is not None:
            culls.append(cull)
    return atlas_passes.finish_pass(geometry, layout, rules, pixels)
