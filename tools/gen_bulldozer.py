"""Merge seven bulldozer areas, check their cube budgets, and export the culled model.
Generate paint and lit textures, item icons, and the cab monitor geometry, atlas,
and render controller (ADR 0139).

Shaped after the owner's three-view drawing and cab photos of a mid-size crawler dozer, with no
maker name, model name, or logo. The photos show the wide-track (LGP) machine, so the shapes are
traced from them and stretched to the dry-ground spec: 5.0 m long, 2.49 m wide, 3.085 m tall,
a 3.272 m by 1.261 m blade, 600 mm shoes on a 1.89 m gauge. A creeper (1.7 blocks) stands for
1.8 m, so 1 m is 0.944 blocks or 15.1 px.
Units are pixels (16 per block) with the front at -z. Build with +x on the right; mirror_x turns
it into Bedrock's frame just before writing.
Run: python3 -I tools/gen_bulldozer.py packs/yasu_ride_rp [--item-preview PATH] [--check]
--check writes nothing and exits 1 listing every stale output.
"""

import json
import math
import sys
from pathlib import Path

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

cube_tilt = load_tool("cube_tilt")
face_cull = load_tool("face_cull")
monitor = load_tool("monitor")
geo_doc = load_tool("geo_doc")
rounded = geo_doc.rounded
assert_axes, compound_cubes = cube_tilt.assert_axes, cube_tilt.compound_cubes
ASSEMBLIES = {
    "blade_arms": {"owner": "bulldozer", "cubes": 7},
    "yawed_pair": {"owner": "bulldozer", "cubes": 2},
    "propeller": {"owner": "bulldozer", "cubes": 4},
}

texture_io = load_tool("texture_io")
texture_variants = load_tool("texture_variants")
outputs = texture_io.Outputs("--check" in sys.argv[2:])
build_lit_textures = load_tool("lit_textures").build_lit_textures

RP = Path(sys.argv[1])
BULLDOZER_CLIENT = (Path(__file__).resolve().parent.parent
                    / "packs/yasu_ride_rp/entity/yasu_ride/bulldozer.ce.json")
MODELS = RP / "models/entity/yasu_ride"
ENTITY_TEXTURES = RP / "textures/entity/yasu_ride"
ITEM_TEXTURES = RP / "textures/items/yasu_ride"

area_budget = load_tool("area_budget")
kit = load_tool("bulldozer_kit")
PALETTE = kit.PALETTE
SLOTS = kit.SLOTS
LIT_SLOTS = tuple(SLOTS.index(name) for name in ("lens", "amber"))

AREA_ORDER = ("undercarriage", "frame", "hood", "push_frame", "blade", "cab", "interior")
areas = area_budget.load_areas("bulldozer_", AREA_ORDER)
merged = kit.AreaCubes()
counts = {}
for name, module in areas.items():
    cubes = module.build()
    counts[name] = sum(len(parts) for parts in cubes.values())
    merged.merge(cubes)
area_budget.check_allocation(counts, areas, "bulldozer")

undercarriage = areas["undercarriage"]
WHEEL_CENTERS = undercarriage.WHEEL_CENTERS
wheel_x = undercarriage.wheel_x
push_frame = areas["push_frame"]
ARM_REAR = push_frame.ARM_REAR
LIFT_X, LIFT_Y = push_frame.LIFT_X, push_frame.LIFT_Y
LIFT_PIN, LIFT_MOUTH = push_frame.LIFT_PIN, push_frame.LIFT_MOUTH
BLADE_FRONT = load_tool("bulldozer_layout").BLADE_FRONT
PROP_PIVOT = areas["frame"].PROP_PIVOT
THRUSTER = areas["frame"].THRUSTER
DOOR_HINGE = areas["cab"].DOOR_HINGE
on_face = areas["interior"].on_face
SCREEN_SPAN = areas["interior"].SCREEN_SPAN


def mirror_x(bones):
    """Mirror the build frame (+x right) into the game's frame (+x left)."""
    for bone in bones:
        bone["pivot"] = [-bone["pivot"][0], *bone["pivot"][1:]]
        for c in bone.get("cubes", []):
            c["origin"] = [-(c["origin"][0] + c["size"][0]), *c["origin"][1:]]
            if "pivot" in c:
                c["pivot"] = [-c["pivot"][0], *c["pivot"][1:]]
                rx, ry, rz = c["rotation"]
                # The game turns z the other way from the right-handed math the cubes are built
                # with, so z stays as written (ADR 0058).
                c["rotation"] = [rx, -ry, rz]
    return bones


