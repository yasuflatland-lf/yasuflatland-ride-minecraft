"""Generate the scooter foundation; area builders replace placeholders independently."""

import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

dims = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
cube_tilt = load_tool("cube_tilt")
texture_io = load_tool("texture_io")
scooter_textures = load_tool("scooter_textures")
scooter_engine = load_tool("scooter_engine")
region_atlas = load_tool("region_atlas")
geometry_passes = load_tool("geometry_passes")
atlas_passes = load_tool("atlas_passes")
face_cull = load_tool("face_cull")

AtlasPass = atlas_passes.AtlasPass
rounded = atlas_passes.rounded
relocate_face = atlas_passes.relocate_face

ATLAS_RULES = atlas_passes.AtlasRules(
    gutter_px=atlas.GUTTER_TEXELS,
    max_side=atlas.MAX_SIDE_TEXELS,
    share_key=lambda r: (r.material, atlas.is_lit_region(r.name)),
    render_atlas=atlas.render_atlas,
    audit=atlas.audit,
)

UNCULLED_BONES = ("glow_*", "headlights", "tail_lights")

AREA_ORDER = (
    "running",
    "stand",
    "struts",
    "body",
    "floor",
    "rear",
    "engine",
    "head",
    "shield",
    "glow",
)

ASSEMBLIES = {
    "running_wheel_front": {"owner": "scooter", "cubes": 777},
    "running_wheel_rear": {"owner": "scooter", "cubes": 777},
    "running_spring": {"owner": "scooter", "cubes": 112},
    "running_stand": {"owner": "scooter", "cubes": 2},
    "running_pedal": {"owner": "scooter", "cubes": 3},
    "shield_face": {"owner": "scooter", "cubes": 105},
    "shield_trim": {"owner": "scooter", "cubes": 66},
    "shield_ridge": {"owner": "scooter", "cubes": 110},
    "shield_fender": {"owner": "scooter", "cubes": 295},
    "body_cowl": {"owner": "scooter", "cubes": 594},
    "body_tail": {"owner": "scooter", "cubes": 216},
    "body_frame": {"owner": "scooter", "cubes": 148},
    "body_floor": {"owner": "scooter", "cubes": 164},
    "rear_seat": {"owner": "scooter", "cubes": 162},
    "rear_lamp": {"owner": "scooter", "cubes": 130},
    "rear_dome": {"owner": "scooter", "cubes": 48},
    "rear_cage": {"owner": "scooter", "cubes": 10},
    "rear_flange": {"owner": "scooter", "cubes": 4},
    "rear_plate": {"owner": "scooter", "cubes": 4},
    "engine_casting": {"owner": "scooter", "cubes": 42},
    "engine_fan": {"owner": "scooter", "cubes": 32},
    "engine_kick": {"owner": "scooter", "cubes": 18},
    "engine_muffler": {"owner": "scooter", "cubes": 114},
    "engine_header": {"owner": "scooter", "cubes": 66},
    "head_collar": {"owner": "scooter", "cubes": 36},
    "head_headset": {"owner": "scooter", "cubes": 120},
    "head_bib": {"owner": "scooter", "cubes": 120},
    "head_meter": {"owner": "scooter", "cubes": 24},
    "head_lamp": {"owner": "scooter", "cubes": 72},
    "head_controls": {"owner": "scooter", "cubes": 64},
    "head_levers": {"owner": "scooter", "cubes": 6},
    "head_mirrors": {"owner": "scooter", "cubes": 52},
}

