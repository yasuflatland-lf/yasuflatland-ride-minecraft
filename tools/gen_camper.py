"""Generate the camper geometry, single khaki texture, and item icon.

Based on the owner's photos of a cab-over motorhome, with no manufacturer name.
Model units are pixels (16 per block), with the front at -z (ADR 0009). Build
coordinates use +x for right; mirror left and right just before writing into
Bedrock's frame. The stripe's W is an explicit exception recorded in ADR 0067.
Run: python3 -I tools/gen_camper.py packs/yasu_ride_rp [--item-preview PATH] [--check]
"""

import sys
import math
from collections.abc import Sequence
from pathlib import Path
from typing import NamedTuple

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

region_atlas = load_tool("region_atlas")
area_budget = load_tool("area_budget")

cube_tilt = load_tool("cube_tilt")
camper_plates = load_tool("camper_plates")
camper_frames = load_tool("camper_frames")
STEERING = load_tool("camper_steering")

generator_cli = load_tool("generator_cli")
texture_io = load_tool("texture_io")
texture_variants = load_tool("texture_variants")
face_cull = load_tool("face_cull")
atlas_passes = load_tool("atlas_passes")
geometry_passes = load_tool("geometry_passes")
lit_textures = load_tool("lit_textures")

kit = load_tool("camper_kit")
AreaCubes = kit.AreaCubes
ATLAS = kit.ATLAS
REGISTRY = kit.REGISTRY
DASH_CORE_TOP = load_tool("camper_dash").CORE_TOP_Y
DASH_SILL_Y = load_tool("camper_dash").DASH_GEOMETRY.shelf_y
DASH_COORD_DECIMALS = 8
PALETTE = kit.PALETTE
LAMP_GROUPS = kit.LAMP_GROUPS
LIT_SLOTS = kit.LIT_SLOTS
RIB_PERIOD_TEXELS = kit.RIB_PERIOD_TEXELS
HARDWARE_DARK_FACTOR = kit.HARDWARE_DARK_FACTOR
MIRROR_CHROME_REGION = kit.MIRROR_CHROME_REGION
REAR = kit.REAR
FLOOR = kit.FLOOR
WHEEL_R = kit.WHEEL_R
GLOW_BOTTOM = kit.GLOW_BOTTOM
RIB_TEXELS_PER_PX = kit.RIB_TEXELS_PER_PX
SLOTS = kit.SLOTS
right_windows, left_windows = kit.right_windows, kit.left_windows
FRONT = kit.FRONT
box = kit.box
moved = kit.moved
carve = kit.carve
take_slots = kit.take_slots

# Keep the original body cube order; bone draw order is declared separately below.
AREA_ORDER = tuple(name for area in kit.AREA_ORDER
                   for name in ((area, "steering") if area == "cab" else (area,)))
areas = {name: load_tool(f"camper_{name}") for name in AREA_ORDER}
BUDGETED_AREAS = ("fridge", "front", "cab_seats", "shower", "cab")
budgeted = {name: areas[name] for name in BUDGETED_AREAS}
ASSEMBLIES = {
    **{name: {"owner": "camper", "cubes": count}
       for name, count in area_budget.collect_assemblies(budgeted, "camper").items()},
    **STEERING.ASSEMBLIES,
}


# Resolving LAYOUT packs the atlas, which reads .cache/atlas-pack/ and writes on a miss.
# Defer it because importing this module must not touch files.
def __getattr__(name):
    if name == "LAYOUT":
        return kit.LAYOUT
    raise AttributeError(name)


def dash_top(cube: dict) -> float:
    angle = math.radians(cube.get("rotation", [0, 0, 0])[0])
    py, pz = cube.get("pivot", [0, 0, 0])[1:]
    # Normalize trig noise before the sill checks choose whether to clip a cube.
    return round(max(py + (y - py) * math.cos(angle) + (z - pz) * math.sin(angle)
               for y in (cube["origin"][1], cube["origin"][1] + cube["size"][1])
               for z in (cube["origin"][2], cube["origin"][2] + cube["size"][2])), DASH_COORD_DECIMALS)