bones = mirror_x([
    {"name": "root", "pivot": [0, 0, 0]},
    {"name": "body", "parent": "root", "pivot": [0, 0, 0], "cubes": merged["body"], "locators": {"thruster": THRUSTER}},
    {"name": "blade_rig", "parent": "body", "pivot": [0, ARM_REAR[1], ARM_REAR[0]], "cubes": merged["blade_rig"]},
    {"name": "blade", "parent": "blade_rig", "pivot": [0, 0, BLADE_FRONT], "cubes": merged["blade"]},
    {"name": "blade_wide", "parent": "blade_rig", "pivot": [0, 0, BLADE_FRONT], "cubes": merged["blade_wide"]},
    {"name": "lift_cylinder_r", "parent": "body", "pivot": [LIFT_X, LIFT_Y, LIFT_PIN], "cubes": merged["lift_cylinder_r"]},
    {"name": "lift_cylinder_l", "parent": "body", "pivot": [-LIFT_X, LIFT_Y, LIFT_PIN],
     "cubes": merged["lift_cylinder_l"]},
    {"name": "lift_rod_r", "parent": "lift_cylinder_r", "pivot": [LIFT_X, LIFT_Y, LIFT_MOUTH], "cubes": merged["lift_rod_r"]},
    {"name": "lift_rod_l", "parent": "lift_cylinder_l", "pivot": [-LIFT_X, LIFT_Y, LIFT_MOUTH],
     "cubes": merged["lift_rod_l"]},
    {"name": "headlights", "parent": "body", "pivot": [0, 0, 0], "cubes": merged["headlights"]},
    {"name": "beacon", "parent": "body", "pivot": [0, 0, 0], "cubes": merged["beacon"]},
    {"name": "seat_0", "parent": "body", "pivot": [0, 28.6, 22.0], "cubes": merged["seat_0"]},
    *[{"name": f"track_{side}_{k}", "parent": "body", "pivot": [0, 0, 0],
       "cubes": merged[f"track_{side}_{k}"]}
      for side in ("r", "l") for k in range(undercarriage.TRACK_PHASES)],
    *[{"name": f"{name}_{side}", "parent": "body",
       "pivot": [(wheel_x if side == "r" else -wheel_x), WHEEL_CENTERS[name][1], WHEEL_CENTERS[name][0]],
       "cubes": merged[f"{name}_{side}"]}
      for side in ("r", "l") for name in WHEEL_CENTERS],
    {"name": "propeller", "parent": "body", "pivot": PROP_PIVOT, "cubes": merged["propeller"]},
    {"name": "door_l", "parent": "body", "pivot": DOOR_HINGE, "cubes": merged["door_l"]},
    {"name": "glass", "parent": "body", "pivot": [0, 0, 0], "cubes": merged["glass"]},
    {"name": "door_glass", "parent": "door_l", "pivot": DOOR_HINGE, "cubes": merged["door_glass"]},
])
emitted = {bone["name"] for bone in bones}
for name in merged:
    if name not in emitted:
        raise ValueError(f"Unknown bulldozer bone: {name}")

geo = {
    "format_version": "1.12.0",
    "minecraft:geometry": [{
        "description": {
            "identifier": "geometry.yasu_ride.bulldozer",
            "texture_width": len(SLOTS), "texture_height": 1,
            "visible_bounds_width": 11, "visible_bounds_height": 5,
            "visible_bounds_offset": [0, 1.5, 0],
        },
        "bones": bones,
    }],
}
model_cubes = [cube for bone in geo["minecraft:geometry"][0]["bones"] for cube in bone.get("cubes", [])]
compound = compound_cubes(model_cubes)
assert_axes(model_cubes, {
    "blade_arms": [c for c in compound if c["rotation"][0] == 30],
    "yawed_pair": [c for c in compound if c["rotation"][0] == -15],
    "propeller": [c for c in compound if c["rotation"][1] == -18],
}, ASSEMBLIES)


# Variant 0, khaki on the SUV, is yellow here, so a new bulldozer is yellow (ADR 0076); khaki writes bulldozer.png, the others bulldozer_<paint>.png.
BODY_PAINTS: dict[str, tuple[int, int, int]] = {
    "khaki": PALETTE["yellow"][:3],
    "green": (62, 96, 56),
    "red": (128, 22, 26),
    "white": (222, 222, 216),
    "light_gray": (156, 156, 152),
    "gray": (92, 94, 98),
    "black": (34, 34, 36),
    "orange": (190, 92, 28),
    "yellow": PALETTE["yellow"][:3],
    "lime": (112, 160, 42),
    "cyan": (30, 118, 124),
    "light_blue": (92, 150, 204),
    "blue": (40, 58, 128),
    "purple": (94, 46, 128),
    "magenta": (160, 52, 140),
    "pink": (214, 132, 162),
}


