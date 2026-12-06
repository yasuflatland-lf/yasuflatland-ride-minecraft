"""Build Behavior Pack item documents with localized display names."""
from collections.abc import Mapping

ITEM_FORMAT_VERSION = "1.21.80"


def item_document(identifier: str, *, icon: str | Mapping[str, object], max_stack_size: int,
                  components: Mapping[str, object] | None = None, category: str | None = "items",
                  format_version: str = ITEM_FORMAT_VERSION) -> dict:
    """A minecraft:item document whose display name is item.<identifier>.name."""
    description = {"identifier": identifier}
    if category is not None:
        description["menu_category"] = {"category": category}
    return {
        "format_version": format_version,
        "minecraft:item": {
            "description": description,
            "components": {
                "minecraft:icon": icon,
                "minecraft:max_stack_size": max_stack_size,
                "minecraft:display_name": {"value": f"item.{identifier}.name"},
                **(components or {}),
            },
        },
    }
