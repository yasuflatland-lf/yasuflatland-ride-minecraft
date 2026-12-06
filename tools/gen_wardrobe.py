"""Write the wardrobe items, player attachables, geometry, and textures."""

import argparse
import sys
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool, load_tool_in
from wardrobe_spec import ENCHANTABILITY, REPAIR_ITEM, WardrobePiece, load_pieces

geo_doc = load_tool("geo_doc")
item_doc = load_tool("item_doc")
swatch_atlas = load_tool("swatch_atlas")
texture_io = load_tool("texture_io")

ATLAS_TEXTURE = "textures/entity/yasu_ride/wardrobe"
ATLAS_SIZE = 64
CONTROLLER = "controller.render.yasu_ride.wardrobe"
ICON_SIZE = 16
SHADE_KEYS = {"light": "l", "base": "b", "dark": "d"}
OFFSET_ANIMATIONS = {
    "head": "animation.armor.helmet.offset",
    "chest": "animation.armor.chestplate.offset",
    "legs": "animation.armor.leggings.offset",
    "feet": "animation.armor.boots.offset",
}


def item_document(piece: WardrobePiece) -> dict:
    slot = piece.slot
    return item_doc.item_document(
        f"yasu_ride:{piece.id}", icon=f"yasu_ride_{piece.id}", max_stack_size=1,
        format_version="1.21.120",
        components={
            "minecraft:wearable": {"slot": slot.wearable_slot, "protection": slot.protection},
            "minecraft:durability": {
                "max_durability": slot.max_durability,
                "damage_chance": {"min": 100, "max": 100},
            },
            "minecraft:enchantable": {"slot": slot.enchant_slot, "value": ENCHANTABILITY},
            "minecraft:repairable": {"repair_items": [{
                "items": [REPAIR_ITEM], "repair_amount": "query.max_durability * 0.25",
            }]},
            "minecraft:fire_resistant": {"value": True},
        },
    )


def attachable_document(piece: WardrobePiece) -> dict:
    identifier = f"yasu_ride:{piece.id}"
    slot = piece.slot
    scripts = {}
    if slot.layer_variable:
        scripts["parent_setup"] = f"variable.{slot.layer_variable} = 0.0;"
    scripts["pre_animation"] = ["v.hide = c.owning_entity->q.is_invisible;"]
    if slot.name == "head":
        scripts["pre_animation"].append("v.hide = v.hide || c.is_first_person;")
    scripts["animate"] = ["offset"]
    return {
        "format_version": "1.10.0",
        "minecraft:attachable": {"description": {
            "identifier": f"{identifier}.player",
            "item": {identifier: "query.owner_identifier == 'minecraft:player'"},
            "materials": {"default": "armor", "enchanted": "armor_enchanted"},
            "textures": {
                "default": ATLAS_TEXTURE,
                "enchanted": "textures/misc/enchanted_actor_glint",
            },
            "geometry": {"default": f"geometry.yasu_ride.{piece.id}"},
            "scripts": scripts,
            "animations": {"offset": OFFSET_ANIMATIONS[slot.name]},
            "render_controllers": [CONTROLLER],
        }},
    }


def render_controller_document() -> dict:
    return {
        "format_version": "1.8.0",
        "render_controllers": {CONTROLLER: {
            "geometry": "Geometry.default",
            "materials": [
                {"*": "variable.is_enchanted ? Material.enchanted : Material.default"},
            ],
            "textures": [
                "variable.has_trim ? variable.trim_path : Texture.default",
                "Texture.enchanted",
            ],
            "part_visibility": [{"*": "!v.hide"}],
        }},
    }


def palette(color: str, overrides: dict[str, str]) -> dict:
    base = tuple(bytes.fromhex(color[1:]))
    return {
        "b": (*base, 255),
        "l": (*(round(channel * 0.8 + 255 * 0.2) for channel in base), 255),
        "d": (*(round(channel * 0.7) for channel in base), 255),
        "o": (*(round(channel * 0.36) for channel in base), 255),
        ".": (0, 0, 0, 0),
        **{key: (*bytes.fromhex(hex_rgb), 255) for key, hex_rgb in overrides.items()},
    }