BONES = (
    ("root", None, (0, 0, 0)),
    ("body", "root", (0, 0, 0)),
    ("steer", "root", dims.STEER_PIVOT),
    (dims.FOLD_BONES["front"], "steer", (0, dims.AXLE_Y, dims.FRONT_AXLE_Z)),
    ("wheel_front", dims.FOLD_BONES["front"], (0, dims.AXLE_Y, dims.FRONT_AXLE_Z)),
    ("glow_front", dims.FOLD_BONES["front"], (0, dims.AXLE_Y, dims.FRONT_AXLE_Z)),
    (dims.STRUT_BONES["front"], "steer", (0, dims.AXLE_Y, dims.FRONT_AXLE_Z)),
    ("headlights", "steer", (0, 0, 0)),
    (dims.FOLD_BONES["rear"], "body", (0, dims.AXLE_Y, dims.REAR_AXLE_Z)),
    ("wheel_rear", dims.FOLD_BONES["rear"], (0, dims.AXLE_Y, dims.REAR_AXLE_Z)),
    ("glow_rear", dims.FOLD_BONES["rear"], (0, dims.AXLE_Y, dims.REAR_AXLE_Z)),
    (dims.STRUT_BONES["rear"], "body", (0, dims.AXLE_Y, dims.REAR_AXLE_Z)),
    (dims.REAR_STEM_BONE, "body", (0, dims.REAR_STEM_TOP, dims.REAR_AXLE_Z)),
    ("stand", "body", dims.STAND_PIVOT),
    ("tail_lights", "body", (0, 0, 0)),
    ("seat_0", "body", (0, dims.SEAT_Y, dims.DRIVER_SEAT_Z)),
    ("seat_1", "body", (0, dims.SEAT_Y, dims.PASSENGER_SEAT_Z)),
)


def _placeholders():
    body = kit.box((-dims.PLACEHOLDER_BODY_HALF_WIDTH, dims.PLACEHOLDER_BODY_BOTTOM_Y, dims.PLACEHOLDER_BODY_FRONT_Z),
                   (dims.PLACEHOLDER_BODY_HALF_WIDTH, dims.PLACEHOLDER_BODY_TOP_Y, dims.PLACEHOLDER_BODY_REAR_Z),
                   atlas.faces("paint"))
    result = kit.AreaCubes().add("body", body)
    result.add("steer", kit.tube([(0, dims.AXLE_Y, dims.FRONT_AXLE_Z), dims.STEER_PIVOT],
                                dims.PLACEHOLDER_COLUMN_SIZE, atlas.faces("chrome")))
    for name, z in (("wheel_front", dims.FRONT_AXLE_Z), ("wheel_rear", dims.REAR_AXLE_Z)):
        result.add(name, kit.box((-dims.TYRE_HALF_WIDTH, dims.AXLE_Y-dims.TYRE_RADIUS, z-dims.TYRE_RADIUS),
                                 (dims.TYRE_HALF_WIDTH, dims.AXLE_Y+dims.TYRE_RADIUS, z+dims.TYRE_RADIUS),
                                 atlas.faces("rubber")))
    result.add("stand", kit.box(dims.PLACEHOLDER_STAND_LO, dims.PLACEHOLDER_STAND_HI, atlas.faces("chrome")))
    result.add("headlights", kit.box(dims.PLACEHOLDER_HEADLIGHT_LO, dims.PLACEHOLDER_HEADLIGHT_HI, atlas.faces("lens_head")))
    result.add("tail_lights", kit.box(dims.PLACEHOLDER_TAIL_LIGHT_LO, dims.PLACEHOLDER_TAIL_LIGHT_HI, atlas.faces("lens_tail")))
    return result


class BuildResult(NamedTuple):
    source_geometry: dict
    full_geometry: dict
    fixed: AtlasPass
    paint: AtlasPass
    lit: AtlasPass
    paint_source: AtlasPass
    cull: face_cull.CullResult
    removals: tuple


def _lit_bone(name):
    return name in ("headlights", "tail_lights") or name.startswith("glow_")


class RemovalCounts(NamedTuple):
    removed_faces: int
    removed_cubes: int


