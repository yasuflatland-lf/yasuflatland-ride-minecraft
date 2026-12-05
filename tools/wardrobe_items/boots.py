"""Boots geometry and inventory icon."""

from wardrobe_model import Face, legs


def bones(face: Face) -> list[dict]:
    return legs(face, 4, inflate=0.45)


def icon() -> list[str]:
    return [
        "................",
        "................",
        "................",
        ".oooo...oooo....",
        ".olbo...olbo....",
        ".olbo...olbo....",
        ".olbo...olbo....",
        ".obbo...obbo....",
        ".obbo...obbo....",
        ".obdo...obdo....",
        ".obdoo..obdoo...",
        ".obbbdo.obbbdo..",
        ".oddddo.oddddo..",
        ".oooooo.oooooo..",
        "................",
        "................",
    ]