def rounded(value, cab_body_ids):
    """Drop floating-point noise and normalize negative zero before writing."""
    if isinstance(value, float):
        return round(value, 3) + 0.0
    if isinstance(value, list):
        return [rounded(v, cab_body_ids) for v in value]
    if isinstance(value, dict):
        result = {k: rounded(v, cab_body_ids) for k, v in value.items()}
        if ("origin" in value and "size" in value and "rotation" not in value
                and abs(value["origin"][1] + value["size"][1] - DASH_CORE_TOP) < 1e-8):
            # Keep the approved core/shelf separation through the usual 3-decimal serialization.
            result["size"][1] = round(DASH_CORE_TOP - result["origin"][1], DASH_COORD_DECIMALS)
        if (id(value) in cab_body_ids and not any(value.get("rotation", [0, 0, 0])[1:])
                and dash_top(value) <= DASH_SILL_Y + 1e-8):
            overhang = dash_top(result) - DASH_SILL_Y
            if overhang > 0:
                # Rounding a clipped cap must not put its corner back above the sill.
                cosine = math.cos(math.radians(result.get("rotation", [0, 0, 0])[0]))
                scale = 10 ** DASH_COORD_DECIMALS
                result["size"][1] = math.floor((result["size"][1] - overhang / cosine) * scale) / scale
        return result
    return value


class CamperBuild(NamedTuple):
    bones: list[dict]
    geometry: dict
    atlas_pixels: bytes
    owners: dict[int, str]
    cube_count: int


