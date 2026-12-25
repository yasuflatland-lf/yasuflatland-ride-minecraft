"""Generate the sports boat render passes, helm monitor, and item icons."""

import json
import math
import sys
from collections.abc import Sequence
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

model = load_tool("sportsboat_model")
export = load_tool("sportsboat_export")
monitor = load_tool("monitor")
face_cull = load_tool("face_cull")
generator_cli = load_tool("generator_cli")
texture_io = load_tool("texture_io")


def geometry_identifier(render_pass):
    return render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]


# Item icon: a 16-pixel side view, bow to the right, tower leaning forward, on transparency.
ICON = [
    "................",
    "................",
    "......KKKKKK....",
    ".....KKKKKKKK...",
    ".......F.F......",
    "......F.F.......",
    ".....F.F........",
    "....F.F...GGG...",
    ".TTF.F...GGGGG..",
    "HHHHHHHHHHHHHHHH",
    "SSSSSSSSSSSSSSSS",
    "HHHHHHHHHHHHHHH.",
    ".HHHHHHHHHHHHH..",
    "..HHHHHHHHHHH...",
    "................",
    "................",
]
ICON_COLORS = {"K": (44, 44, 48), "F": (70, 70, 76), "G": (170, 205, 225), "T": (176, 116, 70),
               "H": (20, 20, 22), "S": (176, 178, 184)}


def icon(x, y):
    return ICON_COLORS.get(ICON[y][x], (0, 0, 0, 0))


# Sports Boat Equipment box: a ship's wheel with a round wooden rim, a brass hub, and eight spokes
# running past the rim as handles (ADR 0171 rule 2). The owner's shape reference was the Kubernetes
# logo, a trademark, so this keeps none of its heptagon badge, seven spokes or blue and white.
EQUIPMENT_BOX_ICON = [
    ".......HH.......",
    ".H.....HH.....H.",
    "..H..RRRRRR..H..",
    "...RRR.SS.RRR...",
    "..RRS..SS..SRR..",
    "..R..S.SS.S..R..",
    "..R...SBBS...R..",
    "HHRSSSBYBBSSSRHH",
    "HHRSSSBBBBSSSRHH",
    "..R...SBBS...R..",
    "..R..S.SS.S..R..",
    "..RRS..SS..SRR..",
    "...RRR.SS.RRR...",
    "..H..RRRRRR..H..",
    ".H.....HH.....H.",
    ".......HH.......",
]
EQUIPMENT_BOX_COLORS = {"R": (110, 66, 30), "S": (176, 120, 62), "H": (140, 88, 40), "B": (200, 156, 52),
                        "Y": (246, 214, 120)}

# Icebreaker Switch: a red bow seen from the side, stem pointing down into cracked ice, with shards
# flying (ADR 0171 rule 3). 6/7 draws the same map on the helm monitor.
ICEBREAKER_SWITCH_ICON = [
    "................",
    "KKKKKKKKKKKKKK..",
    "HHHHHHHHHHHHHH..",
    "HOHHHOHHHOHHH...",
    "SSSSSSSSSSSSS...",
    "RRRRRRRRRRRR....",
    "RRRRRRRRRRRR..G.",
    ".RRRRRRRRRR.....",
    "..RRRRRRRRR..G..",
    "G..RRRRRRR......",
    "....RRRRRR...G.G",
    ".G...RRRRR.G....",
    "LL....RRR....LLL",
    "ILL...RR...LLIII",
    "IICLL.R..LLICIII",
    "IIIICLLLLLCIIIII",
]
ICEBREAKER_SWITCH_COLORS = {"K": (44, 44, 48), "H": (30, 30, 34), "O": (170, 205, 225), "S": (176, 178, 184),
                            "R": (168, 40, 36), "I": (140, 196, 230), "L": (220, 242, 252),
                            "C": (60, 120, 170), "G": (200, 235, 252)}


def pixel_map(rows, colors):
    return lambda x, y: colors.get(rows[y][x], (0, 0, 0, 0))


