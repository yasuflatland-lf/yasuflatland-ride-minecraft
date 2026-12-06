"""Ponytail wig geometry and inventory icon."""

from wardrobe_model import Face, WIG_SHELL_PATTERNS, wig

FACE_PATTERNS = WIG_SHELL_PATTERNS


def bones(face: Face) -> list[dict]:
    return wig(face)


def icon() -> list[str]:
    return [
        "................",
        ".....oooooo.....",
        "....olllbboo....",
        "...ollbbbbbbo...",
        "...olbbddbbdoo..",
        "...obbooooboblo.",
        "....oo....ooblo.",
        "............oblo",
        "............obbo",
        "...........obddo",
        "..........olbdo.",
        ".........olbdo..",
        ".........odoo...",
        ".........oo.....",
        "................",
        "................",
    ]