def swatch_name(piece_id: str, shade: str) -> str:
    return f"{piece_id}.{shade}"


def apply_face_patterns(piece_id, bones, patterns, atlas, details, colors, tiles):
    by_name = {bone["name"]: bone for bone in bones}
    for (bone, index, side), rows in patterns.items():
        width, height = len(rows[0]), len(rows)
        name = f"{piece_id}.{bone}.{index}.{side}"
        # Duplicate the edge texels so texture filtering samples the same face at its border.
        region = details.allocate(name, width + 2, height + 2)
        tiles[name] = (colors, rows)
        by_name[bone]["cubes"][index]["uv"][side] = atlas.face(
            region, offset=(1, 1), uv_size=(width, height))


def region_pixel(tiles, region, x, y):
    colors, rows = tiles[region.name]
    row = rows[min(max(y - 1, 0), len(rows) - 1)]
    key = row[min(max(x - 1, 0), len(row) - 1)]
    # Transparent texels keep the base RGB so filtering does not blend black into the edge.
    return colors[key] if key != "." else (*colors["b"][:3], 0)


def write_wardrobe(out, rp: Path, bp: Path):
    pieces = load_pieces()
    modules = {piece.id: load_tool_in("wardrobe_items", piece.id) for piece in pieces}
    palettes = {
        piece.id: palette(piece.color, getattr(modules[piece.id], "SHADE_OVERRIDES", {}))
        for piece in pieces
    }
    swatches = {
        swatch_name(piece.id, shade): palettes[piece.id][key]
        for piece in pieces for shade, key in SHADE_KEYS.items()
    }
    atlas = swatch_atlas.Atlas(list(swatches), cell=4, inset=1, columns=8,
                               width=ATLAS_SIZE, height=ATLAS_SIZE)
    details = atlas.block("details", 0, atlas.swatch_rows, atlas.width,
                          atlas.height - atlas.swatch_rows)
    tiles = {}
    for piece in pieces:
        piece_id = piece.id
        module = modules[piece_id]

        def face(shade):
            return atlas.face(swatch_name(piece_id, shade))

        bones = module.bones(face)
        colors = palettes[piece_id]
        apply_face_patterns(piece_id, bones, getattr(module, "FACE_PATTERNS", {}), atlas,
                            details, colors, tiles)
        geometry = geo_doc.geometry_doc(
            f"geometry.yasu_ride.{piece_id}", texture_width=atlas.width,
            texture_height=atlas.height, visible_bounds_offset=(0, 1, 0), bones=bones,
        )
        icon = module.icon()
        if len(icon) != ICON_SIZE or any(len(row) != ICON_SIZE for row in icon):
            raise ValueError(f"Expected a {ICON_SIZE}x{ICON_SIZE} icon for {piece_id}")
        out.json(bp / "items/yasu_ride" / f"{piece_id}.item.json", item_document(piece))
        out.json(rp / "attachables/yasu_ride" / f"{piece_id}.attachable.json", attachable_document(piece))
        out.json(rp / "models/entity/yasu_ride" / f"{piece_id}.geo.json", geometry)
        out.png(rp / "textures/items/yasu_ride" / f"{piece_id}.png", ICON_SIZE, ICON_SIZE,
                lambda x, y: colors[icon[y][x]])

    paint_region = partial(region_pixel, tiles)
    out.png(rp / f"{ATLAS_TEXTURE}.png", atlas.width, atlas.height,
            lambda x, y: atlas.pixel(swatches, x, y, paint_region))
    out.json(rp / "render_controllers/yasu_ride/wardrobe.rc.json", render_controller_document())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resource_pack", type=Path)
    parser.add_argument("behavior_pack", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    out = texture_io.Outputs(args.check, report_writes=True)
    write_wardrobe(out, args.resource_pack, args.behavior_pack)
    out.finish("Wardrobe outputs are out of date. Run `pnpm generate`:",
               "wardrobe items, attachables, models, and textures are up to date")


if __name__ == "__main__":
    main()