def main(argv: Sequence[str]) -> None:
    args = generator_cli.parse_args(argv, __doc__)
    outputs = texture_io.Outputs(args.check)
    rp = args.resource_pack
    models = rp / "models/entity/yasu_ride"
    entity_textures = rp / "textures/entity/yasu_ride"
    item_textures = rp / "textures/items/yasu_ride"
    built = export.build(model.build_cubes())
    for render_pass in (built.fixed, built.paint, built.lit):
        identifier = geometry_identifier(render_pass)
        name = identifier.removeprefix("geometry.yasu_ride.")
        outputs.json(models / f"{name}.geo.json", render_pass.geometry)
    paints = export.write_textures(outputs, entity_textures, built)
    cull_textures = (("sportsboat_fixed",), sorted(set(paints.color_of.values())))
    for render_pass, names, result in zip((built.fixed, built.paint), cull_textures, built.culls, strict=True):
        identifier = geometry_identifier(render_pass)
        face_cull.write_record(outputs, identifier, (f"textures/entity/yasu_ride/{name}" for name in names),
                               result, export.UNCULLED_BONES)
    outputs.png(item_textures / "sportsboat_item.png", 16, 16, icon)
    generator_cli.write_item_preview(outputs, args, icon)
    outputs.png(item_textures / "sportsboat_equipment_box.png", 16, 16, pixel_map(EQUIPMENT_BOX_ICON, EQUIPMENT_BOX_COLORS))
    outputs.png(item_textures / "icebreaker_switch.png", 16, 16, pixel_map(ICEBREAKER_SWITCH_ICON, ICEBREAKER_SWITCH_COLORS))
    # Use the south face for upright monitor text, facing along the display normal.
    display = export.display_shape(model.DISPLAY)
    px, py, pz = display["pivot"]
    width, height, depth = display["size"]
    _, ny, nz = model.DISPLAY["normal"]
    overlay_depth = 0.02
    overlay_origin = (px - width / 2, py - height / 2, pz + depth / 2 + 0.10 - overlay_depth)

    boat_entity = json.loads((rp.parent / "yasu_ride_bp/entities/yasu_ride/sportsboat.se.json").read_text())
    seat = boat_entity["minecraft:entity"]["components"]["minecraft:rideable"]["seats"][0]["position"]
    eye_x, eye_y, eye_z = model.helm_eye(seat)
    # The monitor orientation check uses the rideable anchor plus eye height (ADR 0171).
    monitor_viewer = (-eye_x, eye_y + model.RIDER_FEET_DROP * model.PIXELS_PER_BLOCK, eye_z)
    geometry = built.fixed.geometry["minecraft:geometry"][0]
    bounds = geometry["description"]
    root_pivot = tuple(next(b["pivot"] for b in geometry["bones"] if b["name"] == "root"))
    sportsboat_monitor_layout = monitor.MonitorLayout(
        cell_size=(64, 36), label_width=33, face="south",
        plate_origin=overlay_origin, plate_pivot=(px, py, pz),
        plate_rotation=(math.degrees(math.atan2(ny, -nz)), 0, 0),
        plate_size=(width, height, overlay_depth), viewer_point=monitor_viewer,
        uv_flip=(False, False), background=(12, 22, 30, 255),
        foreground=(200, 236, 248, 0), icon_at=(4, 10), label_at=(27, 14),
        visible_bounds_width=bounds["visible_bounds_width"],
        visible_bounds_height=bounds["visible_bounds_height"],
        visible_bounds_offset=tuple(bounds["visible_bounds_offset"]),
        parent=("root", root_pivot),
    )
    # The near-black deck and rail would vanish on the dark screen, so they glow in
    # the foreground and a mid grey that still sets off the portholes.
    monitor_icon_colors = {**ICEBREAKER_SWITCH_COLORS, "K": sportsboat_monitor_layout.foreground, "H": (110, 122, 132)}
    monitor_icon = [[monitor_icon_colors[code][:3] + (0,) if code != "."
                     else sportsboat_monitor_layout.background for code in row]
                    for row in ICEBREAKER_SWITCH_ICON]
    outputs.stale.extend(monitor.write_monitor(
        "sportsboat", sportsboat_monitor_layout,
        {"icebreaker_switch": monitor_icon}, outputs.check, rp,
    ))
    player = json.loads((rp / "entity/yasu_ride/player.ce.json").read_text())
    scale = float(player["minecraft:client_entity"]["description"]["scripts"]["scale"])
    entity = boat_entity["minecraft:entity"]
    max_roll = entity["description"]["properties"]["yasu_ride:roll"]["range"][1]
    outputs.json(rp / "animations/yasu_ride/boat_rider.anim.json", model.rider_animations(
        entity["components"]["minecraft:rideable"]["seats"], root_pivot, scale, max_roll,
    ))
    outputs.finish("Stale sports boat outputs:", "sports boat model and textures are up to date")


if __name__ == "__main__":
    main(sys.argv[1:])
