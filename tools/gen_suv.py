"""Generate the model and textures for the Yasuflatland Ride SUV.

Coordinates are in pixels (16 px = 1 block). The definitions below use "forward +z, right +x",
and are rotated 180° around the Y axis just before writing, because in Bedrock the front of an
entity is on the -z side of the model.
Bone names follow the convention (ADR 0009, 0022, 0043, 0192): root / body / headlights / tail_lights /
wheel_fl / wheel_fr / wheel_rl / wheel_rr / glow_fl / glow_fr / glow_rl / glow_rr / rear_glass / windows_sealed /
prop_rl / prop_rr / arm_fl / arm_fr / arm_rl / arm_rr / sub_arm_rl / sub_arm_rr / door_fr / door_rr / door_fl /
door_rl / seat_0..3.
"""
import sys
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import NamedTuple

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
cube_tilt = load_tool("cube_tilt")
face_cull = load_tool("face_cull")
geometry_passes = load_tool("geometry_passes")
lit_textures = load_tool("lit_textures")
mer = load_tool("mer")
region_atlas = load_tool("region_atlas")
texture_io = load_tool("texture_io")
texture_variants = load_tool("texture_variants")

globals().update({k: v for k, v in vars(load_tool("suv_dims")).items() if k.isupper()})
palette = load_tool("suv_palette")
body_parts = load_tool("suv_body")
dash = load_tool("suv_dash")
gauges = load_tool("suv_gauges")
cabin = load_tool("suv_cabin")
running_gear = load_tool("suv_running_gear")
export = load_tool("suv_export")
texture = load_tool("suv_texture")
material = load_tool("suv_material")
source_atlas = load_tool("suv_atlas")
ATLAS = source_atlas.ATLAS
suv_cubes = load_tool("suv_cubes")


IDENTIFIER = "geometry.yasu_ride.suv"
ASSEMBLIES = body_parts.ASSEMBLIES
SWATCH_CELL = ATLAS.grid.cell


class SuvBuild(NamedTuple):
    fixed: atlas_passes.AtlasPass
    paint: atlas_passes.AtlasPass
    lit: atlas_passes.AtlasPass
    paint_variants: list[texture_variants.Variant]
    fixed_mer: bytes
    assemblies: dict[str, int]


class Surface(Enum):
    FIXED = "fixed"
    PAINT = "paint"