def scale(color, factor):
    return tuple(max(0, min(255, math.floor(c * factor + 0.5))) for c in color)


def lighten(color, t):
    return tuple(math.floor(c + (255 - c) * t + 0.5) for c in color)


variants = []
for paint, base in BODY_PAINTS.items():
    colors = dict(PALETTE)
    if base != PALETTE["yellow"][:3]:
        colors.update(
            yellow=(*base, 255),
            yellow_dark=(*scale(base, 0.86), 255),
            louver=(*scale(base, 0.71), 255),
            yellow_light=(*lighten(base, 0.25), 255),
        )
    name = "bulldozer" if paint == "khaki" else f"bulldozer_{paint}"
    variants.append(texture_variants.Variant(name,
        texture_io.rgba_bytes(len(SLOTS), 1, lambda x, y: colors[SLOTS[x]]), None))

texture_variants.write_variants(
    outputs, ENTITY_TEXTURES, "bulldozer", len(SLOTS), 1, variants)

lit_pixels = build_lit_textures(outputs, ENTITY_TEXTURES, "bulldozer", len(SLOTS), 1,
                               lambda x, y: PALETTE[SLOTS[x]], is_lit=lambda x, y: x in LIT_SLOTS)

client_textures = json.loads(BULLDOZER_CLIENT.read_text(encoding="utf-8"))[
    "minecraft:client_entity"]["description"]["textures"]
# The monitor controller draws its own geometry.
policy_textures = sorted({path for key, path in client_textures.items() if key != "monitor"})
pixels_by_path = {f"textures/entity/yasu_ride/{variant.name}": variant.color for variant in variants}
uv_space = (len(SLOTS), 1)
pixels_by_path["textures/entity/yasu_ride/bulldozer_lit"] = lit_pixels
texture_samples = [((*uv_space, pixels_by_path[path]), uv_space) for path in policy_textures]
policy = face_cull.CullPolicy(
    excluded_bones=("glass", "door_glass"),
    occluder_opaque=face_cull.opaque_occluder(lambda _bone, _cube, _side: texture_samples),
)
geo = rounded(geo)
result = face_cull.cull_buried_faces(geo["minecraft:geometry"][0], policy)
geo["minecraft:geometry"][0] = result.geometry
outputs.json(MODELS / "bulldozer.geo.json", geo)
face_cull.write_record(outputs, result.geometry["description"]["identifier"],
                       policy_textures, result, policy.excluded_bones)

ICON = [
    "................",
    "................",
    ".......YYYYYY...",
    ".......YGGGGY...",
    ".......YGGGGY...",
    ".......YGGGGY...",
    ".......YYYYYY...",
    "....YYYYYYYYY...",
    ".D..YYYYYYYYYY..",
    ".D..YYYYYYYYYY..",
    ".DYYYYDDDDDDDD..",
    ".D..KKKKKKKKKK..",
    ".D.KTTTTTTTTTTK.",
    "...KTTTTTTTTTTK.",
    "....KKKKKKKKKK..",
    "................",
]
ICON_COLORS = {
    "Y": PALETTE["yellow"],
    "D": PALETTE["yellow_dark"],
    "K": PALETTE["black"],
    "T": PALETTE["shoe"],
    "G": PALETTE["glass"][:3] + (255,),
    ".": (0, 0, 0, 0),
}


def icon(x, y):
    return ICON_COLORS[ICON[y][x]]


