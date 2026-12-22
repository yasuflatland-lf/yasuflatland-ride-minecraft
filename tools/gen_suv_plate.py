"""Generate the shipped plate SUV."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

model = load_tool("suv_plate_model")
export = load_tool("suv_plate_export")
face_cull = load_tool("face_cull")
tinted_paint = load_tool("tinted_paint")
texture_io = load_tool("texture_io")

GEOMETRY_PREFIX = "geometry.yasu_ride."
STEM = "suv"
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
export.write_textures(outputs, TEXTURES, STEM, built, retired=tinted_paint.retired_dye_stems(STEM))
cull_textures = ((STEM,), (f"{STEM}_paint", f"{STEM}_khaki"))
for render_pass, names, result in zip((built.fixed, built.paint), cull_textures, built.culls, strict=True):
    face_cull.write_record(outputs, geometry_identifier(render_pass),
                           (f"{TEXTURE_FOLDER}/{name}" for name in names), result, export.UNCULLED_BONES)
load_tool("suv_plate_anim").sync_animation(outputs, RP / "animations/yasu_ride/suv.anim.json")
item_icons = load_tool("vehicle_item_icons")
item_icons.write(outputs, RP / "textures/items/yasu_ride")
if "--item-preview" in sys.argv[2:]:
    preview = Path(sys.argv[sys.argv.index("--item-preview") + 1])
    outputs.png(preview, 64, 64, lambda x, y: item_icons.icon(x // 4, y // 4))
outputs.remove(TEXTURES / "suv_heightmap.png")
outputs.finish("Stale SUV plate outputs:", "SUV plate model is up to date")
