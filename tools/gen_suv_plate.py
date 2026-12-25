"""Generate the shipped plate SUV."""

import sys
from collections.abc import Sequence
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

model = load_tool("suv_plate_model")
export = load_tool("suv_plate_export")
face_cull = load_tool("face_cull")
tinted_paint = load_tool("tinted_paint")
generator_cli = load_tool("generator_cli")
texture_io = load_tool("texture_io")

GEOMETRY_PREFIX = "geometry.yasu_ride."
STEM = "suv"
TEXTURE_FOLDER = "textures/entity/yasu_ride"


def geometry_identifier(render_pass):
    return render_pass.geometry["minecraft:geometry"][0]["description"]["identifier"]


def main(argv: Sequence[str]) -> None:
    args = generator_cli.parse_args(argv, __doc__)
    outputs = texture_io.Outputs(args.check)
    rp = args.resource_pack
    models = rp / "models/entity/yasu_ride"
    textures = rp / TEXTURE_FOLDER
    built = export.build(*model.build_car(), GEOMETRY_PREFIX + STEM, complete=True)
    for render_pass in (built.fixed, built.paint, built.lit, built.glass):
        name = geometry_identifier(render_pass).removeprefix(GEOMETRY_PREFIX)
        outputs.json(models / f"{name}.geo.json", render_pass.geometry)
    export.write_textures(outputs, textures, STEM, built, retired=tinted_paint.retired_dye_stems(STEM))
    cull_textures = ((STEM,), (f"{STEM}_paint", f"{STEM}_khaki"))
    for render_pass, names, result in zip((built.fixed, built.paint), cull_textures, built.culls, strict=True):
        face_cull.write_record(outputs, geometry_identifier(render_pass),
                               (f"{TEXTURE_FOLDER}/{name}" for name in names), result, export.UNCULLED_BONES)
    load_tool("suv_plate_anim").sync_animation(outputs, rp / "animations/yasu_ride/suv.anim.json")
    item_icons = load_tool("vehicle_item_icons")
    item_icons.write(outputs, rp / "textures/items/yasu_ride")
    generator_cli.write_item_preview(outputs, args, item_icons.icon)
    outputs.remove(textures / "suv_heightmap.png")
    outputs.finish("Stale SUV plate outputs:", "SUV plate model is up to date")


if __name__ == "__main__":
    main(sys.argv[1:])