def build() -> CamperBuild:
    layout = kit.LAYOUT
    merged = AreaCubes()
    owners = {}
    counts = {}
    holes = [("wheel well", hole) for hole in kit.wheel_well_holes()]
    holes.append(("drawer cavity", areas["kitchen_fronts"].CAVITY))

    for name, module in areas.items():
        if name == "kitchen":
            built = module.build_kitchen_top(REGISTRY)[0]
        elif name == "surfaces":
            built = module.build_surfaces(REGISTRY)
        else:
            built = module.build()
        if name in budgeted:
            counts[name] = sum(len(cubes) for cubes in built.values())
        for bone, cubes in built.items():
            for cube in cubes:
                if isinstance(cube, camper_plates.PlateCube):
                    for opening, hole in holes:
                        if cube.overlaps(hole):
                            raise ValueError(f"{name} plate on {bone} ({cube.group}) overlaps {opening}")
                owners[id(cube)] = module.area_of(cube) if name in ("kitchen", "surfaces") else name
        if name == "curtains":
            # Side curtains originally followed their individual panes inside the wall loop.
            for i, anchor in enumerate(module.anchors()):
                index = merged["body"].index(anchor) + 1
                merged["body"][index:index] = built["body"][81 * i:81 * (i + 1)]
            continue
        if name == "arches":
            # The arches rise above the floor. Thin panels enclose them inside without
            # closing the exterior arches; the floor and furniture must leave room for the panels.
            for hole in module.holes():
                for bone in ("body", "seat_2", "seat_3"):
                    cut = []
                    for cube in merged[bone]:
                        # Surfaces are mapped after wheel-well cuts in their builder.
                        if owners[id(cube)] in ("floor", "walls", "tile", "table"):
                            cut.append(cube)
                            continue
                        for piece in carve(cube, hole):
                            owners[id(piece)] = owners[id(cube)]
                            cut.append(piece)
                    merged[bone] = cut
        merged.merge(built)
    area_budget.check_allocation(counts, budgeted, "camper")

    # Carve after the arches as their inner trim also crosses the drawer cavity.
    cut = []
    for cube in merged["body"]:
        for piece in carve(cube, areas["kitchen_fronts"].CAVITY):
            owners[id(piece)] = owners[id(cube)]
            cut.append(piece)
    merged["body"] = cut
    body = merged["body"]
    door = merged["door_entry"]
    # Extract the headlight group's lamps (lenses, roof clearance, rear roof, and tail lamps)
    # after shaping the nose so the lenses follow the lamp pod taper.
    headlights, body = take_slots(body, LAMP_GROUPS["headlights"])

    # Glass gets its own bones, listed last, so only glass is alpha-blended and it draws after the
    # opaque interior. Blending the whole model let a near pane drawn early hide the cabin behind it
    # and show the terrain on the far side (ADR 0091).
    glass, body = take_slots(body, ("glass",))
    door_glass, door = take_slots(door, ("glass",))

    merged.update(body=body, door_entry=door, headlights=headlights, glass=glass, door_glass=door_glass)
    door_area, cab, shower, fridge = (areas[n] for n in ("door", "cab", "shower", "fridge"))
    DOOR_HINGE = door_area.DOOR_HINGE
    STEERING_PIVOT = [-STEERING.STEERING_PIVOT[0], *STEERING.STEERING_PIVOT[1:]]
    SHOWER_HINGE, SHOWER_HEAD = shower.SHOWER_HINGE, shower.SHOWER_HEAD
    CABINET_SINK_HINGE, CABINET_STOVE_HINGE = areas["kitchen_fronts"].CABINET_SINK_HINGE, areas["kitchen_fronts"].CABINET_STOVE_HINGE
    FRIDGE_HINGE = fridge.FRIDGE_HINGE
    wheels, glows, hover = [], [], {}
    for name, sx, center_x, z in kit.wheel_positions():
        # Emit below the solid disc: emissive alpha controls brightness, not transparency.
        hover[f"hover_{name}"] = [center_x, GLOW_BOTTOM, z]
        wheels.append({"name": f"wheel_{name}", "parent": "body", "pivot": [center_x, WHEEL_R, z],
                       "cubes": merged[f"wheel_{name}"]})
        glows.append({"name": f"glow_{name}", "parent": "body", "pivot": [center_x, 0, z],
                      "cubes": merged[f"glow_{name}"]})
    camper_bones = [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "body", "parent": "root", "pivot": [0, 0, 0], "cubes": body,
         "locators": {**hover, "exhaust": [-12, 4, REAR - 4], "shower_head": SHOWER_HEAD}},
        {"name": "body_cutout", "parent": "body", "pivot": [0, 0, 0], "cubes": merged.get("body_cutout", [])},
        {"name": "bunk", "parent": "body", "pivot": [0, 0, 0], "cubes": merged["bunk"]},
        {"name": "headlights", "parent": "body", "pivot": [0, 0, 0], "cubes": headlights},
        {"name": "ceiling_lights", "parent": "body", "pivot": [0, 0, 0], "cubes": merged["ceiling_lights"]},
        *wheels,
        *glows,
        *[{"name": f"seat_{i}", "parent": "body", "pivot": [0, FLOOR, 0], "cubes": cubes}
          for i, cubes in enumerate((merged[f"seat_{i}"] for i in range(4)))],
        {"name": "door_entry", "parent": "body", "pivot": DOOR_HINGE, "cubes": door},
        {"name": "steering", "parent": "body", "pivot": STEERING_PIVOT,
         "rotation": [STEERING.WHEEL_LEAN, 0, 0], "cubes": merged["steering"]},
        {"name": "shower_door", "parent": "body", "pivot": SHOWER_HINGE, "cubes": merged["shower_door"]},
        {"name": "cabinet_sink_door", "parent": "body", "pivot": CABINET_SINK_HINGE, "cubes": merged["cabinet_sink_door"]},
        {"name": "cabinet_stove_door", "parent": "body", "pivot": CABINET_STOVE_HINGE, "cubes": merged["cabinet_stove_door"]},
        {"name": "fridge_top_door", "parent": "body", "pivot": FRIDGE_HINGE, "cubes": merged["fridge_top_door"]},
        {"name": "fridge_bottom_door", "parent": "body", "pivot": FRIDGE_HINGE, "cubes": merged["fridge_bottom_door"]},
        {"name": "mirror", "parent": "body", "pivot": [0, 0, 0], "cubes": merged["mirror"]},
        *[{"name": name, "parent": "body", "pivot": pivot, "cubes": merged[name]}
          for name, pivot in areas["kitchen_fronts"].DRAWER_PIVOTS.items()],
        {"name": "glass", "parent": "body", "pivot": [0, 0, 0], "cubes": glass},
        {"name": "door_glass", "parent": "door_entry", "pivot": DOOR_HINGE, "cubes": door_glass},
    ]
    cab_body_ids = {id(c) for c in body if owners.get(id(c)) == "cab"}
    camper_frames.to_game_frame(camper_bones)
    geo = {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": "geometry.yasu_ride.camper",
                "texture_width": layout.size[0], "texture_height": layout.size[1],
                "visible_bounds_width": 10, "visible_bounds_height": 5,
                "visible_bounds_offset": [0, 1.5, 0],
            },
            "bones": camper_bones,
        }],
    }
    model_cubes = [cube for bone in geo["minecraft:geometry"][0]["bones"] for cube in bone.get("cubes", [])]
    steering_cubes = merged["steering"]
    steering_members = {
        "steering_wheel": steering_cubes[:STEERING.WHEEL_CUBES] + [cube for cube in body if owners.get(id(cube)) == "steering"][:2],
        "steering_spokes": steering_cubes[STEERING.WHEEL_CUBES:],
        "steering_lever": [cube for cube in body if owners.get(id(cube)) == "steering"][2:],
    }
    cube_tilt.assert_axes(model_cubes, {**merged.assemblies, **steering_members}, ASSEMBLIES)
    drawer_items = load_tool("camper_drawer_items").geometry(
        [bone for bone in camper_bones if bone["name"] in areas["kitchen_fronts"].DRAWER_PIVOTS])
    geo["minecraft:geometry"].append(drawer_items)
    geo = rounded(geo, cab_body_ids)

    atlas_pixels = region_atlas.render_atlas(layout)
    bound_faces = {id(face) for _, face in layout._faces}
    for cube in model_cubes:
        for face in cube["uv"].values():
            if id(face) in bound_faces:
                continue
            u, v = face["uv"]
            du, dv = face["uv_size"]
            for region in layout.regions:
                x, y = layout.origin(region.name)
                if (x <= min(u, u + du) and max(u, u + du) <= x + region.width
                        and y <= min(v, v + dv) and max(v, v + dv) <= y + region.height):
                    layout.bind_face(region.name, face)
                    break
            else:
                raise ValueError(f"Camper face outside registered regions: {face}")
    atlas_errors = region_atlas.audit(layout, atlas_pixels)
    if atlas_errors:
        raise ValueError("Camper atlas audit failed: " + "; ".join(atlas_errors))
    return CamperBuild(camper_bones, geo, atlas_pixels, owners, len(model_cubes))


