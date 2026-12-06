"""Write the Resource Pack's item texture atlas (ADR 0093).

    python3 -I tools/gen_item_textures.py <resource pack>          write the file
    python3 -I tools/gen_item_textures.py <resource pack> --check  fail if the file is stale

tools/item_texture_base.json supplies the entries that precede the generated icon entries. The
camping gear box comes first among those; its item JSON and icon are written elsewhere (ADR 0093).
"""
import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
sys.path.insert(0, str(TOOLS))
from tool_loader import load_tool

texture_io = load_tool("texture_io")
wardrobe_spec = load_tool("wardrobe_spec")

GEAR_SPEC = TOOLS / "camping_gear.json"
ITEM_TEXTURE_BASE = TOOLS / "item_texture_base.json"
ITEM_TEXTURES = "textures/item_texture.json"


def owned_icon_ids() -> list[str]:
    gear = json.loads(GEAR_SPEC.read_text())
    wardrobe = [piece.id for piece in wardrobe_spec.load_pieces()]
    # Later features append their icons at the end so the existing atlas entries keep their order.
    return ["camping_gear_box", *(item["id"] for item in gear),
            *wardrobe, *(f"{piece_id}_dyed" for piece_id in wardrobe), "wardrobe_icon"]


def item_textures(base: dict, icon_ids: Sequence[str]) -> dict:
    data = dict(base["texture_data"])
    for icon_id in icon_ids:
        data[f"yasu_ride_{icon_id}"] = {"textures": f"textures/items/yasu_ride/{icon_id}"}
    return {
        "resource_pack_name": base["resource_pack_name"],
        "texture_name": base["texture_name"],
        "texture_data": data,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resource_pack", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    base = json.loads(ITEM_TEXTURE_BASE.read_text())
    out = texture_io.Outputs(args.check, report_writes=True)
    out.json(args.resource_pack / ITEM_TEXTURES, item_textures(base, owned_icon_ids()))
    out.finish("Item texture atlas is out of date. Run `pnpm generate`:",
               "item texture atlas is up to date")


if __name__ == "__main__":
    main()
