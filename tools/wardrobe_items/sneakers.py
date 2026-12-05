"""Sneakers geometry and inventory icon."""

from wardrobe_model import Face, legs


def bones(face: Face) -> list[dict]:
    return legs(face, 4, inflate=0.45)


def icon() -> list[str]:
    return [
        "................",
        "................",
        "................",
        "................",
        "................",
        "..ooo....ooo....",
        ".olbbo..olbbo...",
        ".olddo..olddo...",
        ".olloo..olloo...",
        ".obddoo.obddoo..",
        ".olbbbbo.olbbbo.",
        ".olllllo.ollllo.",
        ".odddddo.oddddo.",
        ".ooooooo.oooooo.",
        "................",
        "................",
    ]
