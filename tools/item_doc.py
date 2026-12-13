"""Build Behavior Pack item documents with localized display names."""

ITEM_FORMAT_VERSION = "1.21.80"


def item_document(identifier: str, *, icon: str, max_stack_size: int,
                  category: str = "items") -> dict:
    """A minecraft:item document whose display name is item.<identifier>.name."""
    return {
        "format_version": ITEM_FORMAT_VERSION,
        "minecraft:item": {
            "description": {
                "identifier": identifier,
                "menu_category": {"category": category},
            },
            "components": {
                "minecraft:icon": icon,
                "minecraft:max_stack_size": max_stack_size,
                "minecraft:display_name": {"value": f"item.{identifier}.name"},
            },
        },
    }
