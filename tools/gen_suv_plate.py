"""Generate the dev-only SUV plate probe."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

model = load_tool("suv_plate_model")
export = load_tool("suv_plate_export")
face_cull = load_tool("face_cull")
texture_io = load_tool("texture_io")

IDENTIFIER = "geometry.yasu_ride_test.suv_plate"
GLOSS_ROUGHNESS = 16
# Outside textures/entity/ so the texture sets stay within the 80-character console path limit (ADR 0047).
TEXTURE_FOLDER = "textures/yasu_ride_test"

RP = Path(sys.argv[1])
MODELS = RP / "models/entity/yasu_ride_test"
TEXTURES = RP / TEXTURE_FOLDER

outputs = texture_io.Outputs("--check" in sys.argv[2:])
built = export.build(*model.build_car(), IDENTIFIER, complete=True)
for render_pass in (built.fixed, built.paint, built.lit, built.glass):
    identifier = render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]
    outputs.json(MODELS / f"{identifier.removeprefix('geometry.yasu_ride_test.')}.geo.json", render_pass.geometry)
export.write_textures(outputs, TEXTURES, "suv_plate", built, GLOSS_ROUGHNESS)
cull_textures = (("suv_plate_fixed",),
                 ("suv_plate_paint", "suv_plate_khaki"))
for render_pass, names, result in zip((built.fixed, built.paint), cull_textures, built.culls, strict=True):
    identifier = render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]
    face_cull.write_record(outputs, identifier, (f"{TEXTURE_FOLDER}/{name}" for name in names),
                           result, export.UNCULLED_BONES)
load_tool("suv_plate_anim").sync_animation(outputs, RP / "animations/yasu_ride_test/suv_plate.anim.json")
outputs.finish("Stale SUV plate outputs:", "SUV plate probe is up to date")