def _source_geometry():
    bone_cubes = body_parts.build()
    hull_turn_ids = {id(c) for c in cube_tilt.compound_cubes([c for cubes in bone_cubes.values() for c in cubes])}
    body = bone_cubes["body"]
    body += [
        *dash.dash_slab_cubes(),
        # Front seats stop inside the door skins and the rear bench inside the rear wheel liners (ADR 0215).
        *cabin.pleated_seat(2, SEAT_OUTER_X, FRONT_SEAT_Z),
        *cabin.pleated_seat(-SEAT_OUTER_X, -2, FRONT_SEAT_Z),
        *cabin.pleated_seat(-REAR_SEAT_OUTER_X, 0, REAR_SEAT_Z),
        *cabin.pleated_seat(0, REAR_SEAT_OUTER_X, REAR_SEAT_Z),
        *cabin.steering_cubes(),
        *gauges.gauge_cluster_cubes(),
        *dash.dash_fittings_cubes(),
        *suv_cubes.shifted_z([*cabin.floor_console_cubes(), *cabin.pedal_cubes()], INTERIOR_SHIFT_Z),
    ]

    def door(name):
        """A door hinged at its front edge on the body side; the front doors carry the mirrors."""
        side = 1 if name.endswith("l") else -1
        hinge = REAR_DOOR_HINGE_Z if name.startswith("door_r") else FRONT_DOOR_HINGE_Z
        return {"name": name, "parent": "body", "pivot": [-side * DOOR_HINGE_X, FLOOR_Y, hinge], "cubes": bone_cubes[name]}

    geometry = {
        "description": {
            "identifier": IDENTIFIER,
            "texture_width": ATLAS.width,
            "texture_height": ATLAS.height,
            "visible_bounds_width": 5,
            "visible_bounds_height": 3,
            "visible_bounds_offset": [0, 1, 0],
        },
        "bones": [
            {"name": "root", "pivot": [0, 12, 0]},
            {"name": "body", "parent": "root", "pivot": [0, FLOOR_Y, 0], "cubes": body,
             "locators": {"exhaust": [EXHAUST_X, EXHAUST_Y, EXHAUST_Z]}},
            *[{"name": name, "parent": "body", "pivot": [0, FLOOR_Y, 0], "cubes": bone_cubes[name]}
              for name in ("headlights", "tail_lights")],
            # Shown only in flight by the render controller (ADR 0026)
            {"name": "rear_glass", "parent": "body", "pivot": [0, FLOOR_Y, 0],
             "cubes": bone_cubes["rear_glass"]},
            running_gear.wheel("wheel_fl", -1, FRONT_AXLE_Z),
            running_gear.wheel("wheel_fr", +1, FRONT_AXLE_Z),
            running_gear.wheel("wheel_rl", -1, REAR_AXLE_Z),
            running_gear.wheel("wheel_rr", +1, REAR_AXLE_Z),
            # Hidden until the submarine form shows them (ADR 0040)
            {"name": "windows_sealed", "parent": "body", "pivot": [0, FLOOR_Y, 0], "cubes": bone_cubes["windows_sealed"]},
            running_gear.prop("prop_rl", -1, REAR_AXLE_Z),
            running_gear.prop("prop_rr", +1, REAR_AXLE_Z),
            running_gear.glow("glow_fl", -1, FRONT_AXLE_Z),
            running_gear.glow("glow_fr", +1, FRONT_AXLE_Z),
            running_gear.glow("glow_rl", -1, REAR_AXLE_Z),
            running_gear.glow("glow_rr", +1, REAR_AXLE_Z),
            running_gear.arm("arm_fl", -1, FRONT_AXLE_Z),
            running_gear.arm("arm_fr", +1, FRONT_AXLE_Z),
            running_gear.arm("arm_rl", -1, REAR_AXLE_Z),
            running_gear.arm("arm_rr", +1, REAR_AXLE_Z),
            running_gear.sub_arm("sub_arm_rl", -1, REAR_AXLE_Z),
            running_gear.sub_arm("sub_arm_rr", +1, REAR_AXLE_Z),
            *[door(n) for n in body_parts.DOORS],
            {"name": "seat_0", "parent": "body", "pivot": [RIDER_X, CUSHION_TOP_Y, FRONT_SEAT_Z + 2]},
            {"name": "seat_1", "parent": "body", "pivot": [-RIDER_X, CUSHION_TOP_Y, FRONT_SEAT_Z + 2]},
            {"name": "seat_2", "parent": "body", "pivot": [RIDER_X, CUSHION_TOP_Y, REAR_SEAT_Z + 1]},
            {"name": "seat_3", "parent": "body", "pivot": [-RIDER_X, CUSHION_TOP_Y, REAR_SEAT_Z + 1]},
        ],
    }

    export.scale_geometry(geometry)
    export.turn_around(geometry["bones"])
    model_cubes = [cube for bone in geometry["bones"] for cube in bone.get("cubes", [])]
    compound = cube_tilt.compound_cubes(model_cubes)
    hull_turns = [cube for cube in compound if id(cube) in hull_turn_ids]
    arcs = [cube for cube in compound if id(cube) not in hull_turn_ids]
    counts = {**ASSEMBLIES, **cabin.ASSEMBLIES}
    cube_tilt.assert_axes(model_cubes, {"arc": arcs, "hull_turns": hull_turns},
                          {name: {"owner": "suv", "cubes": count} for name, count in counts.items()})
    return geometry


def _source_regions():
    return {
        **{name: source_atlas.Region(name, *ATLAS.grid.origin(i), SWATCH_CELL, SWATCH_CELL)
           for i, name in enumerate(palette.NAMES)},
        **{r.name: r for block in source_atlas.BLOCKS.values() for r in block.regions},
    }


def _faces(geometry):
    for bone in geometry["bones"]:
        for cube in bone.get("cubes", []):
            yield from cube["uv"].values()


def _locate_faces(geometry):
    regions = _source_regions()
    located = {}
    for face in _faces(geometry):
        uv = region_atlas.UvRect.of(face)
        if uv not in located:
            rect = uv.texels()
            found = [r.name for r in regions.values()
                     if r.x <= rect.x0 < rect.x1 <= r.x + r.w and r.y <= rect.y0 < rect.y1 <= r.y + r.h]
            if len(found) != 1:
                raise ValueError(f"SUV face {uv} does not sample one source region")
            located[uv] = found[0]
    return located