def write_lit_pass(outputs, models, entity_textures, geometry):
    lit = geometry_passes.select_faces(geometry, geometry_passes.PassSpec(
        "geometry.yasu_ride.camper_lit",
        lambda name, cube, side: name in LAMP_GROUPS or name.startswith("glow_")))
    base = kit.BASE_REF.region
    bx, by = kit.LAYOUT.origin("base")
    cell = ATLAS.grid.cell
    regions = {}
    faces = []
    for bone in lit["bones"]:
        for cube in bone.get("cubes", []):
            for face in cube["uv"].values():
                uv = region_atlas.UvRect.of(face)
                rect = uv.texels()
                slot = ATLAS.swatch_at(rect.x0 - bx, rect.y0 - by)
                if slot is None or slot != ATLAS.swatch_at(rect.x1 - 1 - bx, rect.y1 - 1 - by):
                    raise ValueError(f"Camper lit face outside a single base swatch: {face}")
                x, y = ATLAS.grid.origin(slot)
                if slot not in regions:
                    regions[slot] = region_atlas.Region(
                        f"lit_{ATLAS.swatches[slot]}", cell, cell, base.material,
                        lambda u, v, x=x, y=y: base.pixel(x + u, y + v))
                local = region_atlas.UvRect(uv.u - bx - x, uv.v - by - y, uv.w, uv.h)
                faces.append((local, regions[slot], face))

    rules = atlas_passes.AtlasRules(2, 1024, None, region_atlas.render_atlas, region_atlas.audit)
    layout = atlas_passes.pack_regions(regions.values(), rules, shared=False)
    for local, region, face in faces:
        atlas_passes.relocate_face(local, region, layout, face)
    result = atlas_passes.finish_pass(lit, layout, rules)
    outputs.json(models / "camper_lit.geo.json", result.geometry)

    emissive = set()
    for slot, region in regions.items():
        x, y = ATLAS.grid.origin(slot)
        u, v = layout.origin(region.name)
        for dy in range(cell):
            for dx in range(cell):
                if ATLAS.swatch_at(x + dx, y + dy) in LIT_SLOTS:
                    emissive.add((u + dx, v + dy))

    def pixel(x, y):
        offset = (y * layout.size[0] + x) * 4
        return result.pixels[offset:offset + 4]

    lit_textures.build_lit_textures(outputs, entity_textures, "camper", *layout.size,
                                    pixel, lambda x, y: (x, y) in emissive)


def cull_geometry(outputs, geometry, textures, excluded_bones):
    description = geometry["description"]
    uv_space = (description["texture_width"], description["texture_height"])
    samples = tuple((texture, uv_space) for texture in textures.values())
    policy = face_cull.CullPolicy(
        excluded_bones, face_cull.opaque_occluder(lambda _bone, _cube, _side: samples))
    result = face_cull.cull_buried_faces(geometry, policy)
    face_cull.write_record(outputs, description["identifier"], textures, result, excluded_bones)
    return result


ICON = [
    "................",
    "................",
    ".OOOOOOOOOOOOO..",
    ".OWWWWWWWWWWWWO.",
    ".OKKKKKKKKKGGGO.",
    ".OKGGKKGGKKGGGO.",
    ".OKGGKKGGKKWWWO.",
    ".OWWWWWWWWWWWWO.",
    ".OSSSSSSSSSSSSO.",
    ".OWWWWWWWWWWWWO.",
    ".OTTTTTTTTTTTTO.",
    ".OOBBBOOOOOBBBO.",
    "...BBB.....BBB..",
    "................",
    "................",
    "................",
]
ICON_COLORS = {"W": PALETTE["white"], "K": PALETTE["khaki"], "G": (70, 86, 96, 255),
               "S": PALETTE["stripe"], "T": PALETTE["tan"], "B": (28, 28, 30, 255),
               "O": (60, 60, 60, 255), ".": (0, 0, 0, 0)}


