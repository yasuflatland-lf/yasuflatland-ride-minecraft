"""Generate the SUV from the reduced frozen exterior and the retained cabin."""

import sys
from collections import defaultdict
from functools import cache
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
cube_tilt = load_tool("cube_tilt")
face_cull = load_tool("face_cull")
dims = load_tool("suv_dims")
region_atlas = load_tool("region_atlas")
texture_io = load_tool("texture_io")
texture_variants = load_tool("texture_variants")

snapshot = load_tool("suv_snapshot")
straight_bars = load_tool("suv_bars")
tread = load_tool("suv_tread")
reduce = load_tool("suv_reduce")
bones = load_tool("suv_bones")
regions = load_tool("suv_regions")
palette = load_tool("suv_palette")
dash = load_tool("suv_dash")
gauges = load_tool("suv_gauges")
cabin = load_tool("suv_cabin")
gear = load_tool("suv_mode_gear")
export = load_tool("suv_export")
texture = load_tool("suv_texture")
material = load_tool("suv_material")
source_atlas = load_tool("suv_atlas")
suv_cubes = load_tool("suv_cubes")
suv_lens = load_tool("suv_lens")
mer = load_tool("mer")
globals().update({k: v for k, v in vars(load_tool("suv_interior_dims")).items() if k.isupper()})

IDENTIFIER = "geometry.yasu_ride.suv"
ATLAS = source_atlas.ATLAS
RULES = atlas_passes.AtlasRules(1, 384, None, region_atlas.render_atlas, region_atlas.audit)
FIXED_DENSITY = 2.5
PAINT_DENSITY = 1.5
# Experiment: the door skins sample the paint at 3 texels per model pixel; the study found door mottling
# only falls at that density. Fenders have no bone of their own, so they stay at PAINT_DENSITY.
DOOR_PAINT_DENSITY = dict.fromkeys(bones.DOORS, 3.0)
# Experiment ceiling: 6 MiB of decoded texels, up from the 735,744-byte allocation of the 1.25/0.5 build.
DECODED_TEXTURE_LIMIT = 6_291_456
BLENDED_BONES = ("rear_glass", "windows_sealed", "window_door_*")
# The glow bones use entity_emissive_alpha, which reads alpha as emissiveness.
NOT_ALPHA_TESTED_BONES = (*BLENDED_BONES, "glow_*")
# ADR 0167: the frozen Rubicon exterior carries compound rotations. They are registered per pass with
# pinned counts, so a cube that a patch or the reducer turns about a second axis fails generation.
ASSEMBLIES = {
    "exterior_fixed": {"owner": "suv", "cubes": 1683},
    "exterior_paint": {"owner": "suv", "cubes": 821},
}


class SuvBuild(NamedTuple):
    fixed: atlas_passes.AtlasPass
    paint: atlas_passes.AtlasPass
    lit: atlas_passes.AtlasPass
    paint_variants: list[texture_variants.Variant]
    fixed_mer: bytes


class CullCounts(NamedTuple):
    removed_faces: int
    removed_cubes: int


class Assets(NamedTuple):
    model: SuvBuild
    relief: bytes
    lit_mer: bytes
    culls: tuple[CullCounts, CullCounts]
    offsets: dict


