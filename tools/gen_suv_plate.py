"""Generate the shipped plate SUV."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

model = load_tool("suv_plate_model")
export = load_tool("suv_plate_export")
face_cull = load_tool("face_cull")
texture_io = load_tool("texture_io")

GEOMETRY_PREFIX = "geometry.yasu_ride."
STEM = "suv"
GLOSS_ROUGHNESS = 16
TEXTURE_FOLDER = "textures/entity/yasu_ride"

RP = Path(sys.argv[1])
MODELS = RP / "models/entity/yasu_ride"
TEXTURES = RP / TEXTURE_FOLDER


def geometry_identifier(render_pass):
    return render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]


outputs = texture_io.Outputs("--check" in sys.argv[2:])
built = export.build(*model.build_car(), GEOMETRY_PREFIX + STEM, complete=True)
for render_pass in (built.fixed, built.paint, built.lit, built.glass):
    name = geometry_identifier(render_pass).removeprefix(GEOMETRY_PREFIX)
    outputs.json(MODELS / f"{name}.geo.json", render_pass.geometry)
export.write_textures(outputs, TEXTURES, STEM, built, GLOSS_ROUGHNESS)
cull_textures = ((STEM,), (f"{STEM}_paint", f"{STEM}_khaki"))
for render_pass, names, result in zip((built.fixed, built.paint), cull_textures, built.culls, strict=True):
    face_cull.write_record(outputs, geometry_identifier(render_pass),
                           (f"{TEXTURE_FOLDER}/{name}" for name in names), result, export.UNCULLED_BONES)
load_tool("suv_plate_anim").sync_animation(outputs, RP / "animations/yasu_ride/suv.anim.json")
load_tool("vehicle_item_icons").write(outputs, RP / "textures/items/yasu_ride")
# Upgraded worktrees can still package ignored atlases from the baked paint layout.
for dye in load_tool("dye_palette").DYES:
    for suffix in (".png", ".texture_set.json"):
        outputs.remove(TEXTURES / f"suv_{dye.name}{suffix}")
outputs.remove(TEXTURES / "suv_heightmap.png")
outputs.finish("Stale SUV plate outputs:", "SUV plate model is up to date")