def icon(x, y):
    return ICON_COLORS[ICON[y][x]]


# The camping gear box a player gets with their first camper (ADR 0093), in the 1970s palette of #347.
BOX_ICON = [
    "................",
    "................",
    "................",
    "..LLLLLLLLLLLL..",
    ".LLLLLLLLLLLLLL.",
    ".OOOOOOOOOOOOOO.",
    ".CCCCCCCCCCCCCC.",
    ".CCCCCCCCCCCCCC.",
    ".GGGGGGGGGGGGGG.",
    ".RRRRRRRRRRRRRR.",
    ".AAAAAAAAAAAAAA.",
    ".CCCCCCCCCCCCCC.",
    ".CCCCCCCCCCCCCC.",
    ".OOOOOOOOOOOOOO.",
    "................",
    "................",
]
BOX_ICON_COLORS = {"L": (222, 184, 135, 255), "C": (196, 150, 98, 255), "O": (110, 74, 40, 255),
                   "G": (218, 165, 32, 255), "R": (204, 85, 0, 255), "A": (86, 130, 3, 255),
                   ".": (0, 0, 0, 0)}


def main(argv: Sequence[str]) -> None:
    args = generator_cli.parse_args(argv, __doc__)
    outputs = texture_io.Outputs(args.check)
    rp = args.resource_pack
    models = rp / "models/entity/yasu_ride"
    entity_textures = rp / "textures/entity/yasu_ride"
    item_textures = rp / "textures/items/yasu_ride"

    built = build()
    geo = built.geometry
    layout = kit.LAYOUT
    interior_mer = load_tool("camper_mer").build_interior_mer(layout)
    texture_variants.write_variants(outputs, entity_textures, "camper", *layout.size, [
        texture_variants.Variant("camper", built.atlas_pixels, interior_mer),
    ], retired=("camper_interior_mer", "camper_mirror", "camper_mirror_mer"))

    glass_bones = ("glass", "door_glass")
    camper_texture = (*layout.size, built.atlas_pixels)
    camper = cull_geometry(outputs, geo["minecraft:geometry"][0], {
        "textures/entity/yasu_ride/camper": camper_texture,
    }, glass_bones)
    write_lit_pass(outputs, models, entity_textures, camper.geometry)

    # The drawer builders already populated their disjoint cells in the gear atlas.
    gear_atlas = load_tool("gear_atlas")
    gear_size = gear_atlas.ATLAS_SIZE
    drawers = cull_geometry(outputs, geo["minecraft:geometry"][1], {
        "textures/blocks/yasu_ride/camping_gear": (gear_size, gear_size, gear_atlas.atlas_pixels()),
    }, (*glass_bones, "drawer_*_item_sugar_pot"))
    geo["minecraft:geometry"] = [camper.geometry, drawers.geometry]
    outputs.json(models / "camper.geo.json", geo)

    area_ranges = {name: {} for name in dict.fromkeys(built.owners.values())}
    for bone in built.bones:
        name = bone["name"]
        for source_index, cube in enumerate(bone.get("cubes", [])):
            index = camper.index_map[name, source_index]
            if index is None:
                continue
            ranges = area_ranges[built.owners[id(cube)]].setdefault(name, [])
            if ranges and ranges[-1][1] == index - 1:
                ranges[-1][1] = index
            else:
                ranges.append([index, index])
    for bones in area_ranges.values():
        for bone, ranges in bones.items():
            if len(ranges) == 1:
                bones[bone] = ranges[0]
    outputs.fixture_json(Path(__file__).resolve().parent.parent / "tests/packs/fixtures/camper-areas.json", area_ranges)

    outputs.png(item_textures / "camper_item.png", 16, 16, icon)
    generator_cli.write_item_preview(outputs, args, icon)
    outputs.png(item_textures / "camping_gear_box.png", 16, 16, lambda x, y: BOX_ICON_COLORS[BOX_ICON[y][x]])
    print("cubes:", built.cube_count - camper.removed_cubes)
    print("drawer item cubes:", sum(len(b.get("cubes", [])) for b in drawers.geometry["bones"]))

    outputs.finish("Stale camper outputs:", "camper model and textures are up to date")


if __name__ == "__main__":
    main(sys.argv[1:])