def build():
    parents = {name: parent for name, parent, _ in BONES}
    for strut in dims.STRUT_BONES.values():
        ancestor = parents[strut]
        while ancestor is not None:
            if ancestor.endswith("_fold"):
                raise ValueError(f"Strut bone {strut} must not descend from fold bone {ancestor}")
            ancestor = parents[ancestor]
    if set(AREA_ORDER) != set(dims.AREA_CUBE_ALLOCATION):
        raise ValueError("Scooter area order and allocation keys differ")
    merged = kit.AreaCubes()
    for name in AREA_ORDER:
        area = load_tool(f"scooter_{name}").build()
        if sum(map(len, area.values())) > dims.AREA_CUBE_ALLOCATION[name]:
            raise ValueError(f"Scooter area {name} exceeds its cube allocation")
        if name == "floor":
            # Body inner plates followed the floor solids before the areas were split.
            trailing = load_tool("scooter_body").trailing_cube_count()
            plates = merged["body"][-trailing:]
            del merged["body"][-trailing:]
            merged.merge(area)
            merged["body"].extend(plates)
        else:
            merged.merge(area)
    allowed = {name for name, _, _ in BONES}
    for name, cubes in merged.items():
        if name not in allowed:
            raise ValueError(f"Unknown scooter bone: {name}")
        if name in dims.FOLD_BONES.values() and cubes:
            raise ValueError(f"Fold bone must not carry cubes: {name}")
    for name, cubes in _placeholders().items():
        if not merged.get(name):
            merged.add(name, cubes)
    all_cubes = [cube for cubes in merged.values() for cube in cubes]
    if len(all_cubes) > dims.CUBE_BUDGET_CEILING:
        raise ValueError("Scooter cube count exceeds the owner-approved ceiling")
    regions = dict(atlas.REGISTRY._regions)
    is_paint = lambda face: regions[face.region].material == atlas.Material.PAINT
    fixed_layout = atlas_passes.pack_regions(
        (r for r in regions.values() if r.material != atlas.Material.PAINT), ATLAS_RULES)
    paint_layout = atlas_passes.pack_regions(
        (r for r in regions.values() if r.material == atlas.Material.PAINT), ATLAS_RULES)
    local_uvs = {id(face): region_atlas.UvRect.of(face)
                 for cube in all_cubes for face in cube["uv"].values()}
    for cube in all_cubes:
        for face in cube["uv"].values():
            layout = paint_layout if is_paint(face) else fixed_layout
            relocate_face(local_uvs[id(face)], regions[face.region], layout, face)
    bones = [{"name": name, **({"parent": parent} if parent else {}), "pivot": list(pivot),
              "cubes": merged.get(name, [])} for name, parent, pivot in BONES]
    for bone in bones:
        if bone["name"] == scooter_engine.BONE:
            bone["locators"] = {"exhaust": list(scooter_engine.OUTLET_END)}
        if bone["name"].startswith("glow_"):
            side = bone["name"].removeprefix("glow_")
            outer = min(cube["origin"][0] for cube in bone["cubes"])
            bone["locators"] = {"hover_" + side: [outer, *bone["pivot"][1:]]}
    description = {"identifier": "geometry.yasu_ride.scooter",
                   "texture_width": fixed_layout.size[0], "texture_height": fixed_layout.size[1],
                   "visible_bounds_width": dims.VISIBLE_BOUNDS_WIDTH,
                   "visible_bounds_height": dims.VISIBLE_BOUNDS_HEIGHT,
                   "visible_bounds_offset": dims.VISIBLE_BOUNDS_OFFSET}
    geometry = {"description": description, "bones": bones}
    cube_tilt.assert_axes(all_cubes, merged.assemblies, ASSEMBLIES)
    kit.mirror_to_game(bones)
    source = rounded({"format_version": "1.12.0", "minecraft:geometry": [geometry]})
    uncull = source["minecraft:geometry"][0]
    fixed_pixels = atlas.render_atlas(fixed_layout)
    paint_pixels = atlas.render_atlas(paint_layout)
    fixed_image = region_atlas.AtlasImage(*fixed_layout.size, fixed_pixels)
    paint_image = region_atlas.AtlasImage(*paint_layout.size, paint_pixels)
    fixed_textures = [((*fixed_layout.size, fixed_pixels), fixed_layout.size)]
    paint_textures = [
        ((*paint_layout.size, scooter_textures.recolor(paint_layout, paint_pixels, color)),
         paint_layout.size)
        for color in scooter_textures.PAINTS.values()
    ]
    cull = face_cull.cull_buried_faces(uncull, face_cull.CullPolicy(
        UNCULLED_BONES, face_cull.opaque_occluder(
            lambda bone, cube, side: paint_textures if is_paint(cube["uv"][side]) else fixed_textures)))
    geometry = cull.geometry
    lit_geometry = geometry_passes.select_faces(geometry, geometry_passes.PassSpec(
        "geometry.yasu_ride.scooter_lit",
        lambda name, cube, face: _lit_bone(name)))
    bound = {face.region for bone in lit_geometry["bones"]
             for cube in bone.get("cubes", []) for face in cube["uv"].values()}
    lit_layout = atlas_passes.pack_regions((r for r in regions.values() if r.name in bound), ATLAS_RULES, shared=False)
    for original_bone, lit_bone in zip(bones, lit_geometry["bones"], strict=True):
        for original_cube, lit_cube in zip(original_bone["cubes"], lit_bone["cubes"]):
            for name, face in lit_cube["uv"].items():
                original = original_cube["uv"][name]
                uv = local_uvs[id(original)]
                # Match the side-face U reversal already applied to the mirrored geometry.
                if name in ("north", "south", "east", "west"):
                    uv = region_atlas.UvRect(uv.u + uv.w, uv.v, -uv.w, uv.h)
                relocate_face(uv, regions[original.region], lit_layout, face)
    specs = [
        geometry_passes.PassSpec("geometry.yasu_ride.scooter", lambda bone, cube, name: not is_paint(cube["uv"][name])),
        geometry_passes.PassSpec("geometry.yasu_ride.scooter_paint", lambda bone, cube, name: is_paint(cube["uv"][name])),
    ]
    partitioned = geometry_passes.partition_geometry(geometry, specs)
    fixed_visible = atlas_passes.face_visibility(fixed_image, _lit_bone)
    paint_visible = atlas_passes.face_visibility(paint_image, _lit_bone)
    fixed_pass = atlas_passes.visible_pass(partitioned[0], fixed_visible)
    paint_pass = atlas_passes.visible_pass(partitioned[1], paint_visible)
    removals = []
    for spec, visible, (shipped, _) in zip(specs, (fixed_visible, paint_visible),
                                           (fixed_pass, paint_pass), strict=True):
        before = atlas_passes.count_faces_and_cubes(
            uncull, lambda bone, cube, side: spec.keeps_face(bone, cube, side) and visible(bone, cube, side))
        after = atlas_passes.count_faces_and_cubes(shipped, lambda bone, cube, side: True)
        removals.append(RemovalCounts(*(old - new for old, new in zip(before, after, strict=True))))
    # Source faces already live in source_geometry, so this pass only retains the atlas.
    paint_source = AtlasPass(None, paint_layout, paint_pixels)
    shared_paint_layout = atlas_passes.share_regions(
        paint_pass[0], paint_layout, paint_image, ATLAS_RULES, atlas.Material.PAINT)
    fixed = atlas_passes.finish_pass(fixed_pass[0], fixed_layout, ATLAS_RULES, fixed_pixels)
    paint = atlas_passes.finish_pass(paint_pass[0], shared_paint_layout, ATLAS_RULES)
    lit = atlas_passes.finish_pass(rounded(lit_geometry), lit_layout, ATLAS_RULES)
    full = {**source, "minecraft:geometry": [atlas_passes.rejoin(
        geometry, partitioned, (fixed_pass, paint_pass), is_paint)]}
    return BuildResult(source, full, fixed, paint, lit, paint_source, cull, tuple(removals))


