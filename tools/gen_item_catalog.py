"""Write the Behavior Pack's creative catalog from GROUPS (ADR 0093).

    python3 -I tools/gen_item_catalog.py <behavior pack>          write the file
    python3 -I tools/gen_item_catalog.py <behavior pack> --check  fail if the file is stale

item_catalog/crafting_item_catalog.json lists the groups in the Items tab in list order.
--check compares parsed JSON so whitespace does not affect freshness.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

texture_io = load_tool("texture_io")
wardrobe_spec = load_tool("wardrobe_spec")

SPEC = Path(__file__).resolve().parent / "camping_gear.json"
CATALOG = "item_catalog/crafting_item_catalog.json"
NAMESPACE = "yasu_ride"
FORMAT_VERSION = "1.21.60"
CATEGORY = "items"
GEAR_IDS = [item["id"] for item in json.loads(SPEC.read_text())]
RESORT_SPEC = Path(__file__).resolve().parent / "resort_gear.json"
RESORT_ITEMS = [piece["item"] for piece in json.loads(RESORT_SPEC.read_text())]

# Plain camp-feature items, not decor in tools/camping_gear.json (ADR 0122, 0130).
OUTSIDE_IDS = ["low_chair_item", "noga_chair_item", "tent_item", "roof_tent_item", "camp_table_item", "fire_pit_item", "dutch_oven_item", "gas_lantern_item"]

# Inside gear starts with its gift box; independent outdoor items follow in their own
# group (ADR 0144).
GROUPS = [
    {
        "name": "camping_gear_inside",
        "icon": "camping_gear_box",
        "items": ["camping_gear_box", *GEAR_IDS],
    },
    {
        "name": "camping_gear_outside",
        "icon": "low_chair_item",
        "items": OUTSIDE_IDS,
    },
    # tools/resort_gear.json lists the pieces in display order; the first is the group icon.
    {"name": "resort_gear", "icon": RESORT_ITEMS[0], "items": RESORT_ITEMS},
    # The sports boat's equipment; the Icebreaker Switch is its only item and its icon; the
    # equipment box is a hidden placement gift (ADR 0174).
    {"name": "sportsboat_equipment", "icon": "icebreaker_switch", "items": ["icebreaker_switch"]},
    # The World Edit build tools live in their own namespace so a later split into a separate
    # add-on changes no ID; the Selection Wand's crane is the group icon. The bulldozer's Blade
    # Up/Down, Wide Blade, and Road Paver switches keep their fully qualified yasu_ride IDs
    # in that order (ADR 0178, 0180, 0181).
    {"namespace": "yasu_build", "name": "building_tools", "icon": "selection_wand",
     "items": ["selection_wand", "paste_rotate", "paste_place", "build_undo", "yasu_ride:blade_switch",
               "yasu_ride:wide_blade_switch", "yasu_ride:road_paver_switch",
               "warp_tool", "warp_block"]},
    {"name": "wardrobe", "icon": "wardrobe_icon", "icon_only": True,
     "items": [piece.id for piece in wardrobe_spec.load_pieces()]},
]


def validate(groups):
    errors = []
    for item in OUTSIDE_IDS:
        if item in GEAR_IDS:
            errors.append(f"{item} is both outside gear and camper decor")
    names = set()
    seen_items = set()
    for group in groups:
        namespace = namespace_of(group)
        name, icon, items = group["name"], group["icon"], group["items"]
        qualified_name = f"{namespace}:{name}"
        if qualified_name in names:
            errors.append(f"group {qualified_name} is listed more than once")
        names.add(qualified_name)
        if not items:
            errors.append(f"{name}: has no items")
        icon_in_group = qualify(namespace, icon) in [qualify(namespace, i) for i in items]
        if group.get("icon_only") and icon_in_group:
            errors.append(f"{name}: icon-only item {icon} is listed in its group")
        elif not group.get("icon_only") and not icon_in_group:
            errors.append(f"{name}: icon {icon} is not one of its items")
        for item in items:
            qualified = qualify(namespace, item)
            if qualified in seen_items:
                errors.append(f"{qualified} is listed more than once")
            seen_items.add(qualified)
    if errors:
        sys.exit("\n".join(errors))


def qualify(namespace, item):
    """An item with its own namespace (a ':' in the ID) keeps it; others take the group's."""
    return item if ":" in item else f"{namespace}:{item}"


def namespace_of(group):
    return group.get("namespace", NAMESPACE)


def catalog(groups):
    return {
        "format_version": FORMAT_VERSION,
        "minecraft:crafting_items_catalog": {
            "categories": [
                {
                    "category_name": CATEGORY,
                    "groups": [
                        {
                            "group_identifier": {
                                "icon": qualify(namespace_of(group), group["icon"]),
                                "name": f"{namespace_of(group)}:{group['name']}",
                            },
                            "items": [qualify(namespace_of(group), i) for i in group["items"]],
                        }
                        for group in groups
                    ],
                }
            ]
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("behavior_pack", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    validate(GROUPS)
    document = catalog(GROUPS)
    path = args.behavior_pack / CATALOG
    out = texture_io.Outputs(args.check, report_writes=True)
    out.json(path, document)
    out.finish("Creative item catalog is out of date with tools/gen_item_catalog.py and tools/camping_gear.json. Run `pnpm model` and commit the result:",
               "creative item catalog is up to date")


if __name__ == "__main__":
    main()
