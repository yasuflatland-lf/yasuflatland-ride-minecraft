"""Wardrobe pieces and their netherite-equivalent armor slots."""

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

SPEC = Path(__file__).with_name("wardrobe.json")
ENCHANTABILITY = 15
REPAIR_ITEM = "minecraft:netherite_ingot"


@dataclass(frozen=True)
class WardrobeSlot:
    name: Literal["head", "chest", "legs", "feet"]
    wearable_slot: str
    protection: int
    max_durability: int
    enchant_slot: str
    layer_variable: str | None
    color_slot_index: int


SLOTS: Mapping[str, WardrobeSlot] = {
    "head": WardrobeSlot("head", "slot.armor.head", 3, 407, "armor_head", "helmet_layer_visible", 0),
    "chest": WardrobeSlot("chest", "slot.armor.chest", 8, 592, "armor_torso", "chest_layer_visible", 1),
    "legs": WardrobeSlot("legs", "slot.armor.legs", 6, 555, "armor_legs", "leg_layer_visible", 2),
    "feet": WardrobeSlot("feet", "slot.armor.feet", 3, 481, "armor_feet", "boot_layer_visible", 3),
}


@dataclass(frozen=True)
class WardrobePiece:
    id: str
    slot: WardrobeSlot
    name_en: str
    name_ja: str
    color: str

    def __post_init__(self):
        if not re.fullmatch(r"[a-z][a-z0-9]*(?:_[a-z0-9]+)*", self.id):
            raise ValueError(f"Invalid wardrobe ID: {self.id!r}")
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", self.color):
            raise ValueError(f"Invalid wardrobe color for {self.id}: {self.color!r}")
        if not self.name_ja.strip():
            raise ValueError(f"Missing Japanese name for {self.id}")
        if SLOTS.get(self.slot.name) != self.slot:
            raise ValueError(f"Invalid wardrobe slot for {self.id}: {self.slot.name!r}")


def load_pieces() -> tuple[WardrobePiece, ...]:
    pieces = []
    ids = set()
    for item in json.loads(SPEC.read_text(encoding="ascii")):
        slot = SLOTS.get(item["slot"])
        if slot is None:
            raise ValueError(f"Invalid wardrobe slot for {item['id']}: {item['slot']!r}")
        piece = WardrobePiece(**{**item, "slot": slot})
        if piece.id in ids:
            raise ValueError(f"Duplicate wardrobe ID: {piece.id}")
        ids.add(piece.id)
        pieces.append(piece)
    return tuple(pieces)