def _retained_interior():
    cubes = [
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

    interior = [
        {"name": "body", "pivot": [0, 0, 0], "cubes": cubes},
        *[{"name": f"seat_{row * 2 + seat}", "parent": "body",
           "pivot": [x, CUSHION_TOP_Y, z]}
          for row, z in enumerate((FRONT_SEAT_Z + 2, REAR_SEAT_Z + 1))
          for seat, x in enumerate((RIDER_X, -RIDER_X))],
    ]
    export.fit_interior(interior)
    return interior


def _retained_samples(plan, geometry, indices, first_index):
    paint = palette.BODY_PAINTS[0]
    color, finish = texture.paint_pixel(paint), material.mer_pixel(paint)
    height = material.relief_pixel(material.RELIEF_KIND)

    @cache
    def sample(rect):
        width, length = rect.x1 - rect.x0, rect.y1 - rect.y0
        name = f"interior_{rect.x0}_{rect.y0}_{width}_{length}"
        def patch(painter):
            return lambda x, y: painter(rect.x0 + x, rect.y0 + y)
        image = regions.Image(width, length, texture_io.rgba_bytes(width, length, patch(color)))
        return name, image, patch(finish), patch(height)

    for bone in geometry["bones"]:
        for cube in bone.get("cubes", ()):
            index = first_index
            first_index += 1
            indices[bone["name"]].append(index)
            for side, face in cube["uv"].items():
                uv = region_atlas.UvRect.of(face)
                rect = uv.texels()
                plan.add(index, side, *sample(rect))
                region_atlas.UvRect(uv.u - rect.x0, uv.v - rect.y0, uv.w, uv.h).apply(face)


def _lit_lenses(plan, by_name, indices, game_cubes, first_index):
    """Add solid lit lens strips for the lamp faces the lit material cannot clip, and return the next index."""
    index = first_index
    for source, color in plan.lenses:
        bone, outline = game_cubes[source]
        for lens in suv_lens.disc_strips(outline):
            by_name[bone]["cubes"].append({**lens, "uv": {"north": None}})
            indices[bone].append(index)
            plan.lit.add(index, "north", f"swatch_{color:06x}_lens",
                         regions.Image(1, 1, color.to_bytes(3, "big") + bytes((regions.LAMP_GLOW_ALPHA,))),
                         mer.MER_LIT)
            index += 1
    return index


def _retained_parts(pivots, offsets, wheel_bounds):
    legacy = {"description": {"identifier": IDENTIFIER}, "bones": _retained_interior()}
    legacy["bones"].extend(gear.build(pivots, offsets, wheel_bounds))
    color = texture.paint_pixel(palette.BODY_PAINTS[0])
    size = ATLAS.width, ATLAS.height
    image = (*size, texture_io.rgba_bytes(*size, color))
    return face_cull.cull_buried_faces(
        legacy, face_cull.CullPolicy((), face_cull.opaque_occluder(lambda *_: [(image, size)])))


def _exterior_model(exterior, reduced):
    pivots = bones.pivots(exterior)
    by_name = {name: {"name": name, "pivot": pivot} for name, pivot in pivots.items()}
    for name, bone in by_name.items():
        if name in bones.DOOR_WINDOWS:
            bone["parent"] = name.removeprefix("window_")
        elif name != "root":
            bone["parent"] = "root" if name == "body" or name in bones.WHEELS else "body"
    by_name["root"]["pivot"] = [0, 17.4, 0]
    by_name["body"]["locators"] = {"exhaust": bones.locators(exterior)["exhaust"]}

    sources = {cube.index: cube for cube in exterior.cubes}
    indices = defaultdict(list)
    samples = []
    game_cubes = {}
    provenance = iter(reduced.index_map)
    for bone in reduced.geometry["bones"]:
        for cube in bone.get("cubes", ()):
            original = sources[next(provenance)[0]]
            name = bones.bone_of(original)
            faces = tuple(
                snapshot.SnapshotFace(face, *cube["uv"][side]["material"], None)
                if side in cube["uv"] else None
                for face, (side, _, _) in regions._FACE_AXES.items()
            )
            indices[name].append(len(samples))
            samples.append(original._replace(bone=name, size=tuple(cube["size"]), faces=faces))
            game_cube = {key: cube[key] for key in ("origin", "size", "pivot", "rotation") if key in cube}
            if "spare" in original.groups:
                # Lift the frozen spare clear of the solid centre bumper lip.
                for key in ("origin", "pivot"):
                    if key in game_cube:
                        x, y, z = game_cube[key]
                        game_cube[key] = [x, round(y + dims.SPARE_LIFT, 6), z]
            if game_cube["origin"] == [-1.8, 21.1, 44] and game_cube["size"] == [3.6, 3.6, 5.1]:
                # Meet the brake-light stalk at z=48.3 without crossing the spare hub.
                game_cube["size"] = [3.6, 3.6, 4.3]
            game_cube["uv"] = dict.fromkeys(cube["uv"])
            by_name[name].setdefault("cubes", []).append(game_cube)
            game_cubes[len(samples) - 1] = (name, game_cube)

    assigned = bones.assign(exterior)
    wheel_bounds = {name: cube_tilt.bounds(map(snapshot.to_game_cube, assigned[name]))
                    for name in bones.WHEELS}
    offsets = bones.wheel_offsets(exterior)
    retained = _retained_parts(pivots, offsets, wheel_bounds)
    # With sixteen paint variants and three fixed maps, the densities must fit DECODED_TEXTURE_LIMIT
    # even after region sharing.
    plan = regions.plan(samples, FIXED_DENSITY, PAINT_DENSITY, maps=tread.MAPS,
                        bone_paint_density=DOOR_PAINT_DENSITY)
    next_index = _lit_lenses(plan, by_name, indices, game_cubes, len(samples))
    _retained_samples(plan.fixed, retained.geometry, indices, next_index)
    for bone in retained.geometry["bones"]:
        if bone["name"] == "body":
            by_name["body"]["cubes"].extend(bone["cubes"])
        else:
            by_name[bone["name"]] = bone
    description = {"identifier": IDENTIFIER, **bones.description(assigned)}
    # The folded wheels sit outside the ground silhouette.
    description["visible_bounds_width"] = max(
        description["visible_bounds_width"],
        2 * max(abs(pivots[name][0] + offsets["fold"][name][0]) for name in bones.WHEELS) / 16
        + dims.TYRE_DIAMETER / 16,
    )
    return {"description": description, "bones": list(by_name.values())}, indices, plan, retained, offsets


def _assert_axes(render_pass, assembly):
    cubes = [cube for bone in render_pass.geometry["minecraft:geometry"][0]["bones"]
             for cube in bone.get("cubes", ())]
    members = {assembly: cube_tilt.compound_cubes(cubes)} if assembly else {}
    cube_tilt.assert_axes(cubes, members, {assembly: ASSEMBLIES[assembly]} if assembly else {})


def _build_assets():
    frozen = snapshot.load()
    exterior = tread.paint_tread(straight_bars.replace_straight_bars(
        frozen._replace(cubes=snapshot.select(frozen, exclude_group="root/body/interior"))))
    reduced = reduce.reduce(exterior)
    geometry, indices, plan, retained, offsets = _exterior_model(exterior, reduced)
    fixed, paint, lit = (regions.pack_geometry(p, geometry, indices, RULES, align_swatches=True)
                         for p in (plan.fixed, plan.paint, plan.lit))
    fixed, paint = (regions.binarize_alpha(p, NOT_ALPHA_TESTED_BONES) for p in (fixed, paint))
    for render_pass, assembly in ((fixed, "exterior_fixed"), (paint, "exterior_paint"), (lit, None)):
        _assert_axes(render_pass, assembly)
    fixed_mer = plan.fixed.mer_pixels(fixed)
    coat = texture_variants.UniformMer(plan.paint.mer_pixels(paint))
    paints = [
        texture_variants.Variant("suv" if i == 0 else f"suv_{dye.name}",
                                 plan.paint.paint_pixels(paint, dye), coat)
        for i, dye in enumerate(palette.BODY_PAINTS)
    ]
    flat = (material.FLAT_HEIGHT,) * 3 + (255,)
    relief = plan.fixed.companion(fixed, lambda sample: sample.relief, flat)
    built = SuvBuild(fixed, paint, lit, paints, fixed_mer)
    lit_mer = plan.lit.mer_pixels(lit)
    decoded = sum(map(len, (fixed.pixels, fixed_mer, relief, lit.pixels, lit_mer)))
    decoded += sum(map(len, {variant.color for variant in paints}))
    if decoded > DECODED_TEXTURE_LIMIT:
        raise ValueError(f"SUV textures decode to {decoded:,} bytes (limit {DECODED_TEXTURE_LIMIT:,})")

    # Retained parts have a fixed finish and were culled before packing.
    kept_faces, kept_cubes = atlas_passes.count_faces_and_cubes(retained.geometry, lambda *_: True)
    retained_counts = (kept_faces + retained.removed_faces, kept_cubes + retained.removed_cubes)
    original = regions.plan(
        [cube._replace(bone=bones.bone_of(cube)) for cube in exterior.cubes],
        FIXED_DENSITY, PAINT_DENSITY, maps=tread.MAPS, bone_paint_density=DOOR_PAINT_DENSITY,
    )
    culls = []
    for before, after, legacy in (
        (original.fixed, fixed, retained_counts),
        (original.paint, paint, (0, 0)),
    ):
        counts = atlas_passes.count_faces_and_cubes(after.geometry["minecraft:geometry"][0], lambda *_: True)
        culls.append(CullCounts(*(a + b - c for a, b, c in zip(
            before.visible_counts(), legacy, counts, strict=True))))
    return Assets(built, relief, lit_mer, tuple(culls), offsets)


def build() -> SuvBuild:
    return _build_assets().model


def _write_textures(out, directory, assets):
    built = assets.model
    relief_name = f"suv_{material.RELIEF_KIND}"
    out.rgba(directory / f"{relief_name}.png", *built.fixed.layout.size, assets.relief)
    fixed = texture_variants.write_variants(
        out, directory, "suv", *built.fixed.layout.size,
        [texture_variants.Variant("suv_fixed", built.fixed.pixels, built.fixed_mer)],
        relief=(material.RELIEF_KIND, relief_name),
        retired=tuple(f"suv_fixed_{dye.name}" for dye in palette.BODY_PAINTS[1:]),
    )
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
        face_cull.write_record(out, identifier, paths, cull, BLENDED_BONES)
    export.sync_animation(out, rp / "animations/yasu_ride/suv.anim.json", assets.offsets)
    export.item_icons(out, rp / "textures/items/yasu_ride")
    if out.check:
        out.finish("Stale SUV outputs:", "SUV model and textures are up to date")


if __name__ == "__main__":
    main(sys.argv[1:])