def main(argv):
    rp = Path(argv[0])
    outputs = texture_io.Outputs("--check" in argv[1:])
    built = build()
    source_geometry = built.source_geometry["minecraft:geometry"][0]
    outputs.json(Path(__file__).resolve().parent.parent / ".cache/generated/scooter_source.geo.json",
                 source_geometry)
    for name, render_pass in (("scooter", built.fixed), ("scooter_paint", built.paint), ("scooter_lit", built.lit)):
        outputs.json(rp / f"models/entity/yasu_ride/{name}.geo.json", render_pass.geometry)
    outputs.json(rp / "animations/yasu_ride/scooter.anim.json", load_tool("scooter_anim").build())
    paint_textures = scooter_textures.write(
        outputs, rp, built.fixed.layout, built.fixed.pixels,
        built.paint.layout, built.paint.pixels, built.lit.layout, built.lit.pixels)
    for render_pass, textures, removed in zip(
            (built.fixed, built.paint), (("scooter_fixed",), paint_textures.color_of.values()),
            built.removals, strict=True):
        identifier = render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]
        face_cull.write_record(outputs, identifier,
                               (f"textures/entity/yasu_ride/{name}" for name in dict.fromkeys(textures)),
                               removed, UNCULLED_BONES)
    counts = [(b["name"], len(b["cubes"])) for b in source_geometry["bones"]]
    for name, count in counts:
        print(f"{name}: {count}")
    print(f"total cubes: {sum(count for _, count in counts)}")
    outputs.finish("Stale scooter outputs:", "scooter model and texture are up to date")


if __name__ == "__main__":
    main(sys.argv[1:])