def _lit_bone(name):
    return name in ("headlights", "tail_lights") or name.startswith("glow_")


def _specs(located):
    def paints(_bone, cube, side):
        return located[region_atlas.UvRect.of(cube["uv"][side])] == "body"

    return (
        geometry_passes.PassSpec(IDENTIFIER, lambda *face: not paints(*face)),
        geometry_passes.PassSpec(f"{IDENTIFIER}_paint", paints),
        geometry_passes.PassSpec(f"{IDENTIFIER}_lit", lambda bone, cube, side: _lit_bone(bone)),
    )


def _partition(geometry, specs):
    fixed, paint = geometry_passes.partition_geometry(geometry, specs[:2])
    lit = geometry_passes.select_faces(geometry, specs[2])
    return fixed, paint, lit


def _source_pixels():
    khaki = palette.BODY_PAINTS[0]
    base = texture.paint_pixel(khaki)
    lit = lit_textures.lit_color_pixel(base, texture.is_lit, opaque_unlit_cutouts=True,
                                      lit_pixel=texture.lit_pixel(khaki))
    return base, lit


def _cull_source(source, base, lit):
    # Dyeing changes only RGB. Check both alpha maps before splitting potentially mixed cubes.
    size = ATLAS.width, ATLAS.height
    textures = [((*size, texture_io.rgba_bytes(*size, pixel)), size) for pixel in (base, lit)]
    policy = face_cull.CullPolicy((), face_cull.opaque_occluder(lambda *_: textures))
    return face_cull.cull_buried_faces(source, policy).geometry


def preview_source():
    """Use the construction UV space to preserve face and texel draw order in the preview."""
    source = _cull_source(_source_geometry(), *_source_pixels())
    return source, _partition(source, _specs(_locate_faces(source)))


def _region(source, pixel):
    surface = Surface.PAINT if source.name == "body" else Surface.FIXED
    width, height = ((size + SWATCH_CELL - 1) // SWATCH_CELL * SWATCH_CELL
                     for size in (source.w, source.h))
    return region_atlas.Region(
        source.name, width, height, surface,
        lambda u, v: pixel(source.x + min(u, source.w - 1), source.y + min(v, source.h - 1)))


def _companion(layout, sources, pixel):
    regions = [_region(sources[r.name], pixel) for r in layout.regions]
    placements = {r.name: layout.placement(r.name) for r in regions}
    return region_atlas.render_atlas(region_atlas.Layout(regions, layout.size, placements))


def _pack_pass(geometry, located, pixel, companions=(), dye_regions=()):
    sources = _source_regions()
    names = {located[region_atlas.UvRect.of(face)] for face in _faces(geometry)}
    regions = {name: _region(sources[name], pixel) for name in sorted(names)}

    def share_key(region):
        # Colour alone cannot authorize a mirror of a nonuniform companion map.
        if region.name in dye_regions:
            return region.name
        source = sources[region.name]
        values = []
        for companion in companions:
            first = companion(source.x, source.y)
            if any(companion(source.x + u, source.y + v) != first
                   for v in range(source.h) for u in range(source.w)):
                return region.name
            values.append(first)
        return tuple(values)

    # Align the swatches to 4x4 mip footprints, even beside detailed textures.
    rules = atlas_passes.AtlasRules(SWATCH_CELL, ATLAS.width, share_key,
                                   region_atlas.render_atlas, region_atlas.audit)
    layout = atlas_passes.pack_regions(regions.values(), rules)
    for face in _faces(geometry):
        uv = region_atlas.UvRect.of(face)
        name = located[uv]
        source = sources[name]
        local = region_atlas.UvRect(uv.u - source.x, uv.v - source.y, uv.w, uv.h)
        atlas_passes.relocate_face(local, regions[name], layout, face)
    return (atlas_passes.finish_pass(geometry, layout, rules),
            *(_companion(layout, sources, companion) for companion in companions))


class CullCounts(NamedTuple):
    removed_faces: int
    removed_cubes: int


@dataclass
class _Assets:
    model: SuvBuild
    fixed_variants: list[texture_variants.Variant]
    relief: bytes
    lit_mer: bytes
    culls: tuple[CullCounts, CullCounts]


