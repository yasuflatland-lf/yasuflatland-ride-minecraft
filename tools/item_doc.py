"""Build Behavior Pack item documents with localized display names."""
from collections.abc import Mapping

ITEM_FORMAT_VERSION = "1.21.80"


def item_document(identifier: str, *, icon: str, max_stack_size: int,
                  components: Mapping[str, object] | None = None, category: str = "items",
                  format_version: str = ITEM_FORMAT_VERSION) -> dict:
    """A minecraft:item document whose display name is item.<identifier>.name."""
    return {
        "format_version": format_version,
        "minecraft:item": {
            "description": {"identifier": identifier, "menu_category": {"category": category}},
            "components": {
                "minecraft:icon": icon,
                "minecraft:max_stack_size": max_stack_size,
                "minecraft:display_name": {"value": f"item.{identifier}.name"},
                **(components or {}),
            },
        },
    }
