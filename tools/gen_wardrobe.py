"""Write the wardrobe items, player attachables, geometry, and textures."""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool, load_tool_in
from wardrobe_fabric import ATLAS_SIZE, fabric_atlas
from wardrobe_spec import ENCHANTABILITY, REPAIR_ITEM, WardrobePiece, load_pieces

geo_doc = load_tool("geo_doc")
item_doc = load_tool("item_doc")
texture_io = load_tool("texture_io")

ATLAS_TEXTURE = "textures/entity/yasu_ride/wardrobe"
DYED_TEXTURE = f"{ATLAS_TEXTURE}_dyed"
CONTROLLER = "controller.render.yasu_ride.wardrobe"
ICON_SIZE = 16
OFFSET_ANIMATIONS = {
    "head": "animation.armor.helmet.offset",
    "chest": "animation.armor.chestplate.offset",
    "legs": "animation.armor.leggings.offset",
    "feet": "animation.armor.boots.offset",
}


def write_group_icon(out, rp: Path, bp: Path):
    rows = (
        "......oooo......",
        "....offfffo.....",
        "...ofwwgggfo....",
        "..ofwwggggso....",
        ".ofggggggsso....",
        ".ofgggggssfr....",
        ".ofggggssfhr....",
        ".ofgggssfhrr....",
        "..ofssffohrr....",
        "...offfo.rrd....",
        "...ofo...fff....",
        "..ofo...okkko...",
        "..ofo...okcco...",
        ".ofo....okcco...",
        ".ofo....okcco...",
        "..o......ooo....",
    )
    colors = {
        ".": (0, 0, 0, 0),
        "o": (89, 71, 74, 255),
        "f": (245, 220, 174, 255),
        "w": (247, 253, 255, 255),
        "g": (186, 215, 229, 255),
        "s": (130, 171, 195, 255),
        "h": (255, 113, 119, 255),
        "r": (242, 48, 69, 255),
        "d": (176, 34, 61, 255),
        "k": (96, 84, 99, 255),
        "c": (48, 42, 54, 255),
    }
    item = item_doc.item_document("yasu_ride:wardrobe_icon", icon="yasu_ride_wardrobe_icon",
                                  max_stack_size=1, category=None)
    out.json(bp / "items/yasu_ride/wardrobe_icon.item.json", item)
    out.png(rp / "textures/items/yasu_ride/wardrobe_icon.png", ICON_SIZE, ICON_SIZE,
            lambda x, y: colors[rows[y][x]])


def item_document(piece: WardrobePiece) -> dict:
    slot = piece.slot
    icon = f"yasu_ride_{piece.id}"
    return item_doc.item_document(
        f"yasu_ride:{piece.id}", icon={"textures": {"default": icon, "dyed": f"{icon}_dyed"}},
        max_stack_size=1,
        format_version="1.21.120",
        components={
            # MCPE-237529: setting default_color can suppress the worn item's dye.
            "minecraft:dyeable": {},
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
    channels = (f"q.armor_color_slot({slot.color_slot_index},{channel}) != 1.0"
                for channel in range(3))
    scripts["pre_animation"].append("v.is_dyed = " + " || ".join(channels) + ";")
    scripts["animate"] = ["offset"]
    return {
        "format_version": "1.21.30",
        "minecraft:attachable": {"description": {
            "identifier": f"{identifier}.player",
            "item": {identifier: "query.owner_identifier == 'minecraft:player'"},
            "materials": {
                "default": "armor",
                "enchanted": "armor_enchanted",
                "dyed": "entity_alphatest_change_color",
                "dyed_enchanted": "entity_alphatest_change_color_glint",
            },
            "textures": {
                "default": ATLAS_TEXTURE,
                "dyed": DYED_TEXTURE,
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
                {"*": "variable.is_enchanted ? (v.is_dyed ? Material.dyed_enchanted : Material.enchanted)"
                      " : (v.is_dyed ? Material.dyed : Material.default)"},
            ],
            "textures": [
                "variable.has_trim ? variable.trim_path : (v.is_dyed ? Texture.dyed : Texture.default)",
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


def dye_texture(size, pixels):
    """Make a tintable version of the finished RGBA image, including its painted details."""
    def luminance(rgba):
        r, g, b, _ = rgba
        return 2126 * r + 7152 * g + 722 * b

    brightest = max(luminance(pixels[i:i + 4]) for i in range(0, len(pixels), 4)
                    if pixels[i + 3])
    source = texture_io.texel_reader(size, pixels)

    def pixel(x, y):
        rgba = source(x, y)
        value = min(255, round(255 * luminance(rgba) / brightest)) if brightest else 0
        return value, value, value, rgba[3]

    return pixel


def write_wardrobe(out, rp: Path, bp: Path):
    pieces = load_pieces()
    modules = {piece.id: load_tool_in("wardrobe_items", piece.id) for piece in pieces}
    palettes = {
        piece.id: palette(piece.color, getattr(modules[piece.id], "SHADE_OVERRIDES", {}))
        for piece in pieces
    }
    bones_by_piece, fabric = fabric_atlas(pieces, modules, palettes)
    for piece in pieces:
        piece_id = piece.id
        module = modules[piece_id]
        bones = bones_by_piece[piece_id]
        colors = palettes[piece_id]
        geometry = geo_doc.geometry_doc(
            f"geometry.yasu_ride.{piece_id}", texture_width=ATLAS_SIZE,
            texture_height=ATLAS_SIZE, visible_bounds_offset=(0, 1, 0), bones=bones,
        )
        icon = module.icon()
        if len(icon) != ICON_SIZE or any(len(row) != ICON_SIZE for row in icon):
            raise ValueError(f"Expected a {ICON_SIZE}x{ICON_SIZE} icon for {piece_id}")
        out.json(bp / "items/yasu_ride" / f"{piece_id}.item.json", item_document(piece))
        out.json(rp / "attachables/yasu_ride" / f"{piece_id}.attachable.json", attachable_document(piece))
        out.json(rp / "models/entity/yasu_ride" / f"{piece_id}.geo.json", geometry)
        icons = rp / "textures/items/yasu_ride"
        icon_pixels = out.png(icons / f"{piece_id}.png", ICON_SIZE, ICON_SIZE,
                              lambda x, y: colors[icon[y][x]])
        out.png(icons / f"{piece_id}_dyed.png", ICON_SIZE, ICON_SIZE,
                dye_texture(ICON_SIZE, icon_pixels))

    atlas_pixels = out.png(rp / f"{ATLAS_TEXTURE}.png", ATLAS_SIZE, ATLAS_SIZE,
                           lambda x, y: fabric[y][x])
    out.tga(rp / f"{DYED_TEXTURE}.tga", ATLAS_SIZE, ATLAS_SIZE,
            dye_texture(ATLAS_SIZE, atlas_pixels))
    out.json(rp / "render_controllers/yasu_ride/wardrobe.rc.json", render_controller_document())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resource_pack", type=Path)
    parser.add_argument("behavior_pack", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    out = texture_io.Outputs(args.check, report_writes=True)
    write_wardrobe(out, args.resource_pack, args.behavior_pack)
    write_group_icon(out, args.resource_pack, args.behavior_pack)
    out.finish("Wardrobe outputs are out of date. Run `pnpm generate`:",
               "wardrobe items, attachables, models, and textures are up to date")


if __name__ == "__main__":
    main()