def _build_assets():
    source = _source_geometry()
    located = _locate_faces(source)
    specs = _specs(located)
    base_pixel, lit_pixel = _source_pixels()
    shipped = _cull_source(source, base_pixel, lit_pixel)
    fixed_geo, paint_geo, lit_geo = _partition(shipped, specs)

    khaki = palette.BODY_PAINTS[0]
    # The unlit lens has dye-coloured corners outside the circle, with the lens's fixed MER.
    fixed, fixed_mer, relief = _pack_pass(fixed_geo, located, base_pixel,
                                         (material.mer_pixel(khaki), material.relief_pixel(material.RELIEF_KIND)),
                                         dye_regions=("headlight.lens",))
    paint, = _pack_pass(paint_geo, located, base_pixel)
    lit_mer_pixel = mer.mer_painter(lambda x, y: mer.MER_LIT if texture.is_lit(x, y) else mer.MER_OFF)
    lit, lit_mer = _pack_pass(lit_geo, located, lit_pixel, (lit_mer_pixel,))

    sources = _source_regions()
    coat = texture_variants.UniformMer(mer.DIELECTRIC_PAINT)
    fixed_variants = []
    paint_variants = []
    for dye in palette.BODY_PAINTS:
        suffix = "" if dye == khaki else f"_{dye.name}"
        pixel = texture.paint_pixel(dye)
        fixed_variants.append(texture_variants.Variant(
            f"suv_fixed{suffix}", _companion(fixed.layout, sources, pixel), fixed_mer))
        paint_variants.append(texture_variants.Variant(
            f"suv{suffix}", _companion(paint.layout, sources, pixel), coat))
    culls = []
    for spec in specs[:2]:
        before = atlas_passes.count_faces_and_cubes(source, spec.keeps_face)
        after = atlas_passes.count_faces_and_cubes(shipped, spec.keeps_face)
        culls.append(CullCounts(*(a - b for a, b in zip(before, after, strict=True))))
    return _Assets(SuvBuild(fixed, paint, lit, paint_variants, fixed_mer, ASSEMBLIES.copy()),
                   fixed_variants, relief, lit_mer, tuple(culls))


def build() -> SuvBuild:
    return _build_assets().model


def _write_textures(out, directory, assets):
    built = assets.model
    relief_name = f"suv_{material.RELIEF_KIND}"
    out.rgba(directory / f"{relief_name}.png", *built.fixed.layout.size, assets.relief)
    fixed = texture_variants.write_variants(out, directory, "suv", *built.fixed.layout.size,
                                            assets.fixed_variants, relief=(material.RELIEF_KIND, relief_name))
    for kind in material.RELIEF_KINDS:
        if kind != material.RELIEF_KIND:
            out.remove(directory / f"suv_{kind}.png")
    paint = texture_variants.write_variants(out, directory, "suv_paint", *built.paint.layout.size,
                                           built.paint_variants, preserve=("suv_mer",))
    out.rgba(directory / "suv_lit.png", *built.lit.layout.size, built.lit.pixels)
    out.rgba(directory / "suv_lit_mer.png", *built.lit.layout.size, assets.lit_mer)
    texture_io.write_texture_set(out, directory, "suv_lit")
    return fixed, paint


def main(argv):
    rp = Path(argv[0])
    out = texture_io.Outputs("--check" in argv[1:])
    assets = _build_assets()
    built = assets.model
    for render_pass in (built.fixed, built.paint, built.lit):
        identifier = render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]
        stem = identifier.removeprefix("geometry.yasu_ride.")
        out.json(rp / f"models/entity/yasu_ride/{stem}.geo.json", render_pass.geometry)
    variants = _write_textures(out, rp / "textures/entity/yasu_ride", assets)
    for identifier, textures, cull in zip(
        (IDENTIFIER, f"{IDENTIFIER}_paint"),
        variants, assets.culls, strict=True,
    ):
        paths = (f"textures/entity/yasu_ride/{name}" for name in dict.fromkeys(textures.color_of.values()))
        face_cull.write_record(out, identifier, paths, cull, ())
    export.sync_animation(out, rp / "animations/yasu_ride/suv.anim.json", export.scaled)
    export.item_icons(out, rp / "textures/items/yasu_ride")
    if out.check:
        out.finish("Stale SUV outputs:", "SUV model and textures are up to date")


if __name__ == "__main__":
    main(sys.argv[1:])
