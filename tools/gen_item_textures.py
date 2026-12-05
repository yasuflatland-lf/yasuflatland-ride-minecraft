"""Write the Resource Pack's item texture atlas (ADR 0093).

    python3 -I tools/gen_item_textures.py <resource pack>          write the file
    python3 -I tools/gen_item_textures.py <resource pack> --check  fail if the file is stale

tools/item_texture_base.json supplies the entries that precede the generated icon entries.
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


def owned_icon_ids() -> list[str]:
    gear = json.loads((TOOLS / "camping_gear.json").read_text())
    # Later features append their icons here to preserve the existing atlas order.
    return ["camping_gear_box", *(item["id"] for item in gear)]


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
    base = json.loads((TOOLS / "item_texture_base.json").read_text())
    out = texture_io.Outputs(args.check, report_writes=True)
    out.json(args.resource_pack / "textures/item_texture.json", item_textures(base, owned_icon_ids()))
    out.finish("Item texture atlas is out of date. Run `pnpm generate`:",
               "item texture atlas is up to date")


if __name__ == "__main__":
    main()
