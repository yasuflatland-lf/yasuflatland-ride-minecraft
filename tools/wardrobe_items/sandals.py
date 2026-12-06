"""Sandals geometry and inventory icon."""

from wardrobe_model import Face, legs


def bones(face: Face) -> list[dict]:
    return legs(face, 4, inflate=0.45)


def icon() -> list[str]:
    return [
        "................",
        "................",
        "................",
        "...oo.....oo....",
        "..olbo...olbo...",
        "..oddo...oddo...",
        "...oo.....oo....",
        "...oo.....oo....",
        "..obbo...obbo...",
        ".oblloo.oblloo..",
        ".olbobo.olbobo..",
        ".olbbdo.olbbdo..",
        ".oddddo.oddddo..",
        ".oooooo.oooooo..",
        "................",
        "................",
    ]