outputs.png(ITEM_TEXTURES / "bulldozer_item.png", 16, 16, icon)
if "--item-preview" in sys.argv[2:]:
    preview = Path(sys.argv[sys.argv.index("--item-preview") + 1])
    outputs.png(preview, 64, 64, lambda x, y: icon(x // 4, y // 4))

# Blade Up/Down switch icon: the yellow blade between an up and a down arrow (ADR 0138).
BLADE_SWITCH_ICON = [
    "................",
    ".......KK.......",
    "......KKKK......",
    ".....KKKKKK.....",
    ".......KK.......",
    "..DYYYYYYYYYYD..",
    "..DYYYYYYYYYYD..",
    "..DYYYYYYYYYYD..",
    "..DDDDDDDDDDDD..",
    "................",
    ".......KK.......",
    ".....KKKKKK.....",
    "......KKKK......",
    ".......KK.......",
    "................",
    "................",
]
outputs.png(
    ITEM_TEXTURES / "blade_switch.png",
    16,
    16,
    lambda x, y: ICON_COLORS[BLADE_SWITCH_ICON[y][x]],
)

# Wide Blade switch icon: outward arrows flank the yellow blade (ADR 0180).
WIDE_BLADE_SWITCH_ICON = [
    "................",
    "................",
    "................",
    "................",
    "................",
    "....DYYYYYYD....",
    "..K.DYYYYYYD.K..",
    ".KK.DYYYYYYD.KK.",
    "KKKKDYYYYYYDKKKK",
    ".KK.DDDDDDDD.KK.",
    "..K..........K..",
    "................",
    "................",
    "................",
    "................",
    "................",
]
outputs.png(
    ITEM_TEXTURES / "wide_blade_switch.png",
    16,
    16,
    lambda x, y: ICON_COLORS[WIDE_BLADE_SWITCH_ICON[y][x]],
)

# Road Paver switch icon: a lever over a strip of road blocks with a yellow lane line (ADR 0181).
ROAD_PAVER_SWITCH_ICON = [
    "................",
    "..........KK....",
    ".........KKK....",
    "........KKK.....",
    ".......KKK......",
    "......TKK.......",
    ".....TTTT.......",
    "................",
    "................",
    "KKKKKKKKKKKKKKKK",
    "KKKKKKKKKKKKKKKK",
    "KK..KK..KK..KK..",
    "KKYYKKYYKKYYKKYY",
    "KKKKKKKKKKKKKKKK",
    "KKKKKKKKKKKKKKKK",
    "................",
]
outputs.png(
    ITEM_TEXTURES / "road_paver_switch.png",
    16,
    16,
    lambda x, y: ICON_COLORS[ROAD_PAVER_SWITCH_ICON[y][x]],
)

print("cubes:", sum(len(b.get("cubes", [])) for b in result.geometry["bones"]))

MONITOR_PLATE = mirror_x([{"pivot": [0, 0, 0], "cubes": [
    on_face(*SCREEN_SPAN, 0.02, "screen", 0.66),
]}])[0]["cubes"][0]
BULLDOZER_BOUNDS = geo["minecraft:geometry"][0]["description"]
MONITOR_LAYOUT = monitor.MonitorLayout(
    cell_size=(48, 32), label_width=25, face="down",
    plate_origin=tuple(MONITOR_PLATE["origin"]),
    plate_pivot=tuple(MONITOR_PLATE["pivot"]),
    plate_rotation=tuple(MONITOR_PLATE["rotation"]),
    plate_size=tuple(MONITOR_PLATE["size"]),
    viewer_point=tuple(next(b["pivot"] for b in bones if b["name"] == "seat_0")),
    # Seen from seat 0, both axes must reverse to keep the label readable (ADR 0139).
    uv_flip=(True, True), background=PALETTE["screen"],
    # Alpha 0 texels glow under lamp_lit, which is entity_emissive (ADR 0020).
    foreground=(200, 236, 248, 0),
    icon_at=(2, 8), label_at=(21, 12),
    visible_bounds_width=BULLDOZER_BOUNDS["visible_bounds_width"],
    visible_bounds_height=BULLDOZER_BOUNDS["visible_bounds_height"],
    visible_bounds_offset=tuple(BULLDOZER_BOUNDS["visible_bounds_offset"]),
)


def monitor_icon_color(code):
    if code == ".":
        return MONITOR_LAYOUT.background
    if code == "K":  # black arrows would vanish on the dark screen
        return MONITOR_LAYOUT.foreground
    return ICON_COLORS[code][:3] + (0,)


MONITOR_ICONS = {
    "blade_switch": [[monitor_icon_color(code) for code in row] for row in BLADE_SWITCH_ICON],
    "wide_blade_switch": [[monitor_icon_color(code) for code in row] for row in WIDE_BLADE_SWITCH_ICON],
    "road_paver_switch": [[monitor_icon_color(code) for code in row] for row in ROAD_PAVER_SWITCH_ICON],
}
outputs.stale.extend(monitor.write_monitor("bulldozer", MONITOR_LAYOUT, MONITOR_ICONS, outputs.check, RP))
outputs.finish("Stale bulldozer outputs:")
